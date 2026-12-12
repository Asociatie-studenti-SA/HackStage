// Static schema & invariant tests for StageBuddy Tier 4 Clasament (docs/SPEC.md Section 9).
// Runs offline via `node --test supabase/tests/ranks-schema.test.mjs`.

import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const SUPABASE_DIR = join(dirname(fileURLToPath(import.meta.url)), '..');
const REPO_ROOT = join(SUPABASE_DIR, '..');
const MIGRATIONS_DIR = join(SUPABASE_DIR, 'migrations');
const TIER4_MIGRATION_PREFIX = '202612124';

const DOLLAR_TAG = /^\$([A-Za-z_][A-Za-z_0-9]*)?\$/;

function readQuoted(sql, start, quote, backslashEscapes) {
  let i = start + 1;
  while (i < sql.length) {
    const ch = sql[i];
    if (backslashEscapes && ch === '\\') {
      i += 2;
    } else if (ch === quote && sql[i + 1] === quote) {
      i += 2;
    } else if (ch === quote) {
      return i + 1;
    } else {
      i += 1;
    }
  }
  throw new SyntaxError(`Unterminated ${quote} literal starting at offset ${start}`);
}

function splitSqlStatements(sql) {
  const statements = [];
  let current = '';
  let depth = 0;
  let i = 0;
  while (i < sql.length) {
    const rest = sql.slice(i);
    const ch = sql[i];
    if (rest.startsWith('--')) {
      const end = sql.indexOf('\n', i);
      i = end === -1 ? sql.length : end;
    } else if (rest.startsWith('/*')) {
      const end = sql.indexOf('*/', i + 2);
      if (end === -1) throw new SyntaxError(`Unterminated block comment at offset ${i}`);
      i = end + 2;
    } else if (ch === "'" || ch === '"') {
      const isEscapeString = ch === "'" && /[Ee]$/.test(current) && !/\w[Ee]$/.test(current);
      const end = readQuoted(sql, i, ch, isEscapeString);
      current += sql.slice(i, end);
      i = end;
    } else if (ch === '$' && DOLLAR_TAG.test(rest)) {
      const tag = rest.match(DOLLAR_TAG)[0];
      const end = sql.indexOf(tag, i + tag.length);
      if (end === -1) throw new SyntaxError(`Unterminated dollar quote ${tag} at offset ${i}`);
      current += sql.slice(i, end + tag.length);
      i = end + tag.length;
    } else {
      if (ch === '(') depth += 1;
      if (ch === ')') depth -= 1;
      if (depth < 0) throw new SyntaxError(`Unbalanced ')' at offset ${i}`);
      if (ch === ';' && depth === 0) {
        if (current.trim()) statements.push(current.trim());
        current = '';
      } else {
        current += ch;
      }
      i += 1;
    }
  }
  if (depth !== 0) throw new SyntaxError('Unbalanced parentheses at end of input');
  if (current.trim()) throw new SyntaxError(`Statement missing terminating ';': ${current.trim().slice(0, 80)}`);
  return statements;
}

function splitTopLevel(text, separator = ',') {
  const parts = [];
  let depth = 0;
  let current = '';
  let quote = null;
  for (const ch of text) {
    if (quote) {
      current += ch;
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === "'" || ch === '"') quote = ch;
    if (ch === '(' || ch === '[') depth += 1;
    if (ch === ')' || ch === ']') depth -= 1;
    if (ch === separator && depth === 0) {
      parts.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  if (current.trim()) parts.push(current.trim());
  return parts;
}

function matchingParenBody(text, openIndex) {
  let depth = 0;
  let quote = null;
  for (let i = openIndex; i < text.length; i += 1) {
    const ch = text[i];
    if (quote) {
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === "'") quote = ch;
    if (ch === '(') depth += 1;
    if (ch === ')') {
      depth -= 1;
      if (depth === 0) return text.slice(openIndex + 1, i);
    }
  }
  throw new SyntaxError(`No matching ')' for '(' at offset ${openIndex}`);
}

function parseMigrationTables(statements) {
  const tables = new Map();
  for (const statement of statements) {
    const match = statement.match(/^create table\s+public\.(\w+)\s*\(/i);
    if (!match) continue;
    const body = matchingParenBody(statement, match[0].length - 1);
    const elements = splitTopLevel(body);
    const columns = [];
    const tableConstraints = [];
    for (const element of elements) {
      if (/^(?:constraint|unique|primary key|check|foreign key)\b/i.test(element)) {
        tableConstraints.push(element);
      } else {
        const [name, ...rest] = element.trim().split(/\s+/);
        columns.push({ name, definition: rest.join(' ') });
      }
    }
    tables.set(match[1], { columns, tableConstraints, raw: statement });
  }
  return tables;
}

const tier4Files = readdirSync(MIGRATIONS_DIR)
  .filter((f) => f.startsWith(TIER4_MIGRATION_PREFIX) && f.endsWith('.sql'))
  .sort();

const tier4Migrations = tier4Files.map((file) => {
  const sql = readFileSync(join(MIGRATIONS_DIR, file), 'utf8');
  return { file, sql, statements: splitSqlStatements(sql) };
});

const statements = tier4Migrations.flatMap((m) => m.statements);
const tables = parseMigrationTables(statements);
const specText = readFileSync(join(REPO_ROOT, 'docs', 'SPEC.md'), 'utf8');

const findStatements = (pattern) => statements.filter((s) => pattern.test(s));
const columnDef = (table, col) => tables.get(table)?.columns.find((c) => c.name === col)?.definition ?? null;

const MISSPELLED_NEXT_UP = ['Urmeaz', 'a:'].join('');

describe('Tier 4 Clasament migrations', () => {
  test('provide 202612124* SQL file(s) with valid statements and zero Turkish cedillas', () => {
    assert.ok(tier4Migrations.length >= 1);
    for (const { file, sql, statements: fileStatements } of tier4Migrations) {
      assert.match(file, /^202612124\d{5}_[a-z0-9_]+\.sql$/);
      assert.ok(fileStatements.length > 0, `${file} must have statements`);
      assert.doesNotMatch(sql, /[\u015E\u015F\u0162\u0163]/, `Turkish cedilla in ${file}`);
      assert.equal(sql.includes(MISSPELLED_NEXT_UP), false, `Uncorrected next-up typo in ${file}`);
    }
  });

  test('create all 3 Tier 4 tables named in docs/SPEC.md Section 9.2', () => {
    const specSection9 = specText.slice(specText.indexOf('## 9. Tier 4'));
    for (const table of ['leaderboard_snapshots', 'creator_external_accounts', 'clip_fraud_reviews']) {
      assert.match(specSection9, new RegExp(`\`${table}\``));
      assert.ok(tables.has(table), `Missing Tier 4 table public.${table}`);
    }
    assert.deepEqual([...tables.keys()].sort(), [
      'clip_fraud_reviews',
      'creator_external_accounts',
      'leaderboard_snapshots',
    ]);
  });

  test('every auth.users FK declares an explicit ON DELETE rule (GDPR Art. 17)', () => {
    for (const [tableName, table] of tables) {
      for (const column of table.columns) {
        if (/references\s+auth\.users\b/i.test(column.definition)) {
          assert.match(column.definition, /\bon delete\s+(cascade|set null|restrict)\b/i, `${tableName}.${column.name}`);
        }
      }
    }
  });
});

describe('leaderboard_snapshots table & <18 alcohol-hide RLS', () => {
  test('defines 10 video boards + Map Exploration + Primii 100 across today/week/all', () => {
    const boardDef = columnDef('leaderboard_snapshots', 'board_id');
    assert.ok(boardDef);
    for (const board of [
      'inapp_views', 'inapp_likes',
      'tiktok_views', 'tiktok_likes',
      'instagram_views', 'instagram_likes',
      'youtube_views', 'youtube_likes',
      'facebook_views', 'facebook_likes',
      'map_exploration', 'map_first100',
    ]) {
      assert.match(boardDef, new RegExp(`'${board}'`), `Missing board_id ${board}`);
    }

    const windowDef = columnDef('leaderboard_snapshots', 'time_window');
    assert.ok(windowDef);
    for (const w of ['today', 'week', 'all']) {
      assert.match(windowDef, new RegExp(`'${w}'`));
    }

    assert.match(columnDef('leaderboard_snapshots', 'score_ieee754'), /^double precision\b/i);
    assert.match(columnDef('leaderboard_snapshots', 'metric_value'), /^bigint\b/i);
    assert.match(columnDef('leaderboard_snapshots', 'created_epoch_sec'), /^bigint\b/i);
    assert.match(columnDef('leaderboard_snapshots', 'is_sponsored'), /^boolean not null default false/i);
    assert.match(columnDef('leaderboard_snapshots', 'is_alcohol_content'), /^boolean not null default false/i);
    assert.match(columnDef('leaderboard_snapshots', 'is_age_restricted_18_plus'), /^boolean not null default false/i);
    assert.match(columnDef('leaderboard_snapshots', 'fraud_status'), /'QUARANTINED_REVIEW'/);
  });

  test('compute_leaderboard_score implements exact IEEE-754 tie-breaker formula', () => {
    const fn = findStatements(/^create or replace function public\.compute_leaderboard_score\(/i)[0];
    assert.ok(fn, 'compute_leaderboard_score missing');
    assert.match(fn, /returns double precision/i);
    assert.match(fn, /10000000/);
    assert.match(fn, /1\.0::double precision\s*-/);
  });

  test('viewer_is_adult_18_plus validates JWT claims AND a VALID DB ticket', () => {
    const fn = findStatements(/^create or replace function public\.viewer_is_adult_18_plus\(/i)[0];
    assert.ok(fn, 'viewer_is_adult_18_plus missing');
    assert.match(fn, /security definer/i);
    assert.match(fn, /set search_path = ''/);
    assert.match(fn, /is_adult_18_plus/);
    assert.match(fn, /18_PLUS_VERIFIED/);
    assert.match(fn, /from public\.tickets/i);
    assert.match(fn, /t\.ticket_status = 'VALID'/);
    assert.ok(findStatements(/^revoke all on function public\.viewer_is_adult_18_plus\(\) from public$/i).length === 1);
  });

  test('enforces <18 alcohol-hide RLS, public quarantine hiding, and read-only client grants', () => {
    assert.ok(findStatements(/^alter table public\.leaderboard_snapshots enable row level security$/i).length === 1);
    const policies = findStatements(/^create policy \w+ on public\.leaderboard_snapshots\b/i);
    assert.equal(policies.length, 1);
    assert.match(policies[0], /for select to anon, authenticated/i);
    assert.match(policies[0], /not is_alcohol_content and not is_age_restricted_18_plus/i);
    assert.match(policies[0], /public\.viewer_is_adult_18_plus\(\)/i);
    assert.match(policies[0], /fraud_status = 'VERIFIED'/i);
    assert.match(policies[0], /fraud_status = 'QUARANTINED_REVIEW' and user_id = \(select auth\.uid\(\)\)/i);
    assert.ok(
      findStatements(/^revoke insert, update, delete on public\.leaderboard_snapshots from anon, authenticated$/i).length === 1,
    );
  });
});

describe('creator_external_accounts table & 1:1 / Pro rules', () => {
  test('enforces external platforms, Hot/Warm/Cold polling, 1:1 ticket index, and IG/FB Pro checks', () => {
    const platformDef = columnDef('creator_external_accounts', 'platform');
    for (const p of ['tiktok', 'instagram', 'youtube', 'facebook']) {
      assert.match(platformDef, new RegExp(`'${p}'`));
    }
    const pollingDef = columnDef('creator_external_accounts', 'polling_tier');
    for (const tier of ['hot', 'warm', 'cold']) {
      assert.match(pollingDef, new RegExp(`'${tier}'`));
    }
    const tableConstraintsSql = findStatements(/^alter table public\.creator_external_accounts\s+add constraint\b/i).join('\n');
    assert.match(tableConstraintsSql, /unique \(user_id, platform\)/i);
    assert.match(tableConstraintsSql, /unique \(platform, external_user_id\)/i);
    assert.match(tableConstraintsSql, /is_creator_pro_eligible/i);
    assert.match(tableConstraintsSql, /account_type in \('creator_pro', 'business'\)/i);
    assert.match(tableConstraintsSql, /account_type = 'page'/i);
    assert.ok(
      findStatements(/^create unique index creator_external_accounts_ticket_platform_uidx\b/i).length === 1,
      'Missing 1:1 ticket-platform unique index',
    );
  });

  test('enables RLS with owner-only/staff select and revokes anon & client writes', () => {
    assert.ok(findStatements(/^alter table public\.creator_external_accounts enable row level security$/i).length === 1);
    const policies = findStatements(/^create policy \w+ on public\.creator_external_accounts\b/i);
    assert.equal(policies.length, 1);
    assert.match(policies[0], /for select to authenticated/i);
    assert.match(policies[0], /user_id = \(select auth\.uid\(\)\)/i);
    assert.ok(findStatements(/^revoke all on public\.creator_external_accounts from anon$/i).length === 1);
    assert.ok(findStatements(/^revoke insert, update, delete on public\.creator_external_accounts from authenticated$/i).length === 1);
  });
});

describe('clip_fraud_reviews table & 5-layer anti-fraud columns', () => {
  test('tracks all 5 anti-fraud layers, TMK+PDQF lineage, ratio/z-score metrics, and calm notice', () => {
    for (const col of [
      'ticket_bound_ok',
      'time_window_ok',
      'hashtag_attribution_ok',
      'export_lineage_ok',
      'anomaly_check_ok',
      'tmk_pdqf_hash',
      'pdq_thumbnail_hash',
      'views_snapshot',
      'likes_snapshot',
      'likes_views_ratio',
      'z_score',
      'calm_notice_i18n',
    ]) {
      assert.ok(columnDef('clip_fraud_reviews', col), `Missing clip_fraud_reviews.${col}`);
    }
    const noticeDef = columnDef('clip_fraud_reviews', 'calm_notice_i18n');
    assert.match(noticeDef, /Verificare automată în curs/);
    assert.match(noticeDef, /Automated review in progress/);
  });

  test('enables RLS with owner/staff select, revokes anon & client writes, and wires updated_at triggers', () => {
    assert.ok(findStatements(/^alter table public\.clip_fraud_reviews enable row level security$/i).length === 1);
    const policies = findStatements(/^create policy \w+ on public\.clip_fraud_reviews\b/i);
    assert.equal(policies.length, 1);
    assert.match(policies[0], /for select to authenticated/i);
    assert.match(policies[0], /user_id = \(select auth\.uid\(\)\)/i);
    assert.ok(findStatements(/^revoke all on public\.clip_fraud_reviews from anon$/i).length === 1);
    assert.ok(findStatements(/^revoke insert, update, delete on public\.clip_fraud_reviews from authenticated$/i).length === 1);

    for (const tbl of ['creator_external_accounts', 'leaderboard_snapshots', 'clip_fraud_reviews']) {
      assert.equal(
        findStatements(new RegExp(`^create trigger ${tbl}_set_updated_at\\b`, 'i')).length,
        1,
        `Missing updated_at trigger on ${tbl}`,
      );
    }

    for (const definer of findStatements(/^create or replace function[\s\S]*\bsecurity definer\b/i)) {
      assert.match(definer, /set search_path = ''/);
    }
  });
});
