// Static schema & invariant tests for StageBuddy Tier 5 Mâncare (docs/SPEC.md Section 10).
// Runs fully offline via `node --test supabase/tests/food-schema.test.mjs`: no Docker, no Postgres.

import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const SUPABASE_DIR = join(dirname(fileURLToPath(import.meta.url)), '..');
const REPO_ROOT = join(SUPABASE_DIR, '..');
const MIGRATIONS_DIR = join(SUPABASE_DIR, 'migrations');
const TIER5_MIGRATION_PREFIX = '202612125';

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
    for (const element of elements) {
      const [name, ...rest] = element.trim().split(/\s+/);
      columns.push({ name, definition: rest.join(' ') });
    }
    tables.set(match[1], { columns, raw: statement });
  }
  return tables;
}

const tier5Files = readdirSync(MIGRATIONS_DIR)
  .filter((f) => f.startsWith(TIER5_MIGRATION_PREFIX) && f.endsWith('.sql'))
  .sort();

const tier5Migrations = tier5Files.map((file) => {
  const sql = readFileSync(join(MIGRATIONS_DIR, file), 'utf8');
  return { file, sql, statements: splitSqlStatements(sql) };
});

const statements = tier5Migrations.flatMap((m) => m.statements);
const tables = parseMigrationTables(statements);
const specText = readFileSync(join(REPO_ROOT, 'docs', 'SPEC.md'), 'utf8');

const findStatements = (pattern) => statements.filter((s) => pattern.test(s));
const columnDef = (table, col) => tables.get(table)?.columns.find((c) => c.name === col)?.definition ?? null;
const alterText = (table) => findStatements(new RegExp(`^alter table public\\.${table}\\b`, 'i')).join('\n');

const MISSPELLED_NEXT_UP = ['Urmeaz', 'a:'].join('');

const TIER5_TABLES = [
  'food_vendors',
  'food_menu_items',
  'wristband_wallets',
  'wallet_ledger_entries',
  'food_orders',
  'food_order_items',
  'food_safety_reports',
  'stall_outbreak_alerts',
];

describe('Tier 5 Mâncare migrations', () => {
  test('provide 202612125* SQL file(s) with valid statements and zero Turkish cedillas', () => {
    assert.ok(tier5Migrations.length >= 1);
    for (const { file, sql, statements: fileStatements } of tier5Migrations) {
      assert.match(file, /^202612125\d{5}_[a-z0-9_]+\.sql$/);
      assert.ok(fileStatements.length > 0, `${file} must have statements`);
      assert.doesNotMatch(sql, /[\u015E\u015F\u0162\u0163]/, `Turkish cedilla in ${file}`);
      assert.equal(sql.includes(MISSPELLED_NEXT_UP), false, `Uncorrected next-up typo in ${file}`);
    }
  });

  test('create all 8 Tier 5 tables named in docs/SPEC.md Section 10.3', () => {
    const specSection10 = specText.slice(specText.indexOf('## 10. Tier 5'));
    for (const table of TIER5_TABLES) {
      assert.match(specSection10, new RegExp(`\`${table}\``), `Spec missing ${table}`);
      assert.ok(tables.has(table), `Missing Tier 5 table public.${table}`);
    }
    assert.deepEqual([...tables.keys()].sort(), [...TIER5_TABLES].sort());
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
    const definers = findStatements(/^create or replace function[\s\S]*\bsecurity definer\b/i);
    assert.ok(definers.length >= 4);
    for (const definer of definers) {
      assert.match(definer, /set search_path = ''/);
    }
  });
});

describe('food_vendors & food_menu_items: Dual 11%/21% VAT & 18+ lock flags', () => {
  test('food_vendors models cuisine, wait_minutes for >=35m load shedding, and halt flag', () => {
    const cuisineDef = columnDef('food_vendors', 'cuisine');
    for (const c of ['chinezesc', 'traditional', 'vegan', 'general']) {
      assert.match(cuisineDef, new RegExp(`'${c}'`));
    }
    assert.ok(columnDef('food_vendors', 'wait_minutes'));
    assert.ok(columnDef('food_vendors', 'has_offers'));
    assert.match(columnDef('food_vendors', 'is_halted'), /^boolean not null default false/i);
  });

  test('food_menu_items enforces vat_rate CHECK (11 | 21), is_alcohol, is_energy_drink, and 21% restricted VAT', () => {
    const vatDef = columnDef('food_menu_items', 'vat_rate');
    assert.ok(vatDef);
    assert.match(vatDef, /check\s*\(vat_rate in \(11,\s*21\)\)/i);
    assert.match(columnDef('food_menu_items', 'price_bani'), /^bigint\b/i);
    assert.match(columnDef('food_menu_items', 'is_alcohol'), /^boolean not null default false/i);
    assert.match(columnDef('food_menu_items', 'is_energy_drink'), /^boolean not null default false/i);

    const alter = alterText('food_menu_items');
    assert.match(alter, /unique \(id, vendor_id\)/i);
    assert.match(alter, /not is_alcohol and not is_energy_drink[\s\S]*vat_rate = 21/i);
  });
});

describe('wristband_wallets & wallet_ledger_entries: double-entry integer bani ledger', () => {
  test('enforces non-negative integer bani balances, 0 RON fee, and debit/credit ledger entries', () => {
    assert.match(columnDef('wristband_wallets', 'balance_bani'), /^bigint not null default 0/i);
    assert.match(alterText('wristband_wallets'), /balance_bani >= 0/i);

    const dirDef = columnDef('wallet_ledger_entries', 'direction');
    assert.match(dirDef, /'debit'/);
    assert.match(dirDef, /'credit'/);
    assert.match(columnDef('wallet_ledger_entries', 'amount_bani'), /^bigint not null/i);
    assert.match(columnDef('wallet_ledger_entries', 'balance_after_bani'), /^bigint not null/i);
    assert.match(columnDef('wallet_ledger_entries', 'tx_group_id'), /^uuid not null/i);
    assert.match(alterText('wallet_ledger_entries'), /amount_bani > 0 and fee_bani = 0 and balance_after_bani >= 0/i);
  });

  test('debit_wristband_for_order locks wallet FOR UPDATE and writes paired debit + credit entries', () => {
    const fn = findStatements(/^create or replace function public\.debit_wristband_for_order\(/i)[0];
    assert.ok(fn, 'debit_wristband_for_order missing');
    assert.match(fn, /for update/i);
    assert.match(fn, /INSUFFICIENT_WRISTBAND_BALANCE/);
    assert.match(fn, /'debit',\s*'USER_POCKET'/i);
    assert.match(fn, /'credit',\s*'MERCHANT_CLEARING'/i);
  });
});

describe('food_orders & food_order_items: 1 order = 1 vendor, 18+ RPC, 118B QR fields', () => {
  test('food_orders includes lane_id, status, items_hash, nonce, qr_payload, and default-OFF fiscal receipt', () => {
    for (const col of ['lane_id', 'status', 'items_hash', 'nonce', 'qr_payload', 'vat_11_bani', 'vat_21_bani', 'age_check_required']) {
      assert.ok(columnDef('food_orders', col), `Missing food_orders.${col}`);
    }
    assert.match(columnDef('food_orders', 'print_fiscal_receipt'), /^boolean not null default false/i);
    assert.match(columnDef('food_orders', 'nonce'), /\bunique\b/i);
    const statusDef = columnDef('food_orders', 'status');
    for (const s of ['AUTHORIZED', 'QR_ISSUED', 'QR_SCANNED_COMPLETED', 'VOIDED']) {
      assert.match(statusDef, new RegExp(`'${s}'`));
    }
    assert.match(alterText('food_orders'), /items_hash ~ '\^\[0-9a-f\]\{64\}\$'/i);
  });

  test('food_order_items enforces 1 order = 1 vendor via composite foreign keys', () => {
    const alter = alterText('food_order_items');
    assert.match(alter, /foreign key \(order_id, vendor_id\) references public\.food_orders \(id, vendor_id\)/i);
    assert.match(alter, /foreign key \(menu_item_id, vendor_id\) references public\.food_menu_items \(id, vendor_id\)/i);
  });

  test('place_food_order blocks BOTH alcohol AND energy drinks for minors/guests and holds card 180s', () => {
    const fn = findStatements(/^create or replace function public\.place_food_order\(/i)[0];
    assert.ok(fn, 'place_food_order missing');
    assert.match(fn, /public\.viewer_is_adult_18_plus\(\)/i);
    assert.match(fn, /v_item\.is_alcohol or v_item\.is_energy_drink/i);
    assert.match(fn, /AGE_18_REQUIRED/);
    assert.match(fn, /MULTI_VENDOR_ORDER/);
    assert.match(fn, /interval '180 seconds'/i);
    assert.match(fn, /debit_wristband_for_order/i);
  });

  test('redeem_food_qr burns nonce once and enforces AMBER 18+ wristband check', () => {
    const fn = findStatements(/^create or replace function public\.redeem_food_qr\(/i)[0];
    assert.ok(fn, 'redeem_food_qr missing');
    assert.match(fn, /for update/i);
    assert.match(fn, /NONCE_ALREADY_REDEEMED/);
    assert.match(fn, /VERIFICĂ BRĂȚARA 18\+/);
    assert.match(fn, /QR_SCANNED_COMPLETED/);
  });
});

describe('food_safety_reports & stall_outbreak_alerts: +1h/+6h funnel & 3-signal engine', () => {
  test('food_safety_reports allows 1 report per completed order, 5 structured pills only, Art. 9 default false', () => {
    assert.match(columnDef('food_safety_reports', 'order_id'), /\bunique\b/i);
    assert.match(columnDef('food_safety_reports', 'medical_consent'), /^boolean not null default false/i);
    const alter = alterText('food_safety_reports');
    assert.match(alter, /'stomach_pain', 'nausea', 'cold_food', 'long_wait', 'wrong_order'/);
    assert.match(alter, /photo_size_bytes <= 307200/i);

    const triggerFn = findStatements(/^create or replace function public\.enforce_completed_order_for_safety_report\(/i)[0];
    assert.ok(triggerFn, 'enforce_completed_order_for_safety_report missing');
    assert.match(triggerFn, /QR_SCANNED_COMPLETED/);
    assert.match(triggerFn, /NOT_ORDER_OWNER/);
  });

  test('stall_outbreak_alerts models 3 signals, Ops halt confirmation, and <=4.0C fridge clearance', () => {
    for (const col of [
      'distinct_reporters',
      'completed_orders',
      'signal_a_binomial',
      'signal_b_cusum',
      'signal_c_fisher',
      'signals_firing',
      'stall_halted',
      'fridge_cleared',
      'clearance_probe_temp_c',
    ]) {
      assert.ok(columnDef('stall_outbreak_alerts', col), `Missing stall_outbreak_alerts.${col}`);
    }
    const alter = alterText('stall_outbreak_alerts');
    assert.match(alter, /not stall_halted or halted_by is not null/i);
    assert.match(alter, /clearance_probe_temp_c <= 4\.0/i);

    const haltFn = findStatements(/^create or replace function public\.confirm_stall_halt\(/i)[0];
    const clearFn = findStatements(/^create or replace function public\.clear_stall_fridge_probe\(/i)[0];
    assert.ok(haltFn && clearFn);
    assert.match(haltFn, /wbt_ops.*admin/);
    assert.match(clearFn, /p_probe_temp_c > 4\.0/);
  });

  test('enables RLS on all 8 Tier 5 tables and wires updated_at triggers', () => {
    for (const tbl of TIER5_TABLES) {
      assert.equal(
        findStatements(new RegExp(`^alter table public\\.${tbl} enable row level security$`, 'i')).length,
        1,
        `Missing RLS on ${tbl}`,
      );
      assert.ok(
        findStatements(new RegExp(`^create policy \\w+ on public\\.${tbl}\\b`, 'i')).length >= 1,
        `Missing policy on ${tbl}`,
      );
    }
    for (const tbl of ['food_vendors', 'food_menu_items', 'wristband_wallets', 'food_orders', 'stall_outbreak_alerts']) {
      assert.equal(
        findStatements(new RegExp(`^create trigger ${tbl}_set_updated_at\\b`, 'i')).length,
        1,
        `Missing updated_at trigger on ${tbl}`,
      );
    }
    assert.equal(findStatements(/^revoke all on public\.stall_outbreak_alerts from anon$/i).length, 1);
    assert.equal(findStatements(/^revoke all on public\.food_safety_reports from anon$/i).length, 1);
  });
});
