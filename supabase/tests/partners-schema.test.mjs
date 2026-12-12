// Static schema & invariant tests for StageBuddy Tier 6 Colaborări (docs/SPEC.md Section 11).
// Runs fully offline via `node --test supabase/tests/partners-schema.test.mjs`: no Docker, no Postgres.
// Expectations come straight from docs/SPEC.md Section 11 so the migration cannot drift from the contract.

import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const SUPABASE_DIR = join(dirname(fileURLToPath(import.meta.url)), '..');
const REPO_ROOT = join(SUPABASE_DIR, '..');
const MIGRATIONS_DIR = join(SUPABASE_DIR, 'migrations');
const TIER6_MIGRATION_PREFIX = '202612126';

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

const tier6Files = readdirSync(MIGRATIONS_DIR)
  .filter((f) => f.startsWith(TIER6_MIGRATION_PREFIX) && f.endsWith('.sql'))
  .sort();

const tier6Migrations = tier6Files.map((file) => {
  const sql = readFileSync(join(MIGRATIONS_DIR, file), 'utf8');
  return { file, sql, statements: splitSqlStatements(sql) };
});

const statements = tier6Migrations.flatMap((m) => m.statements);
const tables = parseMigrationTables(statements);
const specText = readFileSync(join(REPO_ROOT, 'docs', 'SPEC.md'), 'utf8');

const findStatements = (pattern) => statements.filter((s) => pattern.test(s));
const columnDef = (table, col) => tables.get(table)?.columns.find((c) => c.name === col)?.definition ?? null;
const tableConstraintText = (table) => (tables.get(table)?.tableConstraints ?? []).join('\n');
const alterText = (table) => findStatements(new RegExp(`^alter table public\\.${table}\\b`, 'i')).join('\n');

const TIER6_TABLES = [
  'brand_campaigns',
  'saved_brand_campaigns',
  'creator_verifications',
  'campaign_claims',
  'campaign_escrow_ledger',
];

describe('Tier 6 Colaborări migrations', () => {
  test('provide 202612126* SQL file(s) with valid statements and zero Turkish cedillas', () => {
    assert.ok(tier6Migrations.length >= 1);
    for (const { file, sql, statements: fileStatements } of tier6Migrations) {
      assert.match(file, /^202612126\d{5}_[a-z0-9_]+\.sql$/);
      assert.ok(fileStatements.length > 0, `${file} must have statements`);
      assert.doesNotMatch(sql, /[\u015E\u015F\u0162\u0163]/, `Turkish cedilla in ${file}`);
    }
  });

  test('create all 5 Tier 6 tables named in docs/SPEC.md Section 11.2', () => {
    const specSection11 = specText.slice(specText.indexOf('## 11. Tier 6'));
    for (const table of TIER6_TABLES) {
      assert.match(specSection11, new RegExp(`\`${table}\``), `Spec is missing ${table}`);
      assert.ok(tables.has(table), `Missing Tier 6 table public.${table}`);
    }
    assert.deepEqual([...tables.keys()].sort(), [...TIER6_TABLES].sort());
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

  test('all SECURITY DEFINER functions pin an empty search_path', () => {
    for (const definer of findStatements(/^create or replace function[\s\S]*\bsecurity definer\b/i)) {
      assert.match(definer, /set search_path = ''/, 'SECURITY DEFINER without pinned search_path');
    }
  });
});

describe('brand_campaigns table & <18 alcohol-hide RLS', () => {
  test('models the Page 4 offer card, 6 brands and payout rate', () => {
    const brandDef = columnDef('brand_campaigns', 'brand_id');
    assert.ok(brandDef, 'missing brand_id');
    for (const brand of ['coca-cola', 'fanta', 'bt', 'emag', 'lidl', 'ursus']) {
      assert.match(brandDef, new RegExp(`'${brand}'`), `Missing brand ${brand}`);
    }
    const platformDef = columnDef('brand_campaigns', 'platform');
    for (const p of ['tiktok', 'instagram', 'youtube']) {
      assert.match(platformDef, new RegExp(`'${p}'`));
    }
    assert.match(columnDef('brand_campaigns', 'payout_rate_eur_cents'), /^bigint\b/i);
    assert.match(columnDef('brand_campaigns', 'min_followers'), /^int\b/i);
    assert.match(columnDef('brand_campaigns', 'is_alcohol_content'), /^boolean not null default false/i);
    assert.match(columnDef('brand_campaigns', 'requires_adult_18_plus'), /^boolean not null default false/i);
    assert.match(columnDef('brand_campaigns', 'slots_total'), /^int\b/i);
    assert.match(columnDef('brand_campaigns', 'slots_remaining'), /^int\b/i);
    assert.match(columnDef('brand_campaigns', 'claim_ttl_hours'), /default 24/i);
    const disclosureDef = columnDef('brand_campaigns', 'disclosure_hashtags');
    assert.match(disclosureDef, /#publicitate/);
  });

  test('constrains slots, alcohol-adult coupling, and CNA 100k notice', () => {
    const alter = alterText('brand_campaigns') + tableConstraintText('brand_campaigns');
    assert.match(alter, /slots_remaining\s*<=\s*slots_total/i, 'missing slots_remaining <= slots_total check');
    assert.match(alter, /not is_alcohol_content or requires_adult_18_plus/i, 'alcohol must require adult');
    assert.match(alter, /projected_reach\s*<\s*100000 or requires_cna_notice/i, 'missing CNA 100k notice check');
  });

  test('enables RLS hiding alcohol & adult deals from <18 and revokes client writes', () => {
    assert.equal(findStatements(/^alter table public\.brand_campaigns enable row level security$/i).length, 1);
    const policies = findStatements(/^create policy \w+ on public\.brand_campaigns\b/i);
    assert.equal(policies.length, 1);
    assert.match(policies[0], /for select to anon, authenticated/i);
    assert.match(policies[0], /not is_alcohol_content and not requires_adult_18_plus/i);
    assert.match(policies[0], /public\.viewer_is_adult_18_plus\(\)/i);
    assert.match(policies[0], /status = 'ACTIVE'/i);
    assert.equal(
      findStatements(/^revoke insert, update, delete on public\.brand_campaigns from anon, authenticated$/i).length,
      1,
    );
  });
});

describe('saved_brand_campaigns bookmarks', () => {
  test('is a unique owner-scoped bookmark with cascade delete', () => {
    assert.match(columnDef('saved_brand_campaigns', 'campaign_id'), /references public\.brand_campaigns \(id\) on delete cascade/i);
    const alter = alterText('saved_brand_campaigns');
    assert.match(alter, /unique \(user_id, campaign_id\)/i);
  });

  test('lets owners manage their own bookmarks and blocks anon', () => {
    assert.equal(findStatements(/^alter table public\.saved_brand_campaigns enable row level security$/i).length, 1);
    const selectPolicy = findStatements(/^create policy \w+ on public\.saved_brand_campaigns\s+for select\b/i);
    const insertPolicy = findStatements(/^create policy \w+ on public\.saved_brand_campaigns\s+for insert\b/i);
    const deletePolicy = findStatements(/^create policy \w+ on public\.saved_brand_campaigns\s+for delete\b/i);
    assert.equal(selectPolicy.length, 1);
    assert.equal(insertPolicy.length, 1);
    assert.equal(deletePolicy.length, 1);
    assert.match(insertPolicy[0], /with check \(user_id = \(select auth\.uid\(\)\)\)/i);
    assert.equal(findStatements(/^revoke all on public\.saved_brand_campaigns from anon$/i).length, 1);
  });
});

describe('creator_verifications: 4 anti-fake baselines, Bio-Code & double-blind age_tier', () => {
  test('tracks the 4 anti-fake metrics, Bio-Code and server-resolved age_tier', () => {
    for (const col of [
      'followers_count',
      'median_views',
      'engagement_rate_pct',
      'posts_last_90d',
      'anti_fake_passed',
      'bio_challenge_code',
      'bio_code_verified',
    ]) {
      assert.ok(columnDef('creator_verifications', col), `Missing creator_verifications.${col}`);
    }
    const ageDef = columnDef('creator_verifications', 'age_tier');
    assert.match(ageDef, /'18_PLUS_VERIFIED'/);
    assert.match(ageDef, /'MINOR_OR_UNVERIFIED'/);
  });

  test('enables owner/staff RLS and revokes anon & client writes', () => {
    assert.equal(findStatements(/^alter table public\.creator_verifications enable row level security$/i).length, 1);
    const policies = findStatements(/^create policy \w+ on public\.creator_verifications\b/i);
    assert.equal(policies.length, 1);
    assert.match(policies[0], /user_id = \(select auth\.uid\(\)\)/i);
    assert.equal(findStatements(/^revoke all on public\.creator_verifications from anon$/i).length, 1);
    assert.equal(findStatements(/^revoke insert, update, delete on public\.creator_verifications from authenticated$/i).length, 1);
  });
});

describe('campaign_claims: atomic slot decrement + 24h TTL', () => {
  test('stores a TTL that must follow the claim and a single active claim per user', () => {
    assert.match(columnDef('campaign_claims', 'expires_at'), /^timestamptz not null/i);
    const alter = alterText('campaign_claims') + tableConstraintText('campaign_claims');
    assert.match(alter, /expires_at\s*>\s*claimed_at/i, 'TTL must be after claim');
    assert.equal(
      findStatements(/^create unique index campaign_claims_active_user_campaign_uidx\b/i).length,
      1,
      'missing one-active-claim-per-user unique index',
    );
  });

  test('claim_campaign_slot is an atomic SECURITY DEFINER RPC with row lock, age gate and TTL', () => {
    const fn = findStatements(/^create or replace function public\.claim_campaign_slot\(/i)[0];
    assert.ok(fn, 'claim_campaign_slot missing');
    assert.match(fn, /security definer/i);
    assert.match(fn, /set search_path = ''/);
    assert.match(fn, /from public\.brand_campaigns[\s\S]*for update/i, 'must lock the campaign row');
    assert.match(fn, /slots_remaining\s*<=\s*0/i, 'must reject when no slots remain');
    assert.match(fn, /slots_remaining = slots_remaining - 1/i, 'must decrement the slot');
    assert.match(fn, /public\.viewer_is_adult_18_plus\(\)/i, 'must re-check age gate (DSA Art. 28)');
    assert.match(fn, /make_interval\(hours => /i, 'must stamp a claim_ttl_hours TTL');
    assert.equal(findStatements(/^revoke all on function public\.claim_campaign_slot\(uuid\) from public$/i).length, 1);
    assert.equal(findStatements(/^grant execute on function public\.claim_campaign_slot\(uuid\) to authenticated$/i).length, 1);
  });

  test('release_expired_campaign_claim returns the slot for past-TTL claims', () => {
    const fn = findStatements(/^create or replace function public\.release_expired_campaign_claim\(/i)[0];
    assert.ok(fn, 'release_expired_campaign_claim missing');
    assert.match(fn, /expires_at > now\(\)/i);
    assert.match(fn, /claim_status = 'EXPIRED'/i);
    assert.match(fn, /slots_remaining = least\(slots_remaining \+ 1, slots_total\)/i);
  });

  test('enables owner/staff RLS and revokes anon & client writes (writes via RPC)', () => {
    assert.equal(findStatements(/^alter table public\.campaign_claims enable row level security$/i).length, 1);
    const policies = findStatements(/^create policy \w+ on public\.campaign_claims\b/i);
    assert.equal(policies.length, 1);
    assert.equal(findStatements(/^revoke all on public\.campaign_claims from anon$/i).length, 1);
    assert.equal(findStatements(/^revoke insert, update, delete on public\.campaign_claims from authenticated$/i).length, 1);
  });
});

describe('campaign_escrow_ledger: T+24/48/72h SHA-256 ledger & 10% Art. 114', () => {
  test('models milestones, SHA-256 digests and the 10% withholding breakdown', () => {
    const milestoneDef = columnDef('campaign_escrow_ledger', 'milestone');
    for (const m of ['BLOCKED', 'T24', 'T48', 'T72', 'RELEASED']) {
      assert.match(milestoneDef, new RegExp(`'${m}'`), `Missing milestone ${m}`);
    }
    for (const col of ['gross_eur_cents', 'withheld_eur_cents', 'net_eur_cents', 'payout_entity_type', 'competitor_exclusion_ok']) {
      assert.ok(columnDef('campaign_escrow_ledger', col), `Missing ${col}`);
    }
    const entityDef = columnDef('campaign_escrow_ledger', 'payout_entity_type');
    for (const e of ['INDIVIDUAL', 'PFA', 'SRL']) {
      assert.match(entityDef, new RegExp(`'${e}'`));
    }
    const shaConstraint = alterText('campaign_escrow_ledger') + tableConstraintText('campaign_escrow_ledger');
    assert.match(shaConstraint, /\^\[0-9a-f\]\{64\}\$/, 'entry_sha256 must enforce a 64-hex digest');
  });

  test('keeps net = gross - withheld and enables owner/staff RLS with no client writes', () => {
    const alter = alterText('campaign_escrow_ledger') + tableConstraintText('campaign_escrow_ledger');
    assert.match(alter, /net_eur_cents = gross_eur_cents - withheld_eur_cents/i);
    assert.equal(findStatements(/^alter table public\.campaign_escrow_ledger enable row level security$/i).length, 1);
    assert.equal(findStatements(/^revoke all on public\.campaign_escrow_ledger from anon$/i).length, 1);
    assert.equal(findStatements(/^revoke insert, update, delete on public\.campaign_escrow_ledger from authenticated$/i).length, 1);
  });
});

describe('updated_at triggers wired on mutable tables', () => {
  test('each mutable table has a set_updated_at trigger', () => {
    for (const tbl of ['brand_campaigns', 'creator_verifications', 'campaign_claims', 'campaign_escrow_ledger']) {
      assert.equal(
        findStatements(new RegExp(`^create trigger ${tbl}_set_updated_at\\b`, 'i')).length,
        1,
        `Missing updated_at trigger on ${tbl}`,
      );
    }
  });
});
