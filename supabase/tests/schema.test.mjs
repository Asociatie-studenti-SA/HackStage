// Static schema & invariant tests for the StageBuddy Tier 1 Supabase layer.
// Runs fully offline via `node --test supabase/tests/schema.test.mjs`: no Docker,
// no Postgres. The expected schema is parsed straight from docs/SPEC.md Section 4
// so the migrations cannot drift from the shared contract.

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const SUPABASE_DIR = join(dirname(fileURLToPath(import.meta.url)), '..');
const REPO_ROOT = join(SUPABASE_DIR, '..');
const MIGRATIONS_DIR = join(SUPABASE_DIR, 'migrations');

const readText = (path) => readFileSync(path, 'utf8');

// ---------------------------------------------------------------------------
// SQL lexer: strips comments and splits statements while respecting
// 'strings', E'escaped strings', "identifiers" and $tag$ dollar quotes $tag$.
// ---------------------------------------------------------------------------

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

// Splits on a separator only at parenthesis depth 0 and outside quotes.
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

// Returns the text between the '(' at openIndex and its matching ')'.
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

// ---------------------------------------------------------------------------
// Column definition parser shared by SQL migrations and SPEC.md notation.
// ---------------------------------------------------------------------------

const TYPE_ALIASES = new Map([
  ['int', 'integer'],
  ['int4', 'integer'],
  ['bool', 'boolean'],
  ['int2', 'smallint'],
]);

const normalizeType = (type) => {
  const lower = type.toLowerCase();
  return TYPE_ALIASES.get(lower) ?? lower;
};

const normalizeExpression = (expr) => (expr == null ? null : expr.replace(/\s+/g, '').toLowerCase());

const stripSchema = (name) => name.replace(/^public\./i, '');

function parseColumnDefinition(definition) {
  const [name, type, ...restTokens] = definition.trim().split(/\s+/);
  const rest = restTokens.join(' ');
  const primaryKey = /\bprimary key\b/i.test(rest);
  const defaultMatch = rest.match(
    /\bdefault\s+(.+?)(?=\s+(?:check|references|not null|null|unique|primary key)\b|$)/i,
  );
  const checkMatch = rest.match(/\bcheck\s*\((.*)\)\s*$/i);
  const referencesMatch = rest.match(/\breferences\s+([\w.]+)\s*(?:\(\s*(\w+)\s*\))?/i);
  const onDeleteMatch = rest.match(/\bon delete\s+(cascade|set null|restrict|no action)\b/i);
  return {
    name,
    type: normalizeType(type),
    primaryKey,
    notNull: primaryKey || /\bnot null\b/i.test(rest),
    unique: /\bunique\b/i.test(rest),
    default: normalizeExpression(defaultMatch?.[1] ?? null),
    check: checkMatch ? parseInCheck(checkMatch[1]) : null,
    references: referencesMatch
      ? { table: stripSchema(referencesMatch[1]), column: referencesMatch[2] ?? 'id' }
      : null,
    onDelete: onDeleteMatch ? onDeleteMatch[1].toLowerCase() : null,
  };
}

function parseInCheck(expression) {
  const match = expression.match(/^\s*\(?\s*(\w+)\s+in\s*\((.*)\)\s*\)?\s*$/i);
  assert.ok(match, `Unsupported CHECK expression: ${expression}`);
  return { column: match[1], values: [...match[2].matchAll(/'([^']*)'/g)].map((m) => m[1]) };
}

function parseTableBody(body) {
  const columns = [];
  let compositePrimaryKey = null;
  for (const element of splitTopLevel(body)) {
    const pkMatch = element.match(/^primary key\s*\((.*)\)$/i);
    if (pkMatch) {
      compositePrimaryKey = pkMatch[1].split(',').map((c) => c.trim());
    } else {
      columns.push(parseColumnDefinition(element));
    }
  }
  return { columns, compositePrimaryKey };
}

// ---------------------------------------------------------------------------
// Loaders
// ---------------------------------------------------------------------------

function loadMigrations() {
  const files = readdirSync(MIGRATIONS_DIR).filter((f) => f.endsWith('.sql')).sort();
  return files.map((file) => {
    const sql = readText(join(MIGRATIONS_DIR, file));
    return { file, sql, statements: splitSqlStatements(sql) };
  });
}

function parseMigrationTables(statements) {
  const tables = new Map();
  for (const statement of statements) {
    const match = statement.match(/^create table\s+public\.(\w+)\s*\(/i);
    if (match) {
      tables.set(match[1], parseTableBody(matchingParenBody(statement, match[0].length - 1)));
    }
  }
  return tables;
}

// SPEC notation -> SQL: `PK` -> primary key, `FK x(col)` -> references x (col).
function specDefinitionToSql(definition) {
  return definition
    .replace(/^PK\(/, 'primary key (')
    .replace(/\bPK\b/g, 'primary key')
    .replace(/\bFK\s+([\w.]+)(\(\w+\))?/g, (_, table, column) => `references ${table} ${column ?? '(id)'}`);
}

function sliceSection(markdown, startHeading, endHeading) {
  const start = markdown.indexOf(startHeading);
  assert.notEqual(start, -1, `SPEC.md is missing "${startHeading}"`);
  const end = markdown.indexOf(endHeading, start + startHeading.length);
  return markdown.slice(start, end === -1 ? undefined : end);
}

function parseSpecTables(spec) {
  const section = sliceSection(spec, '### 4.2', '**Mandatory RLS');
  const tables = new Map();
  for (const line of section.split('\n')) {
    const match = line.match(/^\d+\.\s+`(\w+)\((.*)\)`\s*$/);
    if (match) {
      const sqlBody = splitTopLevel(match[2]).map(specDefinitionToSql).join(', ');
      tables.set(match[1], parseTableBody(sqlBody));
    }
  }
  return tables;
}

function parseTicketJwtClaims(spec) {
  const section = sliceSection(spec, 'interface TicketJwtClaims', '}');
  const claims = new Map();
  for (const match of section.matchAll(/^\s*(\w+):\s*([^;]+);/gm)) {
    const literals = [...match[2].matchAll(/"([^"]+)"/g)].map((m) => m[1]);
    claims.set(match[1], { tsType: match[2].trim(), literals });
  }
  return claims;
}

// Parses `insert into public.<table> (cols) values (...), (...);` into row objects
// mapping column name -> raw SQL literal text.
function parseInsertValues(statements, table) {
  const rows = [];
  const prefix = new RegExp(`^insert into public\\.${table}\\s*\\(`, 'i');
  for (const statement of statements) {
    const head = statement.match(prefix);
    if (!head) continue;
    const columnsBody = matchingParenBody(statement, head[0].length - 1);
    const afterColumns = statement.slice(head[0].length + columnsBody.length + 1);
    const valuesMatch = afterColumns.match(/^\s*values\s*/i);
    if (!valuesMatch) continue;
    const columns = splitTopLevel(columnsBody);
    for (const tuple of splitTopLevel(afterColumns.slice(valuesMatch[0].length))) {
      const values = splitTopLevel(tuple.replace(/^\(|\)$/g, ''));
      assert.equal(values.length, columns.length, `${table} seed row has ${values.length} values for ${columns.length} columns`);
      rows.push(Object.fromEntries(columns.map((column, index) => [column, values[index]])));
    }
  }
  return rows;
}

const unquote = (literal) => {
  const match = literal.match(/^'(.*)'(?:::\w+)?$/s);
  return match ? match[1].replace(/''/g, "'") : null;
};

const findStatements = (statements, pattern) => statements.filter((s) => pattern.test(s));

const functionBody = (statements, name) => {
  const definition = statements.find((s) => new RegExp(`^create or replace function public\\.${name}\\(`, 'i').test(s));
  assert.ok(definition, `Function public.${name} is not defined`);
  return definition;
};

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

const spec = readText(join(REPO_ROOT, 'docs', 'SPEC.md'));
const migrations = loadMigrations();
const statements = migrations.flatMap((m) => m.statements);
const migrationTables = parseMigrationTables(statements);
const specTables = parseSpecTables(spec);
const seedSql = readText(join(SUPABASE_DIR, 'seed.sql'));
const seedStatements = splitSqlStatements(seedSql);
const configToml = readText(join(SUPABASE_DIR, 'config.toml'));

const TIER1_TABLES = [
  'profiles', 'user_settings', 'notifications', 'tickets', 'video_templates', 'trend_playbooks',
  'artist_broll_packs', 'videos', 'video_likes', 'video_comments', 'video_saves', 'user_follows',
];

const ENGAGEMENT_COUNTERS = [
  { table: 'video_likes', column: 'likes_count' },
  { table: 'video_comments', column: 'comments_count' },
  { table: 'video_saves', column: 'saves_count' },
];

const columnOf = (table, column) => {
  const found = migrationTables.get(table)?.columns.find((c) => c.name === column);
  assert.ok(found, `Column ${table}.${column} is missing`);
  return found;
};

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('migration files', () => {
  test('use unique, chronologically sortable timestamp prefixes', () => {
    const prefixes = migrations.map((m) => m.file.match(/^(\d{14})_[a-z0-9_]+\.sql$/)?.[1]);
    assert.ok(prefixes.every(Boolean), `Bad migration file names: ${migrations.map((m) => m.file)}`);
    assert.equal(new Set(prefixes).size, prefixes.length, 'Duplicate migration timestamps');
  });

  test('every file lexes into terminated statements with balanced quotes and parentheses', () => {
    for (const { file, statements: fileStatements } of migrations) {
      assert.ok(fileStatements.length > 0, `${file} has no statements`);
    }
  });

  test('enable PostGIS for the SRID 4326 venue geometry tiers', () => {
    assert.ok(findStatements(statements, /^create extension if not exists postgis\b/i).length >= 1);
  });
});

describe('Tier 1 tables match docs/SPEC.md Section 4.2', () => {
  test('SPEC.md declares exactly the 12 Tier 1 tables', () => {
    assert.deepEqual([...specTables.keys()], TIER1_TABLES);
  });

  test('Tier 1 migrations create exactly the 12 Tier 1 tables in public (and later tiers preserve them)', () => {
    const tier1OnlyStatements = migrations
      .filter((m) => m.file.startsWith('202612121'))
      .flatMap((m) => m.statements);
    const tier1MigrationTables = parseMigrationTables(tier1OnlyStatements);
    assert.deepEqual([...tier1MigrationTables.keys()].sort(), [...TIER1_TABLES].sort());
    for (const table of TIER1_TABLES) {
      assert.ok(migrationTables.has(table), `Tier 1 table ${table} missing from combined migrations`);
    }
  });

  for (const table of TIER1_TABLES) {
    test(`${table}: columns, types, nullability, defaults, FKs and CHECKs`, () => {
      const expected = specTables.get(table);
      const actual = migrationTables.get(table);
      assert.ok(actual, `Table ${table} not created`);
      assert.deepEqual(actual.columns.map((c) => c.name), expected.columns.map((c) => c.name), `${table} column list/order`);
      assert.deepEqual(actual.compositePrimaryKey, expected.compositePrimaryKey, `${table} composite primary key`);

      for (const expectedColumn of expected.columns) {
        const actualColumn = actual.columns.find((c) => c.name === expectedColumn.name);
        const where = `${table}.${expectedColumn.name}`;
        assert.equal(actualColumn.type, expectedColumn.type, `${where} type`);
        assert.equal(actualColumn.primaryKey, expectedColumn.primaryKey, `${where} primary key`);
        assert.equal(actualColumn.notNull, expectedColumn.notNull, `${where} NOT NULL`);
        assert.equal(actualColumn.unique, expectedColumn.unique, `${where} UNIQUE`);
        assert.equal(actualColumn.default, expectedColumn.default, `${where} DEFAULT`);
        assert.deepEqual(actualColumn.check, expectedColumn.check, `${where} CHECK`);
        assert.deepEqual(actualColumn.references, expectedColumn.references, `${where} FK target`);
        if (expectedColumn.onDelete) {
          assert.equal(actualColumn.onDelete, expectedColumn.onDelete, `${where} ON DELETE`);
        }
      }
    });
  }

  test('every auth.users FK declares an explicit ON DELETE rule (GDPR Art. 17 erasure)', () => {
    for (const [table, { columns }] of migrationTables) {
      for (const column of columns.filter((c) => c.references?.table === 'auth.users')) {
        assert.ok(column.onDelete, `${table}.${column.name} has no ON DELETE rule`);
      }
    }
  });
});

describe('GDPR Art. 25 privacy-by-default', () => {
  for (const [table, column] of [
    ['user_settings', 'share_location_on_map'],
    ['user_settings', 'is_public_account'],
    ['videos', 'is_public'],
  ]) {
    test(`${table}.${column} is boolean NOT NULL DEFAULT false`, () => {
      const definition = columnOf(table, column);
      assert.equal(definition.type, 'boolean');
      assert.equal(definition.notNull, true);
      assert.equal(definition.default, 'false');
    });
  }

  test('new auth users get a user_settings row that relies on the column defaults', () => {
    const body = functionBody(statements, 'handle_new_auth_user');
    assert.match(body, /insert into public\.user_settings \(user_id\)\s+values \(new\.id\)/i);
    assert.ok(findStatements(statements, /^create trigger on_auth_user_created\s+after insert on auth\.users\b/i).length === 1);
  });

  test('clients cannot write videos.is_public directly; only publish_video derives it', () => {
    const videoGrants = findStatements(statements, /^grant update \(.*\) on public\.videos to authenticated$/is);
    assert.equal(videoGrants.length, 1);
    assert.doesNotMatch(videoGrants[0], /\bis_public\b/);
    assert.ok(findStatements(statements, /^revoke insert, update on public\.videos from authenticated$/i).length === 1);
  });

  test('publish_video sets is_public = is_public_account AND parental_consent_ok from a VALID ticket', () => {
    const body = functionBody(statements, 'publish_video');
    assert.match(body, /security definer/i);
    assert.match(body, /set is_public = coalesce\(s\.is_public_account, false\)\s+and public\.current_parental_consent_ok\(caller_id\)/i);
    assert.match(body, /v\.user_id = caller_id/);
    const consent = functionBody(statements, 'current_parental_consent_ok');
    assert.match(consent, /t\.ticket_status = 'VALID'/);
    assert.match(consent, /t\.parental_consent_ok/);
    assert.ok(findStatements(statements, /^grant execute on function public\.publish_video\(uuid\) to authenticated$/i).length === 1);
  });

  test('turning is_public_account off hides every clip of that user again', () => {
    const trigger = findStatements(statements, /^create trigger user_settings_hide_videos_when_private\b/i)[0];
    assert.ok(trigger, 'privacy fallback trigger missing');
    assert.match(trigger, /after update of is_public_account on public\.user_settings/i);
    assert.match(trigger, /when \(old\.is_public_account and not new\.is_public_account\)/i);
    assert.match(functionBody(statements, 'hide_videos_when_account_private'), /set is_public = false/i);
  });
});

describe('atomic engagement counter triggers', () => {
  const counterFunction = functionBody(statements, 'bump_video_counter');

  test('bump_video_counter performs one atomic, non-negative UPDATE on public.videos', () => {
    assert.match(counterFunction, /returns trigger/i);
    assert.match(counterFunction, /security definer/i);
    assert.match(counterFunction, /'update public\.videos set %1\$I = greatest\(%1\$I \+ \$1, 0\) where id = \$2'/);
    assert.match(counterFunction, /case tg_op when 'INSERT' then 1 else -1 end/);
  });

  for (const { table, column } of ENGAGEMENT_COUNTERS) {
    test(`${table} maintains videos.${column} on insert and delete`, () => {
      const triggers = findStatements(statements, new RegExp(`^create trigger \\w+\\s+after insert or delete on public\\.${table}\\b`, 'i'));
      assert.equal(triggers.length, 1, `${table} needs exactly one counter trigger`);
      assert.match(triggers[0], new RegExp(`for each row execute function public\\.bump_video_counter\\('${column}'\\)`, 'i'));
      assert.match(counterFunction, new RegExp(`'${column}'`), `${column} missing from the counter whitelist`);
      assert.equal(columnOf('videos', column).default, '0');
    });
  }

  test('clients cannot write counter columns directly', () => {
    const grants = findStatements(statements, /^grant update \(.*\) on public\.videos to authenticated$/is).join(' ');
    for (const { column } of ENGAGEMENT_COUNTERS) {
      assert.doesNotMatch(grants, new RegExp(`\\b${column}\\b`));
    }
  });
});

describe('custom_access_token_hook signs TicketJwtClaims', () => {
  const claims = parseTicketJwtClaims(spec);
  const hook = functionBody(statements, 'custom_access_token_hook');

  test('SPEC.md defines the six TicketJwtClaims fields', () => {
    assert.deepEqual([...claims.keys()], [
      'ticket_id', 'ticket_tier', 'is_adult_18_plus', 'age_tier', 'parental_consent_ok', 'app_role',
    ]);
  });

  test('hook signature follows the Supabase Auth contract', () => {
    assert.match(hook, /^create or replace function public\.custom_access_token_hook\(event jsonb\)\s+returns jsonb/i);
    assert.match(hook, /return jsonb_set\(event, '\{claims\}', claims\)/);
  });

  test('every TicketJwtClaims key is merged into claims.app_metadata', () => {
    assert.match(hook, /jsonb_set\(\s*claims,\s*'\{app_metadata\}',\s*coalesce\(claims -> 'app_metadata', '\{\}'::jsonb\) \|\| ticket_claims\s*\)/);
    for (const key of claims.keys()) {
      assert.match(hook, new RegExp(`'${key}',`), `claim ${key} not injected`);
    }
  });

  test('claim literals stay within the SPEC unions and the tickets CHECK constraints', () => {
    for (const literal of claims.get('age_tier').literals) assert.match(hook, new RegExp(`'${literal}'`));
    for (const literal of claims.get('app_role').literals) assert.match(hook, new RegExp(`'${literal}'`));
    assert.deepEqual(claims.get('ticket_tier').literals, columnOf('tickets', 'ticket_tier').check.values);
    assert.deepEqual(claims.get('age_tier').literals, columnOf('tickets', 'age_tier').check.values);
  });

  test('claims come only from a VALID ticket and fall back to the safest values', () => {
    assert.match(hook, /t\.ticket_status = 'VALID'/);
    assert.match(hook, /coalesce\(linked_ticket\.is_adult_18_plus, false\)/);
    assert.match(hook, /coalesce\(linked_ticket\.parental_consent_ok, false\)/);
    assert.match(hook, /else 'MINOR_OR_UNVERIFIED'/);
    assert.match(hook, /else 'attendee'/);
  });

  test('only supabase_auth_admin may execute the hook', () => {
    assert.ok(findStatements(statements, /^grant execute on function public\.custom_access_token_hook\(jsonb\) to supabase_auth_admin$/i).length === 1);
    assert.ok(findStatements(statements, /^revoke execute on function public\.custom_access_token_hook\(jsonb\) from public, anon, authenticated$/i).length === 1);
    assert.ok(findStatements(statements, /^create policy \w+ on public\.tickets\s+for select to supabase_auth_admin\b/i).length === 1);
  });

  test('config.toml enables the hook with the pg-functions URI', () => {
    assert.match(configToml, /\[auth\.hook\.custom_access_token\]\s*\nenabled = true\s*\nuri = "pg-functions:\/\/postgres\/public\/custom_access_token_hook"/);
  });
});

describe('row level security', () => {
  const policiesFor = (table) => findStatements(statements, new RegExp(`^create policy \\w+ on public\\.${table}\\b`, 'i'));

  for (const table of TIER1_TABLES) {
    test(`${table} has RLS enabled and at least one policy`, () => {
      assert.ok(findStatements(statements, new RegExp(`^alter table public\\.${table} enable row level security$`, 'i')).length === 1);
      assert.ok(policiesFor(table).length > 0, `${table} has no policies`);
    });
  }

  test('notifications: users read and mark only rows where user_id = auth.uid()', () => {
    const policies = policiesFor('notifications');
    assert.deepEqual(policies.map((p) => p.match(/for (\w+) to/i)[1]).sort(), ['select', 'update']);
    for (const policy of policies) assert.match(policy, /user_id = \(select auth\.uid\(\)\)/);
    assert.ok(findStatements(statements, /^grant update \(is_read\) on public\.notifications to authenticated$/i).length === 1);
  });

  test('tickets: users read only their own row and have no write path', () => {
    const clientPolicies = policiesFor('tickets').filter((p) => /to authenticated\b/i.test(p));
    assert.equal(clientPolicies.length, 1);
    assert.match(clientPolicies[0], /for select to authenticated\s+using \(user_id = \(select auth\.uid\(\)\)\)/i);
    assert.ok(findStatements(statements, /^revoke insert, update, delete on public\.tickets from authenticated$/i).length === 1);
    assert.ok(findStatements(statements, /^revoke all on public\.tickets from anon$/i).length === 1);
  });

  test('user_settings stays private to its owner', () => {
    for (const policy of policiesFor('user_settings')) {
      assert.match(policy, /to authenticated/i);
      assert.match(policy, /user_id = \(select auth\.uid\(\)\)/);
    }
  });

  test('engagement inserts are bound to the caller and to videos they can see', () => {
    for (const table of ['video_likes', 'video_comments', 'video_saves']) {
      const insert = policiesFor(table).find((p) => /for insert/i.test(p));
      assert.ok(insert, `${table} has no insert policy`);
      assert.match(insert, /user_id = \(select auth\.uid\(\)\)/);
      assert.match(insert, /exists \(select 1 from public\.videos as v where v\.id = video_id\)/);
    }
  });

  test('user_follows forbids self-follows', () => {
    const insert = policiesFor('user_follows').find((p) => /for insert/i.test(p));
    assert.match(insert, /target_user_id <> \(select auth\.uid\(\)\)/);
  });

  test('every SECURITY DEFINER function pins an empty search_path', () => {
    const definers = findStatements(statements, /^create or replace function[\s\S]*\bsecurity definer\b/i);
    assert.ok(definers.length >= 4);
    for (const definition of definers) assert.match(definition, /set search_path = ''/);
  });
});

describe('seed.sql (Beach, Please! 2026, Costinești)', () => {
  test('uses comma-below Romanian diacritics and zero Turkish cedillas', () => {
    assert.doesNotMatch(seedSql, /[\u015E\u015F\u0162\u0163]/);
    assert.match(seedSql, /Costinești/);
    assert.match(seedSql, /[\u0218\u0219\u021A\u021B]/);
  });

  test('writes only to Tier 1 tables and auth', () => {
    const targets = new Set(seedStatements.map((s) => s.match(/^(?:insert into|update)\s+([\w.]+)/i)?.[1]).filter(Boolean));
    for (const target of targets) {
      assert.ok(target.startsWith('auth.') || TIER1_TABLES.includes(stripSchema(target)), `Unexpected seed target ${target}`);
    }
  });

  test('never hard-codes engagement counters or videos.is_public', () => {
    const videoInsert = seedStatements.find((s) => /^insert into public\.videos\b/i.test(s));
    assert.ok(videoInsert, 'seed must insert videos');
    const columns = splitTopLevel(matchingParenBody(videoInsert, videoInsert.indexOf('(')));
    for (const { column } of ENGAGEMENT_COUNTERS) assert.ok(!columns.includes(column), `seed sets ${column}`);
    assert.match(videoInsert, /s\.is_public_account and t\.parental_consent_ok/);
  });

  test('every seeded CHECK-constrained literal is an allowed value', () => {
    for (const [table, { columns }] of migrationTables) {
      const rows = parseInsertValues(seedStatements, table);
      for (const column of columns.filter((c) => c.check)) {
        for (const row of rows.filter((r) => r[column.name] !== undefined)) {
          assert.ok(column.check.values.includes(unquote(row[column.name])), `${table}.${column.name} = ${row[column.name]}`);
        }
      }
    }
  });

  test('notifications carry RO/EN copy and safety alerts bypass tier gating', () => {
    const rows = parseInsertValues(seedStatements, 'notifications');
    assert.ok(rows.length > 0);
    for (const row of rows) {
      for (const field of ['title_i18n', 'body_i18n']) {
        const copy = JSON.parse(unquote(row[field]));
        assert.ok(copy.ro && copy.en, `${field} needs ro and en`);
      }
      if (unquote(row.category) === 'safety') assert.equal(row.required_tier, '0');
    }
  });

  test('templates ship RO/EN copy and engagement rows reference seeded videos', () => {
    for (const row of parseInsertValues(seedStatements, 'video_templates')) {
      for (const field of ['title_i18n', 'theme_i18n']) {
        const copy = JSON.parse(unquote(row[field]));
        assert.ok(copy.ro && copy.en, `${row.trend_id} ${field} needs ro and en`);
      }
    }
    const videoInsert = seedStatements.find((s) => /^insert into public\.videos\b/i.test(s));
    const seededVideoIds = new Set([...videoInsert.matchAll(/'(e1000000-[0-9a-f-]+)'::uuid/g)].map((m) => m[1]));
    for (const { table } of ENGAGEMENT_COUNTERS) {
      for (const row of parseInsertValues(seedStatements, table)) {
        assert.ok(seededVideoIds.has(unquote(row.video_id)), `${table} references unknown video ${row.video_id}`);
      }
    }
  });

  test('seeded clips respect the 5-hashtag export cap and follows are never self-follows', () => {
    for (const match of seedSql.matchAll(/array\[([^\]]*)\]/g)) {
      const tags = [...match[1].matchAll(/'(#[^']+)'/g)];
      assert.ok(tags.length <= 5, `Too many hashtags: ${match[0]}`);
    }
    for (const row of parseInsertValues(seedStatements, 'user_follows')) {
      assert.notEqual(row.follower_id, row.target_user_id);
    }
  });
});

describe('supabase/config.toml', () => {
  test('pins Postgres 15, runs migrations and loads seed.sql', () => {
    assert.match(configToml, /^project_id = "stagebuddy"$/m);
    assert.match(configToml, /\[db\][^[]*major_version = 15/);
    assert.match(configToml, /\[db\.seed\]\s*\nenabled = true\s*\nsql_paths = \["\.\/seed\.sql"\]/);
    assert.match(configToml, /site_url = "stagebuddy:\/\/"/);
  });
});
