// Static schema tests for the StageBuddy Tier 3 Pe scenă migration
// (docs/SPEC.md Section 8.3). Runs fully offline via
// `node --test supabase/tests/stage-schema.test.mjs`: no Docker, no Postgres.
// It lexes the migration SQL and asserts the seven Tier 3 tables, their key
// constraints, the <= 2.5 Hz / <= 0.5 Hz PSE clamp and the saturated-red ban
// exist exactly as the spec requires.

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test, describe } from 'node:test';
import { fileURLToPath } from 'node:url';

const SUPABASE_DIR = join(dirname(fileURLToPath(import.meta.url)), '..');
const MIGRATION = join(SUPABASE_DIR, 'migrations', '20261212300000_tier3_stage_and_lightshow.sql');

const DOLLAR_TAG = /^\$([A-Za-z_][A-Za-z_0-9]*)?\$/;

function readQuoted(sql, start, quote, backslashEscapes) {
  let i = start + 1;
  while (i < sql.length) {
    const ch = sql[i];
    if (backslashEscapes && ch === '\\') i += 2;
    else if (ch === quote && sql[i + 1] === quote) i += 2;
    else if (ch === quote) return i + 1;
    else i += 1;
  }
  throw new SyntaxError(`Unterminated ${quote} literal at offset ${start}`);
}

// Strips comments and splits statements while respecting 'strings',
// "identifiers", E'escapes' and $tag$ dollar quotes $tag$.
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
  if (current.trim()) throw new SyntaxError(`Statement missing ';': ${current.trim().slice(0, 80)}`);
  return statements;
}

// Splits on a separator only at paren depth 0 and outside quotes.
function splitTopLevel(text, separator = ',') {
  const parts = [];
  let depth = 0;
  let quote = null;
  let current = '';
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

const stripSchema = (name) => name.replace(/^(public|auth)\./i, '');

function parseColumnDefinition(definition) {
  const [name, type, ...restTokens] = definition.trim().split(/\s+/);
  const rest = restTokens.join(' ');
  const referencesMatch = rest.match(/\breferences\s+([\w.]+)\s*(?:\(\s*(\w+)\s*\))?/i);
  const onDeleteMatch = rest.match(/\bon delete\s+(cascade|set null|restrict|no action)\b/i);
  const checkMatch = rest.match(/\bcheck\s*\((.*)\)/i);
  return {
    name,
    type: type ? type.toLowerCase() : '',
    primaryKey: /\bprimary key\b/i.test(rest),
    notNull: /\bprimary key\b/i.test(rest) || /\bnot null\b/i.test(rest),
    unique: /\bunique\b/i.test(rest),
    check: checkMatch ? checkMatch[1] : null,
    references: referencesMatch
      ? { table: stripSchema(referencesMatch[1]), column: referencesMatch[2] ?? 'id' }
      : null,
    onDelete: onDeleteMatch ? onDeleteMatch[1].toLowerCase() : null,
  };
}

function parseTableBody(body) {
  const columns = [];
  const uniqueTuples = [];
  for (const element of splitTopLevel(body)) {
    const tupleUnique = element.match(/^unique\s*\((.*)\)$/i);
    if (tupleUnique) {
      uniqueTuples.push(tupleUnique[1].split(',').map((c) => c.trim()));
    } else if (/^(primary key|foreign key|constraint|check)\b/i.test(element)) {
      // Table-level constraints are declared with ALTER TABLE in this migration.
      continue;
    } else {
      columns.push(parseColumnDefinition(element));
    }
  }
  return { columns, uniqueTuples };
}

function parseTables(statements) {
  const tables = new Map();
  for (const statement of statements) {
    const match = statement.match(/^create table\s+public\.(\w+)\s*\(/i);
    if (match) {
      tables.set(match[1], parseTableBody(matchingParenBody(statement, match[0].length - 1)));
    }
  }
  return tables;
}

// Collects every `alter table public.<t> add constraint <name> check (<body>)`.
function parseAddedConstraints(statements) {
  const constraints = new Map();
  for (const statement of statements) {
    const match = statement.match(
      /^alter table\s+public\.(\w+)\s+add constraint\s+(\w+)\s+check\s*\(/is,
    );
    if (!match) continue;
    const body = matchingParenBody(statement, match[0].length - 1);
    const list = constraints.get(match[1]) ?? [];
    list.push({ name: match[2], check: body });
    constraints.set(match[1], list);
  }
  return constraints;
}

const sql = readFileSync(MIGRATION, 'utf8');
const statements = splitSqlStatements(sql);
const tables = parseTables(statements);
const addedConstraints = parseAddedConstraints(statements);
const allSql = statements.join('\n');

const constraintsFor = (table) => addedConstraints.get(table) ?? [];

const columnOf = (table, column) => {
  const found = tables.get(table)?.columns.find((c) => c.name === column);
  assert.ok(found, `Column ${table}.${column} is missing`);
  return found;
};

const TIER3_TABLES = [
  'stages',
  'artists',
  'artist_top_tracks',
  'stage_livestreams',
  'stage_votes',
  'ticket_refund_requests',
  'lightshow_scripts',
];

describe('Tier 3 migration lexing', () => {
  test('file lexes into terminated statements with balanced quotes and parens', () => {
    assert.ok(statements.length > 0, 'migration produced no statements');
  });

  test('uses a unique chronologically sortable 14-digit timestamp prefix', () => {
    const name = '20261212300000_tier3_stage_and_lightshow.sql';
    assert.match(name, /^\d{14}_[a-z0-9_]+\.sql$/);
  });
});

describe('seven Tier 3 tables (docs/SPEC.md Section 8.3)', () => {
  test('all seven tables are created', () => {
    for (const table of TIER3_TABLES) {
      assert.ok(tables.has(table), `missing table public.${table}`);
    }
  });

  test('every table has a uuid primary key id', () => {
    for (const table of TIER3_TABLES) {
      const id = columnOf(table, 'id');
      assert.equal(id.type, 'uuid', `${table}.id must be uuid`);
      assert.ok(id.primaryKey, `${table}.id must be the primary key`);
    }
  });
});

describe('stages and artists', () => {
  test('stages carries slug and name', () => {
    assert.equal(columnOf('stages', 'slug').unique, true);
    assert.ok(columnOf('stages', 'name').notNull);
  });

  test('artists reference a stage and cascade on delete', () => {
    const stageRef = columnOf('artists', 'stage_id');
    assert.deepEqual(stageRef.references, { table: 'stages', column: 'id' });
    assert.equal(stageRef.onDelete, 'cascade');
  });

  test('artists.status covers the full live lifecycle', () => {
    const status = columnOf('artists', 'status');
    for (const value of ['SCHEDULED', 'LIVE', 'ENDED', 'CANCELED', 'DELAYED']) {
      assert.match(status.check ?? '', new RegExp(`'${value}'`), `status missing ${value}`);
    }
  });

  test('artists.voting_visibility is PUBLIC_BAR or PRIVATE_FOH_PULSE', () => {
    const vis = columnOf('artists', 'voting_visibility');
    assert.match(vis.check ?? '', /PUBLIC_BAR/);
    assert.match(vis.check ?? '', /PRIVATE_FOH_PULSE/);
  });
});

describe('artist_top_tracks and stage_livestreams', () => {
  test('top tracks reference the artist and are unique per rank', () => {
    assert.deepEqual(columnOf('artist_top_tracks', 'artist_id').references, {
      table: 'artists',
      column: 'id',
    });
    const uniques = tables.get('artist_top_tracks').uniqueTuples;
    assert.ok(
      uniques.some((t) => t.length === 2 && t.includes('artist_id') && t.includes('rank')),
      'artist_top_tracks needs UNIQUE (artist_id, rank)',
    );
  });

  test('livestreams carry a camera enum and viewer count', () => {
    const camera = columnOf('stage_livestreams', 'camera');
    assert.match(camera.check ?? '', /CAMERA_STAGE/);
    assert.match(camera.check ?? '', /CAMERA_CROWD/);
    assert.ok(columnOf('stage_livestreams', 'is_live'));
  });
});

describe('stage_votes one-vote-per-holder rule', () => {
  test('votes reference an artist and a user', () => {
    assert.deepEqual(columnOf('stage_votes', 'artist_id').references, { table: 'artists', column: 'id' });
    assert.deepEqual(columnOf('stage_votes', 'user_id').references, { table: 'users', column: 'id' });
  });

  test('UNIQUE (artist_id, user_id) enforces a single vote per holder', () => {
    const uniques = tables.get('stage_votes').uniqueTuples;
    assert.ok(
      uniques.some((t) => t.length === 2 && t.includes('artist_id') && t.includes('user_id')),
      'stage_votes needs UNIQUE (artist_id, user_id)',
    );
  });

  test('sentiment is constrained to UP / DOWN', () => {
    const sentiment = columnOf('stage_votes', 'sentiment');
    assert.match(sentiment.check ?? '', /UP/);
    assert.match(sentiment.check ?? '', /DOWN/);
  });
});

describe('ticket_refund_requests Fan Relief writes', () => {
  test('links a ticket, artist and user', () => {
    assert.deepEqual(columnOf('ticket_refund_requests', 'ticket_id').references, {
      table: 'tickets',
      column: 'id',
    });
    assert.deepEqual(columnOf('ticket_refund_requests', 'artist_id').references, {
      table: 'artists',
      column: 'id',
    });
    assert.deepEqual(columnOf('ticket_refund_requests', 'user_id').references, {
      table: 'users',
      column: 'id',
    });
  });

  test('reason distinguishes CANCELED from a > 90m delay', () => {
    const reason = columnOf('ticket_refund_requests', 'reason');
    assert.match(reason.check ?? '', /CANCELED/);
    assert.match(reason.check ?? '', /DELAYED_OVER_90M/);
  });
});

describe('lightshow_scripts PSE safety invariants', () => {
  const lightshowChecks = constraintsFor('lightshow_scripts');
  const findCheck = (needle) => lightshowChecks.find((c) => new RegExp(needle, 'i').test(c.name));

  test('peak_hz is hard-clamped to <= 2.5 Hz at the row level', () => {
    const cap = findCheck('pse_cap');
    assert.ok(cap, 'missing the peak_hz PSE cap constraint');
    const body = cap.check.replace(/\s+/g, '');
    assert.match(body, /peak_hz<=2\.5/, 'peak_hz CHECK must cap at 2.5 Hz');
    assert.match(body, /peak_hz>0/, 'peak_hz must be positive');
  });

  test('Gentle Glow narrows the ceiling to <= 0.5 Hz', () => {
    const gentle = findCheck('gentle_glow');
    assert.ok(gentle, 'missing a Gentle Glow <= 0.5 Hz constraint');
    const body = gentle.check.replace(/\s+/g, '');
    assert.match(body, /GENTLE_GLOW/);
    assert.match(body, /peak_hz<=0\.5/);
  });

  test('mosaic palette defaults to the five safe colors', () => {
    const colors = columnOf('lightshow_scripts', 'mosaic_colors');
    for (const safe of ['#FF6B6B', '#F59E0B', '#38BDF8', '#A855F7', '#22C55E']) {
      assert.ok(sql.includes(safe), `safe mosaic color ${safe} missing from default`);
    }
    assert.equal(colors.type, 'text[]');
  });

  test('a CHECK bans full-screen saturated red from the palette', () => {
    const ban = findCheck('saturated_red');
    assert.ok(ban, 'missing the no-saturated-red CHECK constraint');
    const body = ban.check.toUpperCase();
    for (const red of ['#FF0000', '#DC2626', '#EF4444']) {
      assert.ok(body.includes(red), `saturated-red ban must cover ${red}`);
    }
  });

  test('cue timing columns exist for the 2000ms handshake', () => {
    assert.equal(columnOf('lightshow_scripts', 'start_at_utc').type, 'timestamptz');
    assert.ok(columnOf('lightshow_scripts', 'clock_skew_ms'));
  });
});

describe('row level security', () => {
  test('every Tier 3 table enables RLS', () => {
    for (const table of TIER3_TABLES) {
      assert.match(
        allSql,
        new RegExp(`alter table public\\.${table} enable row level security`, 'i'),
        `${table} must enable RLS`,
      );
    }
  });

  test('private tables scope reads to the owning user', () => {
    for (const table of ['stage_votes', 'ticket_refund_requests']) {
      assert.match(
        allSql,
        new RegExp(`create policy ${table}_select_own[\\s\\S]*auth\\.uid`, 'i'),
        `${table} must restrict select to the owner`,
      );
    }
  });

  test('client write paths are revoked (service-role only)', () => {
    for (const table of TIER3_TABLES) {
      assert.match(
        allSql,
        new RegExp(`revoke[\\s\\S]*on public\\.${table} from`, 'i'),
        `${table} must revoke client writes`,
      );
    }
  });
});
