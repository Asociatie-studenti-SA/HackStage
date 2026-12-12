-- StageBuddy Tier 5 · Mâncare (Page 1, Dual 11%/21% VAT, 18+ Lock, Wristband Bani Ledger, 118B White Island QR & +1h/+6h Safety).
-- Implements docs/SPEC.md Section 10:
--   1. food_vendors          (Page 1 stalls, wait_minutes for >=35m Load Shedding, halt/clearance state)
--   2. food_menu_items       (vat_rate CHECK (vat_rate IN (11, 21)), is_alcohol, is_energy_drink)
--   3. wristband_wallets     (Cloud Pre-Order Pocket, integer bani, 0.00 RON fee)
--   4. wallet_ledger_entries (double-entry integer bani ledger with tx_group_id & balance_after_bani)
--   5. food_orders           (1 order = 1 vendor, lane_id, status, items_hash, nonce, qr_payload, 180s card hold, Legea 317/2024 default OFF)
--   6. food_order_items      (composite FK (order_id, vendor_id) + (menu_item_id, vendor_id) enforcing 1 order = 1 vendor in SQL)
--   7. food_safety_reports   (strictly 1 report per QR_SCANNED_COMPLETED order, zero free-text, GDPR Art. 9 default false)
--   8. stall_outbreak_alerts (3-signal Binomial/CUSUM/Fisher state, 1-tap Ops halt confirmation, <=4.0C fridge probe clearance)

-- ---------------------------------------------------------------------------
-- 1. food_vendors
-- ---------------------------------------------------------------------------

create table public.food_vendors (
  id uuid primary key default gen_random_uuid(),
  organizer_tenant_id uuid not null default gen_random_uuid(),
  slug text unique not null,
  name text not null,
  cuisine text not null check (cuisine in ('chinezesc', 'traditional', 'vegan', 'general')),
  accent_token text not null default 'brand.plum',
  logo_url text null,
  rating numeric(3, 2) not null default 4.50,
  prep_min int not null default 15,
  prep_max int not null default 25,
  zone_label text not null default 'Zona A',
  wait_minutes int not null default 15,
  walk_node_id text null,
  latitude double precision null,
  longitude double precision null,
  has_offers boolean not null default false,
  is_active boolean not null default true,
  is_halted boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.food_vendors
  add constraint food_vendors_rating_range_chk check (rating >= 0 and rating <= 5);

alter table public.food_vendors
  add constraint food_vendors_prep_range_chk check (prep_min >= 0 and prep_max >= prep_min);

alter table public.food_vendors
  add constraint food_vendors_wait_nonneg_chk check (wait_minutes >= 0);

create index food_vendors_cuisine_active_idx
  on public.food_vendors (cuisine, is_active, wait_minutes asc)
  where is_active;

create trigger food_vendors_set_updated_at
  before update on public.food_vendors
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- 2. food_menu_items (Legea 141/2025 dual 11%/21% VAT + Legea 61/1991 & 42/2024 18+ flags)
-- ---------------------------------------------------------------------------

create table public.food_menu_items (
  id uuid primary key default gen_random_uuid(),
  vendor_id uuid not null references public.food_vendors (id) on delete cascade,
  name_i18n jsonb not null,
  price_bani bigint not null,
  list_price_bani bigint null,
  discount_pct smallint not null default 0,
  vat_rate smallint not null check (vat_rate in (11, 21)),
  is_alcohol boolean not null default false,
  is_energy_drink boolean not null default false,
  is_sugary_soda boolean not null default false,
  is_available boolean not null default true,
  cutout_image_url text null,
  prep_points smallint not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.food_menu_items
  add constraint food_menu_items_id_vendor_key unique (id, vendor_id);

alter table public.food_menu_items
  add constraint food_menu_items_price_nonneg_chk check (
    price_bani > 0
    and (list_price_bani is null or list_price_bani >= price_bani)
    and discount_pct >= 0
    and discount_pct <= 90
    and prep_points >= 1
  );

-- Legea 141/2025: alcohol, energy drinks, and CN 2202 sugary sodas carry 21% VAT.
alter table public.food_menu_items
  add constraint food_menu_items_restricted_vat_21_chk check (
    (not is_alcohol and not is_energy_drink and not is_sugary_soda)
    or vat_rate = 21
  );

create index food_menu_items_vendor_avail_idx
  on public.food_menu_items (vendor_id, is_available);

create trigger food_menu_items_set_updated_at
  before update on public.food_menu_items
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- 3. wristband_wallets (Cloud Pre-Order Pocket, integer bani, 0.00 RON fee)
-- ---------------------------------------------------------------------------

create table public.wristband_wallets (
  id uuid primary key default gen_random_uuid(),
  wristband_qr_uid text unique not null,
  user_id uuid not null references auth.users (id) on delete cascade,
  ticket_id uuid null references public.tickets (id) on delete set null,
  balance_bani bigint not null default 0,
  is_adult_18_plus boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.wristband_wallets
  add constraint wristband_wallets_user_key unique (user_id);

alter table public.wristband_wallets
  add constraint wristband_wallets_balance_nonneg_chk check (balance_bani >= 0);

create index wristband_wallets_user_idx
  on public.wristband_wallets (user_id);

create trigger wristband_wallets_set_updated_at
  before update on public.wristband_wallets
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- 4. wallet_ledger_entries (double-entry integer bani ledger)
-- ---------------------------------------------------------------------------

create table public.wallet_ledger_entries (
  id uuid primary key default gen_random_uuid(),
  tx_group_id uuid not null default gen_random_uuid(),
  wallet_id uuid null references public.wristband_wallets (id) on delete cascade,
  wristband_qr_uid text not null references public.wristband_wallets (wristband_qr_uid) on delete cascade,
  order_id uuid null,
  direction text not null check (direction in ('debit', 'credit')),
  account_side text not null default 'USER_POCKET' check (account_side in ('USER_POCKET', 'MERCHANT_CLEARING', 'TOPUP_SOURCE', 'PLATFORM_FEE')),
  amount_bani bigint not null,
  fee_bani bigint not null default 0,
  balance_after_bani bigint not null,
  memo text not null default '',
  created_at_ms bigint not null default 0,
  created_at timestamptz not null default now()
);

alter table public.wallet_ledger_entries
  add constraint wallet_ledger_entries_positive_amount_chk check (amount_bani > 0 and fee_bani = 0 and balance_after_bani >= 0);

create index wallet_ledger_entries_uid_created_idx
  on public.wallet_ledger_entries (wristband_qr_uid, created_at desc);

create index wallet_ledger_entries_tx_group_idx
  on public.wallet_ledger_entries (tx_group_id);

-- ---------------------------------------------------------------------------
-- 5. food_orders (1 order = 1 vendor, dual VAT, 180s hold, 118B QR payload & nonce)
-- ---------------------------------------------------------------------------

create table public.food_orders (
  id uuid primary key default gen_random_uuid(),
  organizer_tenant_id uuid not null default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  vendor_id uuid not null references public.food_vendors (id) on delete restrict,
  status text not null default 'PENDING_PAYMENT' check (status in ('PENDING_PAYMENT', 'AUTHORIZED', 'PAID', 'KITCHEN_ACCEPTED', 'QR_ISSUED', 'QR_SCANNED_COMPLETED', 'VOIDED', 'CANCELED')),
  payment_rail text not null check (payment_rail in ('card', 'wristband')),
  lane_id text not null default '1',
  subtotal_bani bigint not null default 0,
  vat_11_bani bigint not null default 0,
  vat_21_bani bigint not null default 0,
  total_bani bigint not null default 0,
  fee_bani bigint not null default 0,
  print_fiscal_receipt boolean not null default false,
  items_hash text not null,
  nonce text unique not null,
  qr_payload text null,
  qr_kid smallint not null default 1,
  age_check_required boolean not null default false,
  card_hold_expires_ms bigint null,
  card_hold_expires_at timestamptz null,
  redeemed_at timestamptz null,
  redeemed_lane_id text null,
  created_at_ms bigint not null default 0,
  updated_at_ms bigint not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.food_orders
  add constraint food_orders_id_vendor_key unique (id, vendor_id);

alter table public.food_orders
  add constraint food_orders_amounts_chk check (
    subtotal_bani >= 0
    and vat_11_bani >= 0
    and vat_21_bani >= 0
    and total_bani >= 0
    and total_bani = subtotal_bani
    and vat_11_bani + vat_21_bani <= total_bani
    and fee_bani = 0
  );

alter table public.food_orders
  add constraint food_orders_items_hash_hex_chk check (items_hash ~ '^[0-9a-f]{64}$');

alter table public.food_orders
  add constraint food_orders_lane_id_nonempty_chk check (length(trim(lane_id)) > 0);

create index food_orders_user_created_idx
  on public.food_orders (user_id, created_at desc);

create index food_orders_vendor_status_idx
  on public.food_orders (vendor_id, status, created_at desc);

create index food_orders_qr_payload_idx
  on public.food_orders (qr_payload)
  where qr_payload is not null;

create trigger food_orders_set_updated_at
  before update on public.food_orders
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- 6. food_order_items (enforces 1 order = 1 vendor at SQL foreign-key level)
-- ---------------------------------------------------------------------------

create table public.food_order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null,
  vendor_id uuid not null,
  menu_item_id uuid not null,
  quantity int not null,
  unit_price_bani bigint not null,
  vat_rate smallint not null check (vat_rate in (11, 21)),
  is_alcohol boolean not null default false,
  is_energy_drink boolean not null default false,
  created_at timestamptz not null default now()
);

alter table public.food_order_items
  add constraint food_order_items_order_vendor_fk
  foreign key (order_id, vendor_id) references public.food_orders (id, vendor_id) on delete cascade;

alter table public.food_order_items
  add constraint food_order_items_item_vendor_fk
  foreign key (menu_item_id, vendor_id) references public.food_menu_items (id, vendor_id) on delete restrict;

alter table public.food_order_items
  add constraint food_order_items_qty_price_chk check (
    quantity >= 1
    and quantity <= 50
    and unit_price_bani > 0
  );

alter table public.food_order_items
  add constraint food_order_items_restricted_vat_21_chk check (
    (not is_alcohol and not is_energy_drink)
    or vat_rate = 21
  );

create index food_order_items_order_idx
  on public.food_order_items (order_id);

-- ---------------------------------------------------------------------------
-- 7. food_safety_reports (+1h/+6h structured surveillance, 1 per completed order, GDPR Art. 9 default false)
-- ---------------------------------------------------------------------------

create table public.food_safety_reports (
  id uuid primary key default gen_random_uuid(),
  order_id uuid unique not null references public.food_orders (id) on delete cascade,
  vendor_id uuid not null references public.food_vendors (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  issue_tags text[] not null,
  medical_consent boolean not null default false,
  has_photo boolean not null default false,
  photo_storage_path text null,
  photo_size_bytes int null,
  photo_exif_stripped boolean not null default true,
  onset_window text not null default 'PLUS_1H' check (onset_window in ('PLUS_1H', 'PLUS_6H', 'MANUAL_48H')),
  created_at_ms bigint not null default 0,
  created_at timestamptz not null default now()
);

alter table public.food_safety_reports
  add constraint food_safety_reports_structured_tags_chk check (
    cardinality(issue_tags) >= 1
    and issue_tags <@ array['stomach_pain', 'nausea', 'cold_food', 'long_wait', 'wrong_order']::text[]
  );

alter table public.food_safety_reports
  add constraint food_safety_reports_photo_cap_chk check (
    photo_size_bytes is null or (photo_size_bytes > 0 and photo_size_bytes <= 307200)
  );

create index food_safety_reports_vendor_user_idx
  on public.food_safety_reports (vendor_id, user_id, created_at desc);

-- Enforce that safety reports can ONLY be attached to QR_SCANNED_COMPLETED orders owned by the reporter.
create or replace function public.enforce_completed_order_for_safety_report()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.food_orders;
begin
  select * into v_order
  from public.food_orders
  where id = new.order_id;

  if not found then
    raise exception 'order % not found', new.order_id
      using errcode = 'P0002';
  end if;

  if v_order.user_id <> new.user_id then
    raise exception 'NOT_ORDER_OWNER: reporter must own order %', new.order_id
      using errcode = '42501';
  end if;

  if v_order.vendor_id <> new.vendor_id then
    raise exception 'VENDOR_MISMATCH: vendor does not match order %', new.order_id
      using errcode = 'P0001';
  end if;

  if v_order.status <> 'QR_SCANNED_COMPLETED' then
    raise exception 'ORDER_NOT_COMPLETED: safety reports require QR_SCANNED_COMPLETED'
      using errcode = 'P0001';
  end if;

  return new;
end;
$$;

create trigger food_safety_reports_require_completed_order
  before insert on public.food_safety_reports
  for each row execute function public.enforce_completed_order_for_safety_report();

-- ---------------------------------------------------------------------------
-- 8. stall_outbreak_alerts (3-signal Binomial/CUSUM/Fisher state, 1-tap Ops halt, <=4.0C clearance)
-- ---------------------------------------------------------------------------

create table public.stall_outbreak_alerts (
  id uuid primary key default gen_random_uuid(),
  vendor_id uuid unique not null references public.food_vendors (id) on delete cascade,
  distinct_reporters int not null default 0,
  completed_orders int not null default 0,
  signal_a_binomial boolean not null default false,
  signal_b_cusum boolean not null default false,
  signal_c_fisher boolean not null default false,
  signals_firing smallint not null default 0,
  severity text not null default 'NONE' check (severity in ('NONE', 'AMBER', 'RED')),
  alert_state text not null default 'NO_ALERT' check (alert_state in ('NO_ALERT', 'PENDING_OPS_CONFIRMATION', 'HALTED_PENDING_PROBE', 'CLEARED')),
  ops_confirmation_required boolean not null default true,
  stall_halted boolean not null default false,
  halted_by uuid null references auth.users (id) on delete set null,
  halted_at timestamptz null,
  fridge_cleared boolean not null default false,
  clearance_probe_temp_c numeric(4, 1) null,
  clearance_photo_url text null,
  cleared_by uuid null references auth.users (id) on delete set null,
  cleared_at timestamptz null,
  triage_brief_pii_stripped text null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.stall_outbreak_alerts
  add constraint stall_outbreak_alerts_counts_chk check (
    distinct_reporters >= 0
    and completed_orders >= 0
    and signals_firing >= 0
    and signals_firing <= 3
  );

alter table public.stall_outbreak_alerts
  add constraint stall_outbreak_alerts_ops_confirm_halt_chk check (
    not stall_halted or halted_by is not null
  );

alter table public.stall_outbreak_alerts
  add constraint stall_outbreak_alerts_fridge_probe_4c_chk check (
    not fridge_cleared
    or (clearance_probe_temp_c is not null and clearance_probe_temp_c <= 4.0)
  );

create trigger stall_outbreak_alerts_set_updated_at
  before update on public.stall_outbreak_alerts
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Server-side Atomic RPCs: 18+ Lock, Double-Entry Wristband Debit, QR Redeem, Ops Halt/Clear
-- ---------------------------------------------------------------------------

-- Atomic wristband double-entry debit in integer bani (0.00 RON fee).
create or replace function public.debit_wristband_for_order(
  p_user_id uuid,
  p_order_id uuid,
  p_amount_bani bigint,
  p_memo text default 'food order'
)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_wallet public.wristband_wallets;
  v_balance_after bigint;
  v_tx_group uuid := gen_random_uuid();
  v_now_ms bigint := (extract(epoch from now()) * 1000)::bigint;
begin
  if p_amount_bani <= 0 then
    raise exception 'INVALID_AMOUNT: order total must be positive'
      using errcode = '22023';
  end if;

  select * into v_wallet
  from public.wristband_wallets
  where user_id = p_user_id
  for update;

  if not found then
    raise exception 'WALLET_NOT_FOUND: no wristband wallet for user %', p_user_id
      using errcode = 'P0002';
  end if;

  if v_wallet.balance_bani < p_amount_bani then
    raise exception 'INSUFFICIENT_WRISTBAND_BALANCE'
      using errcode = 'P0001';
  end if;

  v_balance_after := v_wallet.balance_bani - p_amount_bani;

  update public.wristband_wallets
  set balance_bani = v_balance_after
  where id = v_wallet.id;

  -- Double-entry pair sharing tx_group_id: USER_POCKET debit + MERCHANT_CLEARING credit (fee_bani = 0).
  insert into public.wallet_ledger_entries (
    tx_group_id, wallet_id, wristband_qr_uid, order_id, direction, account_side,
    amount_bani, fee_bani, balance_after_bani, memo, created_at_ms
  ) values
  (
    v_tx_group, v_wallet.id, v_wallet.wristband_qr_uid, p_order_id, 'debit', 'USER_POCKET',
    p_amount_bani, 0, v_balance_after, coalesce(p_memo, 'food order'), v_now_ms
  ),
  (
    v_tx_group, v_wallet.id, v_wallet.wristband_qr_uid, p_order_id, 'credit', 'MERCHANT_CLEARING',
    p_amount_bani, 0, v_balance_after, coalesce(p_memo, 'food order'), v_now_ms
  );

  return v_balance_after;
end;
$$;

revoke all on function public.debit_wristband_for_order(uuid, uuid, bigint, text) from public;
grant execute on function public.debit_wristband_for_order(uuid, uuid, bigint, text) to service_role;

-- Atomic server-side order creation enforcing 1 order = 1 vendor, Legea 61/1991 & 42/2024 18+ lock
-- on BOTH alcohol AND energy drinks, dual 11%/21% VAT, and 180s card hold vs wristband double-entry.
create or replace function public.place_food_order(
  p_vendor_id uuid,
  p_items jsonb,
  p_payment_rail text,
  p_print_fiscal_receipt boolean default false,
  p_lane_id text default '1',
  p_items_hash text default '',
  p_nonce text default '',
  p_qr_payload text default null
)
returns public.food_orders
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := (select auth.uid());
  v_vendor public.food_vendors;
  v_elem jsonb;
  v_item public.food_menu_items;
  v_qty int;
  v_subtotal bigint := 0;
  v_vat_11 bigint := 0;
  v_vat_21 bigint := 0;
  v_line_gross bigint;
  v_line_vat bigint;
  v_age_required boolean := false;
  v_is_adult boolean := false;
  v_order public.food_orders;
  v_status text;
  v_hold_at timestamptz := null;
  v_hold_ms bigint := null;
  v_now_ms bigint := (extract(epoch from now()) * 1000)::bigint;
begin
  if v_user_id is null then
    raise exception 'UNAUTHORIZED: authentication required'
      using errcode = '28000';
  end if;

  if p_payment_rail not in ('card', 'wristband') then
    raise exception 'INVALID_PAYMENT_RAIL'
      using errcode = '22023';
  end if;

  select * into v_vendor
  from public.food_vendors
  where id = p_vendor_id and is_active;

  if not found then
    raise exception 'VENDOR_NOT_FOUND'
      using errcode = 'P0002';
  end if;

  if v_vendor.is_halted then
    raise exception 'VENDOR_HALTED_FOOD_SAFETY'
      using errcode = 'P0001';
  end if;

  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'EMPTY_ORDER'
      using errcode = '22023';
  end if;

  v_is_adult := public.viewer_is_adult_18_plus();

  for v_elem in select * from jsonb_array_elements(p_items)
  loop
    v_qty := coalesce((v_elem ->> 'quantity')::int, 0);
    if v_qty < 1 or v_qty > 50 then
      raise exception 'INVALID_QUANTITY'
        using errcode = '22023';
    end if;

    select * into v_item
    from public.food_menu_items
    where id = (v_elem ->> 'menu_item_id')::uuid;

    if not found then
      raise exception 'MENU_ITEM_NOT_FOUND'
        using errcode = 'P0002';
    end if;

    if v_item.vendor_id <> p_vendor_id then
      raise exception 'MULTI_VENDOR_ORDER: 1 order = 1 vendor'
        using errcode = 'P0001';
    end if;

    if not v_item.is_available then
      raise exception 'ITEM_UNAVAILABLE'
        using errcode = 'P0001';
    end if;

    -- Legea 61/1991 & Legea 42/2024: block BOTH alcohol AND energy drinks for <18 & unverified Guests.
    if (v_item.is_alcohol or v_item.is_energy_drink) then
      if not v_is_adult then
        raise exception 'AGE_18_REQUIRED'
          using errcode = '42501';
      end if;
      v_age_required := true;
    end if;

    v_line_gross := v_item.price_bani * v_qty;
    v_subtotal := v_subtotal + v_line_gross;
    v_line_vat := round((v_line_gross::numeric * v_item.vat_rate) / (100 + v_item.vat_rate))::bigint;
    if v_item.vat_rate = 11 then
      v_vat_11 := v_vat_11 + v_line_vat;
    else
      v_vat_21 := v_vat_21 + v_line_vat;
    end if;
  end loop;

  if p_payment_rail = 'card' then
    v_status := 'AUTHORIZED';
    v_hold_at := now() + interval '180 seconds';
    v_hold_ms := v_now_ms + 180000;
  else
    v_status := 'QR_ISSUED';
  end if;

  insert into public.food_orders (
    user_id, vendor_id, status, payment_rail, lane_id,
    subtotal_bani, vat_11_bani, vat_21_bani, total_bani, fee_bani,
    print_fiscal_receipt, items_hash, nonce, qr_payload, age_check_required,
    card_hold_expires_ms, card_hold_expires_at, created_at_ms, updated_at_ms
  ) values (
    v_user_id, p_vendor_id, v_status, p_payment_rail, p_lane_id,
    v_subtotal, v_vat_11, v_vat_21, v_subtotal, 0,
    coalesce(p_print_fiscal_receipt, false), p_items_hash, p_nonce, p_qr_payload, v_age_required,
    v_hold_ms, v_hold_at, v_now_ms, v_now_ms
  )
  returning * into v_order;

  for v_elem in select * from jsonb_array_elements(p_items)
  loop
    select * into v_item
    from public.food_menu_items
    where id = (v_elem ->> 'menu_item_id')::uuid;

    insert into public.food_order_items (
      order_id, vendor_id, menu_item_id, quantity, unit_price_bani,
      vat_rate, is_alcohol, is_energy_drink
    ) values (
      v_order.id, p_vendor_id, v_item.id, (v_elem ->> 'quantity')::int, v_item.price_bani,
      v_item.vat_rate, v_item.is_alcohol, v_item.is_energy_drink
    );
  end loop;

  if p_payment_rail = 'wristband' then
    perform public.debit_wristband_for_order(v_user_id, v_order.id, v_subtotal, 'food order');
  end if;

  return v_order;
end;
$$;

revoke all on function public.place_food_order(uuid, jsonb, text, boolean, text, text, text, text) from public;
grant execute on function public.place_food_order(uuid, jsonb, text, boolean, text, text, text, text) to authenticated;

-- Atomic QR redemption with single-use nonce burn, lane_id double-scan lock, and 18+ amber gate.
create or replace function public.redeem_food_qr(
  p_order_id uuid,
  p_lane_id text,
  p_wristband_verified_18_plus boolean default false
)
returns public.food_orders
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.food_orders;
begin
  select * into v_order
  from public.food_orders
  where id = p_order_id
  for update;

  if not found then
    raise exception 'ORDER_NOT_FOUND'
      using errcode = 'P0002';
  end if;

  if v_order.status = 'QR_SCANNED_COMPLETED' then
    raise exception 'NONCE_ALREADY_REDEEMED'
      using errcode = 'P0001';
  end if;

  if v_order.age_check_required and not coalesce(p_wristband_verified_18_plus, false) then
    raise exception 'AGE_18_WRISTBAND_CHECK_REQUIRED: VERIFICĂ BRĂȚARA 18+'
      using errcode = 'P0001';
  end if;

  update public.food_orders
  set status = 'QR_SCANNED_COMPLETED',
      redeemed_at = now(),
      redeemed_lane_id = p_lane_id,
      updated_at_ms = (extract(epoch from now()) * 1000)::bigint
  where id = p_order_id
  returning * into v_order;

  return v_order;
end;
$$;

revoke all on function public.redeem_food_qr(uuid, text, boolean) from public;
grant execute on function public.redeem_food_qr(uuid, text, boolean) to service_role;

-- 1-tap Ops confirmation before halting a stall (sabotage guard).
create or replace function public.confirm_stall_halt(p_vendor_id uuid)
returns public.stall_outbreak_alerts
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_alert public.stall_outbreak_alerts;
begin
  if public.jwt_app_role() not in ('wbt_ops', 'admin') or v_uid is null then
    raise exception 'FORBIDDEN: wbt_ops or admin role required'
      using errcode = '42501';
  end if;

  update public.food_vendors
  set is_halted = true
  where id = p_vendor_id;

  update public.stall_outbreak_alerts
  set stall_halted = true,
      alert_state = 'HALTED_PENDING_PROBE',
      halted_by = v_uid,
      halted_at = now(),
      fridge_cleared = false
  where vendor_id = p_vendor_id
  returning * into v_alert;

  if not found then
    raise exception 'ALERT_NOT_FOUND'
      using errcode = 'P0002';
  end if;

  return v_alert;
end;
$$;

revoke all on function public.confirm_stall_halt(uuid) from public;
grant execute on function public.confirm_stall_halt(uuid) to authenticated;

-- Timestamped <= 4.0C fridge-probe clearance to reopen a halted stall.
create or replace function public.clear_stall_fridge_probe(
  p_vendor_id uuid,
  p_probe_temp_c numeric,
  p_probe_photo_url text
)
returns public.stall_outbreak_alerts
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_alert public.stall_outbreak_alerts;
begin
  if public.jwt_app_role() not in ('wbt_ops', 'admin') or v_uid is null then
    raise exception 'FORBIDDEN: wbt_ops or admin role required'
      using errcode = '42501';
  end if;

  if p_probe_temp_c is null or p_probe_temp_c > 4.0 then
    raise exception 'PROBE_TEMP_TOO_HIGH: fridge probe must be <= 4.0 C'
      using errcode = '22023';
  end if;

  if p_probe_photo_url is null or length(trim(p_probe_photo_url)) = 0 then
    raise exception 'PROBE_PHOTO_REQUIRED'
      using errcode = '22023';
  end if;

  update public.stall_outbreak_alerts
  set stall_halted = false,
      fridge_cleared = true,
      alert_state = 'CLEARED',
      clearance_probe_temp_c = p_probe_temp_c,
      clearance_photo_url = p_probe_photo_url,
      cleared_by = v_uid,
      cleared_at = now()
  where vendor_id = p_vendor_id
  returning * into v_alert;

  if not found then
    raise exception 'ALERT_NOT_FOUND'
      using errcode = 'P0002';
  end if;

  update public.food_vendors
  set is_halted = false
  where id = p_vendor_id;

  return v_alert;
end;
$$;

revoke all on function public.clear_stall_fridge_probe(uuid, numeric, text) from public;
grant execute on function public.clear_stall_fridge_probe(uuid, numeric, text) to authenticated;

-- ---------------------------------------------------------------------------
-- Row Level Security (RLS) & Table Grants
-- ---------------------------------------------------------------------------

alter table public.food_vendors enable row level security;
alter table public.food_menu_items enable row level security;
alter table public.wristband_wallets enable row level security;
alter table public.wallet_ledger_entries enable row level security;
alter table public.food_orders enable row level security;
alter table public.food_order_items enable row level security;
alter table public.food_safety_reports enable row level security;
alter table public.stall_outbreak_alerts enable row level security;

-- food_vendors & food_menu_items: public catalog for Page 1 discovery (18+ items render dimmed; orders block minors/guests).
create policy food_vendors_select_active on public.food_vendors
  for select to anon, authenticated
  using (is_active or public.jwt_app_role() in ('wbt_ops', 'admin'));

revoke insert, update, delete on public.food_vendors from anon, authenticated;

create policy food_menu_items_select_all on public.food_menu_items
  for select to anon, authenticated
  using (true);

revoke insert, update, delete on public.food_menu_items from anon, authenticated;

-- wristband_wallets & wallet_ledger_entries: strictly owner or wbt_ops/admin; writes service-role/RPC only.
create policy wristband_wallets_select_own_or_staff on public.wristband_wallets
  for select to authenticated
  using (
    user_id = (select auth.uid())
    or public.jwt_app_role() in ('wbt_ops', 'admin')
  );

revoke all on public.wristband_wallets from anon;
revoke insert, update, delete on public.wristband_wallets from authenticated;

create policy wallet_ledger_entries_select_own_or_staff on public.wallet_ledger_entries
  for select to authenticated
  using (
    exists (
      select 1
      from public.wristband_wallets w
      where w.wristband_qr_uid = wallet_ledger_entries.wristband_qr_uid
        and w.user_id = (select auth.uid())
    )
    or public.jwt_app_role() in ('wbt_ops', 'admin')
  );

revoke all on public.wallet_ledger_entries from anon;
revoke insert, update, delete on public.wallet_ledger_entries from authenticated;

-- food_orders & food_order_items: owner or wbt_ops/admin; writes via service-role or place_food_order RPC.
create policy food_orders_select_own_or_staff on public.food_orders
  for select to authenticated
  using (
    user_id = (select auth.uid())
    or public.jwt_app_role() in ('wbt_ops', 'admin')
  );

revoke all on public.food_orders from anon;
revoke insert, update, delete on public.food_orders from authenticated;

create policy food_order_items_select_own_or_staff on public.food_order_items
  for select to authenticated
  using (
    exists (
      select 1
      from public.food_orders o
      where o.id = food_order_items.order_id
        and o.user_id = (select auth.uid())
    )
    or public.jwt_app_role() in ('wbt_ops', 'admin')
  );

revoke all on public.food_order_items from anon;
revoke insert, update, delete on public.food_order_items from authenticated;

-- food_safety_reports: GDPR Art. 9 private to reporter + Ops/Medics; 1 report per completed order.
create policy food_safety_reports_select_own_or_staff on public.food_safety_reports
  for select to authenticated
  using (
    user_id = (select auth.uid())
    or public.jwt_app_role() in ('wbt_ops', 'admin')
  );

create policy food_safety_reports_insert_own on public.food_safety_reports
  for insert to authenticated
  with check (user_id = (select auth.uid()));

revoke all on public.food_safety_reports from anon;
revoke update, delete on public.food_safety_reports from authenticated;

-- stall_outbreak_alerts: restricted to Ops/Medics/Admin; writes service-role or Ops RPCs only.
create policy stall_outbreak_alerts_select_staff on public.stall_outbreak_alerts
  for select to authenticated
  using (public.jwt_app_role() in ('wbt_ops', 'admin'));

revoke all on function public.enforce_completed_order_for_safety_report() from public;
revoke all on public.stall_outbreak_alerts from anon;
revoke insert, update, delete on public.stall_outbreak_alerts from authenticated;
