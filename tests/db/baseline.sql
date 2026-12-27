-- قاعدة اختبار محلية: هيكل الجداول والدوال المرتبطة بالمخزون كما هي بالقاعدة الحية 2026-12-27 (هيكل فقط، بدون أي بيانات).
-- بتستعملها tests/stock-integrity.test.mjs بس. لا تشغّلها على Supabase.
set check_function_bodies = off;
do $$ begin create role anon; exception when duplicate_object then null; end $$;
do $$ begin create role authenticated; exception when duplicate_object then null; end $$;
do $$ begin create role service_role; exception when duplicate_object then null; end $$;
create schema if not exists auth;
create schema if not exists extensions;
create or replace function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;
grant usage on schema public to anon, authenticated, service_role;
create sequence if not exists public.pin_attempts_id_seq;
create sequence if not exists public.sale_doc_seq;
create sequence if not exists public.purchase_doc_seq;
create sequence if not exists public.audit_log_id_seq;
create sequence if not exists public.supplier_no_seq;
create sequence if not exists public.sale_edit_log_id_seq;
create sequence if not exists public.sale_additions_id_seq;
create sequence if not exists public.sale_merges_id_seq;
create sequence if not exists public.approval_attempts_id_seq;
create sequence if not exists public.approvals_id_seq;
create sequence if not exists public.hr_audit_id_seq;
create sequence if not exists public.ai_usage_id_seq;
create table public.profiles (
  id uuid not null,
  full_name text default ''::text not null,
  role text default 'staff'::text not null,
  created_at timestamp with time zone default now() not null,
  phone text,
  hourly_wage numeric(10,2),
  is_active boolean default true not null,
  device_user_id text,
  job_title text,
  photo_path text,
  max_daily_hours numeric,
  default_shift_id uuid,
  custom_start_time time without time zone
);
create table public.sales_entries (
  id uuid default gen_random_uuid() not null,
  entry_date date default CURRENT_DATE not null,
  cash_amount numeric(12,2) default 0 not null,
  card_amount numeric(12,2) default 0 not null,
  delivery_amount numeric(12,2) default 0 not null,
  notes text,
  created_by uuid,
  created_at timestamp with time zone default now() not null,
  order_type text,
  kitchen_status text default 'قيد التحضير'::text not null,
  cash_received numeric,
  change_due numeric,
  table_number text,
  customer_phone text,
  status text default 'completed'::text not null,
  void_reason text,
  voided_at timestamp with time zone,
  voided_by uuid,
  customer_name text,
  order_no integer,
  discount_amount numeric(12,2) default 0 not null,
  kitchen_ready_at timestamp with time zone,
  client_ref uuid,
  doc_no bigint,
  tab_open boolean default false not null,
  settled_at timestamp with time zone
);
create table public.sale_items (
  id uuid default gen_random_uuid() not null,
  sale_id uuid not null,
  product_id uuid,
  product_name text not null,
  qty numeric(12,3) default 1 not null,
  unit_price numeric(12,2) default 0 not null,
  created_at timestamp with time zone default now() not null,
  note text,
  addons_summary text,
  status text default 'completed'::text not null,
  void_reason text,
  voided_at timestamp with time zone,
  addons_total numeric default 0 not null,
  voided_by uuid,
  addon_ids uuid[],
  kitchen_done_at timestamp with time zone
);
create table public.products (
  id uuid default gen_random_uuid() not null,
  name text not null,
  price numeric(12,2) default 0 not null,
  image_url text,
  category text default 'عام'::text not null,
  sort_order integer default 0 not null,
  is_active boolean default true not null,
  created_at timestamp with time zone default now() not null,
  external_id text,
  description text,
  meal_price numeric(12,2),
  meal_addon_id uuid,
  double_meal_price numeric(12,2),
  double_addon_id uuid,
  hall_price numeric,
  large_addon_id uuid,
  name_en text,
  description_en text,
  menu_cat text,
  subcat_ar text,
  subcat_en text,
  popular boolean default false not null,
  cost_manual numeric(12,4),
  cost_source text,
  flavors text,
  no_kitchen_print boolean default false not null,
  medium_addon_id uuid,
  no_print_takeaway boolean default false not null,
  cup_supply_id uuid
);
create table public.addons (
  id uuid default gen_random_uuid() not null,
  name text not null,
  price numeric(12,2) default 0 not null,
  is_active boolean default true not null,
  created_at timestamp with time zone default now() not null,
  is_meal boolean default false not null,
  is_size boolean default false not null,
  external_id text
);
create table public.product_ingredients (
  id uuid default gen_random_uuid() not null,
  product_id uuid not null,
  ingredient_id uuid not null,
  quantity numeric(14,3) default 0 not null
);
create table public.addon_ingredients (
  id uuid default gen_random_uuid() not null,
  addon_id uuid not null,
  ingredient_id uuid not null,
  quantity numeric(14,3) default 0 not null
);
create table public.ingredients (
  id uuid default gen_random_uuid() not null,
  name text not null,
  unit text default 'قطعة'::text not null,
  current_stock numeric(14,3) default 0 not null,
  low_stock_threshold numeric(14,3) default 0 not null,
  created_at timestamp with time zone default now() not null,
  unit_price numeric(14,5),
  purchase_unit text,
  purchase_unit_factor numeric(12,3),
  menu_enabled boolean default false not null,
  menu_price numeric(10,2),
  menu_cat text,
  menu_name_en text,
  menu_item_id text generated always as (('stk-'::text || substr(replace((id)::text, '-'::text, ''::text), 1, 12))) stored,
  menu_hidden boolean default false not null,
  menu_group text,
  menu_variant text,
  menu_price_auto boolean default false not null,
  category text,
  menu_hall_price numeric(10,2),
  menu_always_available boolean default false not null
);
create table public.supplies (
  id uuid default gen_random_uuid() not null,
  name text not null,
  category text default 'عام'::text not null,
  unit text default 'قطعة'::text not null,
  current_stock numeric default 0 not null,
  low_stock_threshold numeric default 0 not null,
  supplier_id uuid,
  created_at timestamp with time zone default now() not null,
  unit_price numeric(14,5),
  purchase_unit text,
  purchase_unit_factor numeric(12,3)
);
create table public.suppliers (
  id uuid default gen_random_uuid() not null,
  name text not null,
  phone text,
  notes text,
  created_at timestamp with time zone default now() not null,
  supplier_no bigint
);
create table public.stock_movements (
  id uuid default gen_random_uuid() not null,
  item_kind text not null,
  item_id uuid not null,
  item_name text,
  delta numeric not null,
  stock_after numeric,
  reason text not null,
  note text,
  created_by uuid default auth.uid(),
  created_at timestamp with time zone default now() not null
);
create table public.purchases (
  id uuid default gen_random_uuid() not null,
  ingredient_id uuid,
  supply_id uuid,
  item_name text not null,
  unit text not null,
  quantity numeric(14,3) not null,
  unit_price numeric(14,5) not null,
  supplier_id uuid,
  purchase_date date default CURRENT_DATE not null,
  notes text,
  expense_id uuid,
  created_by uuid,
  created_at timestamp with time zone default now() not null,
  invoice_id uuid,
  list_price numeric(14,5),
  total_amount numeric(14,2) generated always as (round((quantity * unit_price), 2)) stored,
  line_tax_rate numeric
);
create table public.purchase_invoices (
  id uuid default gen_random_uuid() not null,
  supplier_id uuid,
  invoice_no text,
  invoice_date date default CURRENT_DATE not null,
  total_amount numeric(14,2) not null,
  paid_amount numeric(14,2) default 0 not null,
  payment_type text not null,
  notes text,
  attachment_path text,
  expense_id uuid,
  status text default 'active'::text not null,
  void_reason text,
  voided_by uuid,
  voided_at timestamp with time zone,
  created_by uuid,
  created_at timestamp with time zone default now() not null,
  subtotal_amount numeric(14,2),
  discount_amount numeric(14,2) default 0 not null,
  discount_pct numeric(6,3),
  tax_rate numeric(6,3) default 0 not null,
  tax_amount numeric(14,2) default 0 not null,
  tax_inclusive boolean default false not null,
  tax_recoverable boolean default true not null,
  doc_no bigint,
  replaced_by uuid
);
create table public.expenses (
  id uuid default gen_random_uuid() not null,
  expense_date date default CURRENT_DATE not null,
  category_id uuid,
  amount numeric(12,2) not null,
  description text,
  created_by uuid,
  created_at timestamp with time zone default now() not null,
  recurring_id uuid,
  payment_type text default 'cash'::text not null,
  settled_at timestamp with time zone,
  from_drawer boolean default false not null,
  payroll_payment_id uuid
);
create table public.expense_categories (
  id uuid default gen_random_uuid() not null,
  name text not null,
  created_at timestamp with time zone default now() not null
);
create table public.supplier_transactions (
  id uuid default gen_random_uuid() not null,
  supplier_id uuid not null,
  type text not null,
  amount numeric(12,2) not null,
  description text,
  transaction_date date default CURRENT_DATE not null,
  created_by uuid,
  created_at timestamp with time zone default now() not null,
  invoice_id uuid,
  applies_to_invoice uuid,
  payment_method text,
  return_id uuid
);
create table public.audit_log (
  id bigint generated always as identity not null,
  at timestamp with time zone default now() not null,
  actor uuid,
  actor_name text,
  table_name text not null,
  op text not null,
  row_id text,
  old_data jsonb,
  new_data jsonb
);
create table public.sale_edit_log (
  id bigint generated always as identity not null,
  at timestamp with time zone default now() not null,
  actor uuid,
  actor_name text,
  sale_id uuid not null,
  sale_item_id uuid not null,
  product_name text,
  old_qty numeric not null,
  new_qty numeric not null,
  old_unit_price numeric not null,
  new_unit_price numeric not null,
  old_total numeric not null,
  new_total numeric not null,
  reason text not null
);
create table public.sale_additions (
  id bigint generated always as identity not null,
  at timestamp with time zone default now() not null,
  sale_id uuid not null,
  client_ref uuid,
  actor uuid,
  actor_name text,
  item_ids uuid[] not null,
  items_total numeric not null,
  paid numeric not null
);
create table public.sale_merges (
  id bigint generated always as identity not null,
  at timestamp with time zone default now() not null,
  target_id uuid not null,
  actor uuid,
  actor_name text,
  source_ids uuid[] not null,
  source_labels text[] not null,
  moved_total numeric not null
);
create table public.print_jobs (
  id uuid default gen_random_uuid() not null,
  sale_id uuid,
  job_type text not null,
  status text default 'pending'::text not null,
  error_message text,
  created_at timestamp with time zone default now() not null,
  printed_at timestamp with time zone,
  printer_id uuid,
  item_ids uuid[],
  claimed_at timestamp with time zone,
  reprint_reason text,
  reprint_no integer,
  reprint_by text,
  test_layout jsonb,
  is_addition boolean default false not null,
  bill_kind text
);
create table public.printers (
  id uuid default gen_random_uuid() not null,
  name text not null,
  kind text not null,
  ip text,
  port integer default 9100 not null,
  enabled boolean default true not null,
  categories text[] default '{}'::text[] not null,
  catch_unassigned boolean default false not null,
  sort_order integer default 0 not null,
  created_at timestamp with time zone default now() not null,
  ticket_layout jsonb,
  open_drawer boolean default false not null
);
create table public.receipt_reprints (
  id uuid default gen_random_uuid() not null,
  sale_id uuid not null,
  reprint_no integer not null,
  reason text not null,
  printed_by uuid,
  printed_by_name text,
  created_at timestamp with time zone default now() not null,
  printer_name text
);
create table public.restaurant_tables (
  id uuid default gen_random_uuid() not null,
  table_number text not null,
  sort_order integer default 0 not null,
  created_at timestamp with time zone default now() not null
);
create table public.table_occupancy (
  table_number text not null,
  is_occupied boolean default false not null,
  occupied_at timestamp with time zone,
  freed_at timestamp with time zone,
  cleaned_at timestamp with time zone
);
create table public.customers (
  id uuid default gen_random_uuid() not null,
  phone text not null,
  name text,
  visit_count integer default 0 not null,
  total_spent numeric(12,2) default 0 not null,
  points_balance integer default 0 not null,
  created_at timestamp with time zone default now() not null,
  last_visit_at timestamp with time zone,
  birthday date,
  address text,
  notes text,
  source text default 'pos'::text not null,
  marketing_ok boolean default true not null,
  updated_at timestamp with time zone default now() not null
);
create table public.app_settings (
  key text not null,
  value text
);
create table public.approvals (
  id bigint generated always as identity not null,
  created_at timestamp with time zone default now() not null,
  for_user uuid not null,
  kind text not null,
  approved_by uuid not null,
  approved_by_name text,
  expires_at timestamp with time zone not null,
  used_at timestamp with time zone
);
create table public.salary_advances (
  id uuid default gen_random_uuid() not null,
  profile_id uuid not null,
  amount numeric(10,2) not null,
  advance_date date default CURRENT_DATE not null,
  note text,
  settled_payroll_id uuid,
  created_by uuid,
  created_at timestamp with time zone default now() not null,
  sale_id uuid,
  kind text default 'advance'::text not null,
  paid_at timestamp with time zone,
  paid_method text,
  pay_source text,
  expense_id uuid,
  installment numeric(10,2)
);
create table public.purchase_order_lines (
  id uuid default gen_random_uuid() not null,
  order_id uuid not null,
  ingredient_id uuid,
  supply_id uuid,
  item_name text not null,
  qty numeric(14,3) not null,
  order_unit text not null,
  factor numeric(12,3) default 1 not null,
  stock_unit text not null,
  est_unit_price numeric(12,2),
  created_at timestamp with time zone default now() not null
);
create table public.purchase_orders (
  id uuid default gen_random_uuid() not null,
  supplier_id uuid,
  supplier_name text not null,
  status text default 'draft'::text not null,
  notes text,
  est_total numeric(14,2) default 0 not null,
  created_by uuid,
  created_at timestamp with time zone default now() not null,
  sent_at timestamp with time zone,
  received_at timestamp with time zone
);
create table public.supplier_items (
  id uuid default gen_random_uuid() not null,
  supplier_id uuid not null,
  ingredient_id uuid,
  supply_id uuid,
  created_at timestamp with time zone default now() not null
);
create table public.item_barcodes (
  code text not null,
  item_kind text not null,
  item_id uuid not null,
  unit_mode text default 'stock'::text not null,
  created_at timestamp with time zone default now() not null
);
create table public.staff_meals (
  id uuid default gen_random_uuid() not null,
  profile_id uuid,
  employee_name text not null,
  meal_day date not null,
  sale_id uuid,
  sandwich_name text,
  drink_name text,
  cost numeric(12,4) default 0 not null,
  is_extra boolean default false not null,
  created_by uuid,
  created_at timestamp with time zone default now() not null,
  person_id uuid
);
create table public.staff_meal_people (
  id uuid default gen_random_uuid() not null,
  full_name text not null,
  is_active boolean default true not null,
  created_at timestamp with time zone default now() not null
);
create table public.employee_punches (
  id uuid default gen_random_uuid() not null,
  profile_id uuid not null,
  punched_at timestamp with time zone not null,
  source text default 'fingerprint'::text not null,
  note text,
  created_at timestamp with time zone default now() not null
);
create table public.daily_order_counters (
  entry_date date not null,
  last_no integer default 0 not null
);
alter table public.profiles add constraint profiles_pkey PRIMARY KEY (id);
alter table public.profiles add constraint profiles_hourly_wage_range CHECK (((hourly_wage IS NULL) OR ((hourly_wage >= (0)::numeric) AND (hourly_wage <= (10000)::numeric))));
alter table public.profiles add constraint profiles_max_daily_hours_check CHECK (((max_daily_hours IS NULL) OR ((max_daily_hours > (0)::numeric) AND (max_daily_hours <= (24)::numeric))));
alter table public.profiles add constraint profiles_role_check CHECK ((role = ANY (ARRAY['owner'::text, 'manager'::text, 'staff'::text, 'waiter'::text])));
CREATE INDEX profiles_default_shift_idx ON public.profiles USING btree (default_shift_id);
CREATE UNIQUE INDEX profiles_device_user_id_idx ON public.profiles USING btree (device_user_id) WHERE (device_user_id IS NOT NULL);
alter table public.profiles enable row level security;
alter table public.sales_entries add constraint sales_entries_pkey PRIMARY KEY (id);
alter table public.sales_entries add constraint sales_entries_amounts_nonneg CHECK (((cash_amount >= (0)::numeric) AND (card_amount >= (0)::numeric) AND (delivery_amount >= (0)::numeric) AND (discount_amount >= (0)::numeric)));
alter table public.sales_entries add constraint sales_entries_status_check CHECK ((status = ANY (ARRAY['completed'::text, 'voided'::text])));
CREATE INDEX sales_entries_customer_phone_idx ON public.sales_entries USING btree (customer_phone) WHERE (customer_phone IS NOT NULL);
CREATE INDEX sales_entries_kitchen_status_idx ON public.sales_entries USING btree (kitchen_status);
CREATE INDEX sales_entries_tab_open_idx ON public.sales_entries USING btree (table_number) WHERE tab_open;
CREATE INDEX sales_entries_date_idx ON public.sales_entries USING btree (entry_date);
CREATE INDEX sales_entries_voided_by_fk_idx ON public.sales_entries USING btree (voided_by);
CREATE UNIQUE INDEX sales_entries_doc_no_key ON public.sales_entries USING btree (doc_no);
CREATE UNIQUE INDEX sales_entries_client_ref_key ON public.sales_entries USING btree (client_ref) WHERE (client_ref IS NOT NULL);
CREATE INDEX sales_entries_created_by_fk_idx ON public.sales_entries USING btree (created_by);
CREATE INDEX sales_entries_status_idx ON public.sales_entries USING btree (status);
alter table public.sales_entries enable row level security;
alter table public.sale_items add constraint sale_items_pkey PRIMARY KEY (id);
alter table public.sale_items add constraint sale_items_addons_total_range CHECK (((addons_total >= (0)::numeric) AND (addons_total <= (100000)::numeric)));
alter table public.sale_items add constraint sale_items_status_check CHECK ((status = ANY (ARRAY['completed'::text, 'voided'::text])));
alter table public.sale_items add constraint sale_items_unit_price_range CHECK (((unit_price >= (0)::numeric) AND (unit_price <= (100000)::numeric)));
alter table public.sale_items add constraint sale_items_qty_positive CHECK (((qty > (0)::numeric) AND (qty <= (100000)::numeric)));
CREATE INDEX sale_items_voided_by_fk_idx ON public.sale_items USING btree (voided_by);
CREATE INDEX sale_items_product_idx ON public.sale_items USING btree (product_id);
CREATE INDEX sale_items_sale_idx ON public.sale_items USING btree (sale_id);
alter table public.sale_items enable row level security;
alter table public.products add constraint products_pkey PRIMARY KEY (id);
alter table public.products add constraint products_hall_price_check CHECK (((hall_price IS NULL) OR (hall_price > (0)::numeric)));
alter table public.products add constraint products_price_range CHECK (((price >= (0)::numeric) AND (price <= (100000)::numeric)));
CREATE UNIQUE INDEX products_external_id_key ON public.products USING btree (external_id);
CREATE INDEX products_category_idx ON public.products USING btree (category);
alter table public.products enable row level security;
alter table public.addons add constraint addons_pkey PRIMARY KEY (id);
alter table public.addons add constraint addons_price_range CHECK (((price >= (0)::numeric) AND (price <= (100000)::numeric)));
CREATE UNIQUE INDEX addons_external_id_key ON public.addons USING btree (external_id);
alter table public.addons enable row level security;
alter table public.product_ingredients add constraint product_ingredients_product_id_ingredient_id_key UNIQUE (product_id, ingredient_id);
alter table public.product_ingredients add constraint product_ingredients_pkey PRIMARY KEY (id);
CREATE INDEX product_ingredients_ingredient_id_fk_idx ON public.product_ingredients USING btree (ingredient_id);
alter table public.product_ingredients enable row level security;
alter table public.addon_ingredients add constraint addon_ingredients_addon_id_ingredient_id_key UNIQUE (addon_id, ingredient_id);
alter table public.addon_ingredients add constraint addon_ingredients_pkey PRIMARY KEY (id);
CREATE INDEX addon_ingredients_ingredient_id_fk_idx ON public.addon_ingredients USING btree (ingredient_id);
alter table public.addon_ingredients enable row level security;
alter table public.ingredients add constraint ingredients_name_key UNIQUE (name);
alter table public.ingredients add constraint ingredients_pkey PRIMARY KEY (id);
alter table public.ingredients add constraint ingredients_menu_hall_price_check CHECK (((menu_hall_price IS NULL) OR (menu_hall_price > (0)::numeric)));
alter table public.ingredients add constraint ingredients_menu_price_check CHECK (((menu_price IS NULL) OR (menu_price >= (0)::numeric)));
alter table public.ingredients add constraint ingredients_purchase_factor_pos CHECK (((purchase_unit_factor IS NULL) OR (purchase_unit_factor > (0)::numeric)));
alter table public.ingredients add constraint ingredients_unit_price_range CHECK (((unit_price >= (0)::numeric) AND (unit_price <= (1000000)::numeric)));
alter table public.ingredients enable row level security;
alter table public.supplies add constraint supplies_pkey PRIMARY KEY (id);
alter table public.supplies add constraint supplies_purchase_factor_pos CHECK (((purchase_unit_factor IS NULL) OR (purchase_unit_factor > (0)::numeric)));
alter table public.supplies add constraint supplies_unit_price_range CHECK (((unit_price >= (0)::numeric) AND (unit_price <= (1000000)::numeric)));
CREATE INDEX supplies_category_idx ON public.supplies USING btree (category);
CREATE INDEX supplies_supplier_id_fk_idx ON public.supplies USING btree (supplier_id);
alter table public.supplies enable row level security;
alter table public.suppliers add constraint suppliers_pkey PRIMARY KEY (id);
CREATE UNIQUE INDEX suppliers_supplier_no_key ON public.suppliers USING btree (supplier_no);
alter table public.suppliers enable row level security;
alter table public.stock_movements add constraint stock_movements_pkey PRIMARY KEY (id);
alter table public.stock_movements add constraint stock_movements_item_kind_check CHECK ((item_kind = ANY (ARRAY['ingredient'::text, 'supply'::text])));
alter table public.stock_movements add constraint stock_movements_reason_check CHECK ((reason = ANY (ARRAY['adjust'::text, 'count'::text, 'waste'::text, 'purchase'::text, 'sale'::text])));
CREATE INDEX stock_movements_created_by_idx ON public.stock_movements USING btree (created_by);
CREATE INDEX stock_movements_item_idx ON public.stock_movements USING btree (item_kind, item_id, created_at DESC);
alter table public.stock_movements enable row level security;
alter table public.purchases add constraint purchases_pkey PRIMARY KEY (id);
alter table public.purchases add constraint purchases_unit_price_check CHECK ((unit_price >= (0)::numeric));
alter table public.purchases add constraint purchases_one_item_type CHECK ((((ingredient_id IS NOT NULL) AND (supply_id IS NULL)) OR ((ingredient_id IS NULL) AND (supply_id IS NOT NULL))));
alter table public.purchases add constraint purchases_quantity_check CHECK ((quantity > (0)::numeric));
CREATE INDEX purchases_supply_idx ON public.purchases USING btree (supply_id);
CREATE INDEX purchases_date_idx ON public.purchases USING btree (purchase_date);
CREATE INDEX purchases_ingredient_idx ON public.purchases USING btree (ingredient_id);
CREATE INDEX purchases_created_by_fk_idx ON public.purchases USING btree (created_by);
CREATE INDEX purchases_invoice_idx ON public.purchases USING btree (invoice_id);
CREATE INDEX purchases_supplier_id_fk_idx ON public.purchases USING btree (supplier_id);
CREATE INDEX purchases_expense_id_fk_idx ON public.purchases USING btree (expense_id);
alter table public.purchases enable row level security;
alter table public.purchase_invoices add constraint purchase_invoices_pkey PRIMARY KEY (id);
alter table public.purchase_invoices add constraint purchase_invoices_paid_amount_check CHECK ((paid_amount >= (0)::numeric));
alter table public.purchase_invoices add constraint purchase_invoices_total_amount_check CHECK ((total_amount >= (0)::numeric));
alter table public.purchase_invoices add constraint purchase_invoices_status_check CHECK ((status = ANY (ARRAY['active'::text, 'voided'::text])));
alter table public.purchase_invoices add constraint purchase_invoices_check CHECK ((paid_amount <= total_amount));
alter table public.purchase_invoices add constraint purchase_invoices_payment_type_check CHECK ((payment_type = ANY (ARRAY['cash'::text, 'credit'::text, 'partial'::text])));
alter table public.purchase_invoices add constraint purchase_invoices_pct_range CHECK (((tax_rate >= (0)::numeric) AND (tax_rate <= (100)::numeric) AND (discount_pct >= (0)::numeric) AND (discount_pct <= (100)::numeric) AND (discount_amount >= (0)::numeric)));
CREATE INDEX purchase_invoices_date_idx ON public.purchase_invoices USING btree (invoice_date DESC);
CREATE INDEX purchase_invoices_voided_by_fk_idx ON public.purchase_invoices USING btree (voided_by);
CREATE UNIQUE INDEX purchase_invoices_doc_no_key ON public.purchase_invoices USING btree (doc_no);
CREATE INDEX purchase_invoices_expense_id_fk_idx ON public.purchase_invoices USING btree (expense_id);
CREATE UNIQUE INDEX purchase_invoices_dup_idx ON public.purchase_invoices USING btree (supplier_id, lower(btrim(invoice_no))) WHERE ((invoice_no IS NOT NULL) AND (btrim(invoice_no) <> ''::text) AND (status = 'active'::text));
CREATE INDEX purchase_invoices_supplier_idx ON public.purchase_invoices USING btree (supplier_id);
CREATE INDEX purchase_invoices_created_by_fk_idx ON public.purchase_invoices USING btree (created_by);
alter table public.purchase_invoices enable row level security;
alter table public.expenses add constraint expenses_pkey PRIMARY KEY (id);
alter table public.expenses add constraint expenses_payment_type_chk CHECK ((payment_type = ANY (ARRAY['cash'::text, 'credit'::text])));
alter table public.expenses add constraint expenses_amount_range CHECK (((amount > (0)::numeric) AND (amount <= (10000000)::numeric)));
CREATE UNIQUE INDEX expenses_payroll_payment_uidx ON public.expenses USING btree (payroll_payment_id) WHERE (payroll_payment_id IS NOT NULL);
CREATE INDEX expenses_recurring_id_fk_idx ON public.expenses USING btree (recurring_id);
CREATE INDEX expenses_created_by_fk_idx ON public.expenses USING btree (created_by);
CREATE INDEX expenses_credit_idx ON public.expenses USING btree (payment_type) WHERE (payment_type = 'credit'::text);
CREATE INDEX expenses_category_id_fk_idx ON public.expenses USING btree (category_id);
CREATE INDEX expenses_date_idx ON public.expenses USING btree (expense_date);
alter table public.expenses enable row level security;
alter table public.expense_categories add constraint expense_categories_name_key UNIQUE (name);
alter table public.expense_categories add constraint expense_categories_pkey PRIMARY KEY (id);
alter table public.expense_categories enable row level security;
alter table public.supplier_transactions add constraint supplier_transactions_pkey PRIMARY KEY (id);
alter table public.supplier_transactions add constraint supplier_transactions_type_chk2 CHECK ((type = ANY (ARRAY['invoice'::text, 'payment'::text, 'credit'::text])));
alter table public.supplier_transactions add constraint supplier_transactions_payment_method_chk CHECK (((payment_method IS NULL) OR (payment_method = ANY (ARRAY['cash'::text, 'bank'::text, 'click'::text]))));
alter table public.supplier_transactions add constraint supplier_transactions_amount_check CHECK ((amount > (0)::numeric));
CREATE INDEX supplier_transactions_created_by_fk_idx ON public.supplier_transactions USING btree (created_by);
CREATE INDEX supplier_transactions_supplier_idx ON public.supplier_transactions USING btree (supplier_id);
CREATE INDEX supplier_transactions_date_idx ON public.supplier_transactions USING btree (transaction_date);
CREATE INDEX supplier_transactions_invoice_id_fk_idx ON public.supplier_transactions USING btree (invoice_id);
CREATE INDEX supplier_transactions_applies_to_invoice_idx ON public.supplier_transactions USING btree (applies_to_invoice);
alter table public.supplier_transactions enable row level security;
alter table public.audit_log add constraint audit_log_pkey PRIMARY KEY (id);
CREATE INDEX audit_log_at_idx ON public.audit_log USING btree (at DESC);
alter table public.audit_log enable row level security;
alter table public.sale_edit_log add constraint sale_edit_log_pkey PRIMARY KEY (id);
CREATE INDEX sale_edit_log_sale_idx ON public.sale_edit_log USING btree (sale_id, at);
alter table public.sale_edit_log enable row level security;
alter table public.sale_additions add constraint sale_additions_client_ref_key UNIQUE (client_ref);
alter table public.sale_additions add constraint sale_additions_pkey PRIMARY KEY (id);
CREATE INDEX sale_additions_sale_idx ON public.sale_additions USING btree (sale_id, at);
alter table public.sale_additions enable row level security;
alter table public.sale_merges add constraint sale_merges_pkey PRIMARY KEY (id);
alter table public.sale_merges enable row level security;
alter table public.print_jobs add constraint print_jobs_pkey PRIMARY KEY (id);
alter table public.print_jobs add constraint print_jobs_bill_kind_check CHECK (((bill_kind IS NULL) OR (bill_kind = ANY (ARRAY['draft'::text, 'customer'::text]))));
alter table public.print_jobs add constraint print_jobs_job_type_check CHECK ((job_type = ANY (ARRAY['kitchen'::text, 'receipt'::text, 'cancel'::text, 'test'::text])));
alter table public.print_jobs add constraint print_jobs_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'printing'::text, 'printed'::text, 'error'::text, 'skipped'::text, 'stale'::text])));
CREATE INDEX print_jobs_sale_idx ON public.print_jobs USING btree (sale_id);
CREATE INDEX print_jobs_printer_id_fk_idx ON public.print_jobs USING btree (printer_id);
CREATE INDEX print_jobs_status_idx ON public.print_jobs USING btree (status);
alter table public.print_jobs enable row level security;
alter table public.printers add constraint printers_pkey PRIMARY KEY (id);
alter table public.printers add constraint printers_kind_check CHECK ((kind = ANY (ARRAY['receipt'::text, 'station'::text])));
alter table public.printers add constraint printers_port_range CHECK (((port >= 1) AND (port <= 65535)));
alter table public.printers add constraint printers_ticket_layout_size CHECK (((ticket_layout IS NULL) OR (pg_column_size(ticket_layout) < 16000)));
alter table public.printers enable row level security;
alter table public.receipt_reprints add constraint receipt_reprints_sale_id_reprint_no_key UNIQUE (sale_id, reprint_no);
alter table public.receipt_reprints add constraint receipt_reprints_pkey PRIMARY KEY (id);
alter table public.receipt_reprints add constraint receipt_reprints_reason_check CHECK ((length(TRIM(BOTH FROM reason)) >= 3));
CREATE INDEX receipt_reprints_sale_idx ON public.receipt_reprints USING btree (sale_id, created_at);
CREATE INDEX receipt_reprints_printed_by_fk_idx ON public.receipt_reprints USING btree (printed_by);
alter table public.receipt_reprints enable row level security;
alter table public.restaurant_tables add constraint restaurant_tables_table_number_key UNIQUE (table_number);
alter table public.restaurant_tables add constraint restaurant_tables_pkey PRIMARY KEY (id);
CREATE INDEX restaurant_tables_sort_idx ON public.restaurant_tables USING btree (sort_order);
alter table public.restaurant_tables enable row level security;
alter table public.table_occupancy add constraint table_occupancy_pkey PRIMARY KEY (table_number);
alter table public.table_occupancy enable row level security;
alter table public.customers add constraint customers_phone_key UNIQUE (phone);
alter table public.customers add constraint customers_pkey PRIMARY KEY (id);
alter table public.customers add constraint customers_source_check CHECK ((source = ANY (ARRAY['pos'::text, 'menu'::text, 'manual'::text, 'reservation'::text])));
alter table public.customers enable row level security;
alter table public.app_settings add constraint app_settings_pkey PRIMARY KEY (key);
alter table public.app_settings enable row level security;
alter table public.approvals add constraint approvals_pkey PRIMARY KEY (id);
alter table public.approvals add constraint approvals_kind_check CHECK ((kind = ANY (ARRAY['void'::text, 'discount'::text])));
CREATE INDEX approvals_open_idx ON public.approvals USING btree (for_user, kind) WHERE (used_at IS NULL);
alter table public.approvals enable row level security;
alter table public.salary_advances add constraint salary_advances_pkey PRIMARY KEY (id);
alter table public.salary_advances add constraint salary_advances_paid_method_chk CHECK (((paid_method IS NULL) OR (paid_method = ANY (ARRAY['cash'::text, 'bank'::text, 'click'::text]))));
alter table public.salary_advances add constraint salary_advances_installment_chk CHECK (((installment IS NULL) OR (installment > (0)::numeric)));
alter table public.salary_advances add constraint salary_advances_kind_chk CHECK ((kind = ANY (ARRAY['advance'::text, 'purchase'::text])));
alter table public.salary_advances add constraint salary_advances_amount_check CHECK ((amount > (0)::numeric));
alter table public.salary_advances add constraint salary_advances_pay_source_chk CHECK (((pay_source IS NULL) OR (pay_source = ANY (ARRAY['drawer'::text, 'cash'::text, 'bank'::text]))));
CREATE INDEX salary_advances_created_by_fk_idx ON public.salary_advances USING btree (created_by);
CREATE INDEX salary_advances_unsettled_idx ON public.salary_advances USING btree (profile_id) WHERE (settled_payroll_id IS NULL);
CREATE INDEX salary_advances_profile_idx ON public.salary_advances USING btree (profile_id, advance_date);
CREATE INDEX salary_advances_sale_idx ON public.salary_advances USING btree (sale_id);
CREATE INDEX salary_advances_settled_payroll_id_fk_idx ON public.salary_advances USING btree (settled_payroll_id);
alter table public.salary_advances enable row level security;
alter table public.purchase_order_lines add constraint purchase_order_lines_pkey PRIMARY KEY (id);
alter table public.purchase_order_lines add constraint purchase_order_lines_one_kind CHECK ((NOT ((ingredient_id IS NOT NULL) AND (supply_id IS NOT NULL))));
alter table public.purchase_order_lines add constraint purchase_order_lines_qty_check CHECK ((qty > (0)::numeric));
alter table public.purchase_order_lines add constraint purchase_order_lines_factor_check CHECK ((factor > (0)::numeric));
CREATE INDEX purchase_order_lines_ingredient_id_fk_idx ON public.purchase_order_lines USING btree (ingredient_id);
CREATE INDEX purchase_order_lines_order_idx ON public.purchase_order_lines USING btree (order_id);
CREATE INDEX purchase_order_lines_supply_id_fk_idx ON public.purchase_order_lines USING btree (supply_id);
alter table public.purchase_order_lines enable row level security;
alter table public.purchase_orders add constraint purchase_orders_pkey PRIMARY KEY (id);
alter table public.purchase_orders add constraint purchase_orders_status_check CHECK ((status = ANY (ARRAY['draft'::text, 'sent'::text, 'received'::text, 'cancelled'::text])));
CREATE INDEX purchase_orders_supplier_idx ON public.purchase_orders USING btree (supplier_id);
CREATE INDEX purchase_orders_created_by_fk_idx ON public.purchase_orders USING btree (created_by);
CREATE INDEX purchase_orders_created_idx ON public.purchase_orders USING btree (created_at DESC);
alter table public.purchase_orders enable row level security;
alter table public.supplier_items add constraint supplier_items_pkey PRIMARY KEY (id);
alter table public.supplier_items add constraint supplier_items_one_kind CHECK (((ingredient_id IS NOT NULL) <> (supply_id IS NOT NULL)));
CREATE UNIQUE INDEX supplier_items_ing_uq ON public.supplier_items USING btree (supplier_id, ingredient_id) WHERE (ingredient_id IS NOT NULL);
CREATE UNIQUE INDEX supplier_items_sup_uq ON public.supplier_items USING btree (supplier_id, supply_id) WHERE (supply_id IS NOT NULL);
CREATE INDEX supplier_items_supply_id_fk_idx ON public.supplier_items USING btree (supply_id);
CREATE INDEX supplier_items_ingredient_id_fk_idx ON public.supplier_items USING btree (ingredient_id);
alter table public.supplier_items enable row level security;
alter table public.item_barcodes add constraint item_barcodes_pkey PRIMARY KEY (code);
alter table public.item_barcodes add constraint item_barcodes_code_check CHECK (((length(code) >= 3) AND (length(code) <= 64)));
alter table public.item_barcodes add constraint item_barcodes_item_kind_check CHECK ((item_kind = ANY (ARRAY['ingredient'::text, 'supply'::text])));
alter table public.item_barcodes add constraint item_barcodes_unit_mode_check CHECK ((unit_mode = ANY (ARRAY['stock'::text, 'purchase'::text])));
CREATE INDEX item_barcodes_item_idx ON public.item_barcodes USING btree (item_kind, item_id);
alter table public.item_barcodes enable row level security;
alter table public.staff_meals add constraint staff_meals_pkey PRIMARY KEY (id);
CREATE INDEX staff_meals_person_idx ON public.staff_meals USING btree (meal_day, person_id);
CREATE INDEX staff_meals_day_idx ON public.staff_meals USING btree (meal_day, profile_id);
CREATE INDEX staff_meals_sale_idx ON public.staff_meals USING btree (sale_id);
alter table public.staff_meals enable row level security;
alter table public.staff_meal_people add constraint staff_meal_people_pkey PRIMARY KEY (id);
alter table public.staff_meal_people enable row level security;
alter table public.employee_punches add constraint employee_punches_profile_id_punched_at_key UNIQUE (profile_id, punched_at);
alter table public.employee_punches add constraint employee_punches_pkey PRIMARY KEY (id);
alter table public.employee_punches add constraint employee_punches_source_check CHECK ((source = ANY (ARRAY['fingerprint'::text, 'manual'::text, 'excluded'::text, 'auto'::text])));
CREATE INDEX employee_punches_profile_idx ON public.employee_punches USING btree (profile_id, punched_at);
alter table public.employee_punches enable row level security;
alter table public.daily_order_counters add constraint daily_order_counters_pkey PRIMARY KEY (entry_date);
alter table public.daily_order_counters enable row level security;
alter table public.sales_entries add constraint sales_entries_created_by_fkey FOREIGN KEY (created_by) REFERENCES profiles(id);
alter table public.sales_entries add constraint sales_entries_voided_by_fkey FOREIGN KEY (voided_by) REFERENCES profiles(id);
alter table public.sale_items add constraint sale_items_product_id_fkey FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE SET NULL;
alter table public.sale_items add constraint sale_items_voided_by_fkey FOREIGN KEY (voided_by) REFERENCES profiles(id);
alter table public.sale_items add constraint sale_items_sale_id_fkey FOREIGN KEY (sale_id) REFERENCES sales_entries(id) ON DELETE CASCADE;
alter table public.products add constraint products_double_addon_id_fkey FOREIGN KEY (double_addon_id) REFERENCES addons(id) ON DELETE SET NULL;
alter table public.products add constraint products_large_addon_id_fkey FOREIGN KEY (large_addon_id) REFERENCES addons(id) ON DELETE SET NULL;
alter table public.products add constraint products_meal_addon_id_fkey FOREIGN KEY (meal_addon_id) REFERENCES addons(id) ON DELETE SET NULL;
alter table public.products add constraint products_medium_addon_id_fkey FOREIGN KEY (medium_addon_id) REFERENCES addons(id) ON DELETE SET NULL;
alter table public.products add constraint products_cup_supply_id_fkey FOREIGN KEY (cup_supply_id) REFERENCES supplies(id) ON DELETE SET NULL;
alter table public.product_ingredients add constraint product_ingredients_ingredient_id_fkey FOREIGN KEY (ingredient_id) REFERENCES ingredients(id) ON DELETE CASCADE;
alter table public.product_ingredients add constraint product_ingredients_product_id_fkey FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE;
alter table public.addon_ingredients add constraint addon_ingredients_addon_id_fkey FOREIGN KEY (addon_id) REFERENCES addons(id) ON DELETE CASCADE;
alter table public.addon_ingredients add constraint addon_ingredients_ingredient_id_fkey FOREIGN KEY (ingredient_id) REFERENCES ingredients(id) ON DELETE CASCADE;
alter table public.supplies add constraint supplies_supplier_id_fkey FOREIGN KEY (supplier_id) REFERENCES suppliers(id) ON DELETE SET NULL;
alter table public.purchases add constraint purchases_expense_id_fkey FOREIGN KEY (expense_id) REFERENCES expenses(id) ON DELETE SET NULL;
alter table public.purchases add constraint purchases_ingredient_id_fkey FOREIGN KEY (ingredient_id) REFERENCES ingredients(id) ON DELETE SET NULL;
alter table public.purchases add constraint purchases_invoice_id_fkey FOREIGN KEY (invoice_id) REFERENCES purchase_invoices(id) ON DELETE SET NULL;
alter table public.purchases add constraint purchases_created_by_fkey FOREIGN KEY (created_by) REFERENCES profiles(id);
alter table public.purchases add constraint purchases_supplier_id_fkey FOREIGN KEY (supplier_id) REFERENCES suppliers(id) ON DELETE SET NULL;
alter table public.purchases add constraint purchases_supply_id_fkey FOREIGN KEY (supply_id) REFERENCES supplies(id) ON DELETE SET NULL;
alter table public.purchase_invoices add constraint purchase_invoices_created_by_fkey FOREIGN KEY (created_by) REFERENCES profiles(id);
alter table public.purchase_invoices add constraint purchase_invoices_expense_id_fkey FOREIGN KEY (expense_id) REFERENCES expenses(id) ON DELETE SET NULL;
alter table public.purchase_invoices add constraint purchase_invoices_voided_by_fkey FOREIGN KEY (voided_by) REFERENCES profiles(id);
alter table public.purchase_invoices add constraint purchase_invoices_replaced_by_fkey FOREIGN KEY (replaced_by) REFERENCES purchase_invoices(id);
alter table public.purchase_invoices add constraint purchase_invoices_supplier_id_fkey FOREIGN KEY (supplier_id) REFERENCES suppliers(id) ON DELETE SET NULL;
alter table public.expenses add constraint expenses_created_by_fkey FOREIGN KEY (created_by) REFERENCES profiles(id);
alter table public.expenses add constraint expenses_category_id_fkey FOREIGN KEY (category_id) REFERENCES expense_categories(id);
alter table public.supplier_transactions add constraint supplier_transactions_supplier_id_fkey FOREIGN KEY (supplier_id) REFERENCES suppliers(id) ON DELETE CASCADE;
alter table public.supplier_transactions add constraint supplier_transactions_created_by_fkey FOREIGN KEY (created_by) REFERENCES profiles(id);
alter table public.supplier_transactions add constraint supplier_transactions_invoice_id_fkey FOREIGN KEY (invoice_id) REFERENCES purchase_invoices(id) ON DELETE SET NULL;
alter table public.supplier_transactions add constraint supplier_transactions_applies_to_invoice_fkey FOREIGN KEY (applies_to_invoice) REFERENCES purchase_invoices(id) ON DELETE SET NULL;
alter table public.sale_additions add constraint sale_additions_sale_id_fkey FOREIGN KEY (sale_id) REFERENCES sales_entries(id) ON DELETE CASCADE;
alter table public.sale_merges add constraint sale_merges_target_id_fkey FOREIGN KEY (target_id) REFERENCES sales_entries(id) ON DELETE CASCADE;
alter table public.print_jobs add constraint print_jobs_printer_id_fkey FOREIGN KEY (printer_id) REFERENCES printers(id) ON DELETE CASCADE;
alter table public.print_jobs add constraint print_jobs_sale_id_fkey FOREIGN KEY (sale_id) REFERENCES sales_entries(id) ON DELETE CASCADE;
alter table public.receipt_reprints add constraint receipt_reprints_printed_by_fkey FOREIGN KEY (printed_by) REFERENCES profiles(id);
alter table public.receipt_reprints add constraint receipt_reprints_sale_id_fkey FOREIGN KEY (sale_id) REFERENCES sales_entries(id) ON DELETE CASCADE;
alter table public.salary_advances add constraint salary_advances_expense_id_fkey FOREIGN KEY (expense_id) REFERENCES expenses(id) ON DELETE SET NULL;
alter table public.salary_advances add constraint salary_advances_profile_id_fkey FOREIGN KEY (profile_id) REFERENCES profiles(id) ON DELETE RESTRICT;
alter table public.salary_advances add constraint salary_advances_sale_id_fkey FOREIGN KEY (sale_id) REFERENCES sales_entries(id) ON DELETE SET NULL;
alter table public.salary_advances add constraint salary_advances_created_by_fkey FOREIGN KEY (created_by) REFERENCES profiles(id);
alter table public.purchase_order_lines add constraint purchase_order_lines_ingredient_id_fkey FOREIGN KEY (ingredient_id) REFERENCES ingredients(id) ON DELETE SET NULL;
alter table public.purchase_order_lines add constraint purchase_order_lines_order_id_fkey FOREIGN KEY (order_id) REFERENCES purchase_orders(id) ON DELETE CASCADE;
alter table public.purchase_order_lines add constraint purchase_order_lines_supply_id_fkey FOREIGN KEY (supply_id) REFERENCES supplies(id) ON DELETE SET NULL;
alter table public.purchase_orders add constraint purchase_orders_created_by_fkey FOREIGN KEY (created_by) REFERENCES profiles(id);
alter table public.purchase_orders add constraint purchase_orders_supplier_id_fkey FOREIGN KEY (supplier_id) REFERENCES suppliers(id) ON DELETE SET NULL;
alter table public.supplier_items add constraint supplier_items_ingredient_id_fkey FOREIGN KEY (ingredient_id) REFERENCES ingredients(id) ON DELETE CASCADE;
alter table public.supplier_items add constraint supplier_items_supplier_id_fkey FOREIGN KEY (supplier_id) REFERENCES suppliers(id) ON DELETE CASCADE;
alter table public.supplier_items add constraint supplier_items_supply_id_fkey FOREIGN KEY (supply_id) REFERENCES supplies(id) ON DELETE CASCADE;
alter table public.staff_meals add constraint staff_meals_person_id_fkey FOREIGN KEY (person_id) REFERENCES staff_meal_people(id) ON DELETE CASCADE;
alter table public.staff_meals add constraint staff_meals_profile_id_fkey FOREIGN KEY (profile_id) REFERENCES profiles(id) ON DELETE CASCADE;
alter table public.staff_meals add constraint staff_meals_sale_id_fkey FOREIGN KEY (sale_id) REFERENCES sales_entries(id) ON DELETE SET NULL;
alter table public.employee_punches add constraint employee_punches_profile_id_fkey FOREIGN KEY (profile_id) REFERENCES profiles(id) ON DELETE RESTRICT;
CREATE OR REPLACE FUNCTION public._consume_approval(p_kind text)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
  SET search_path TO 'public'
AS $function$
declare
v_id bigint;
begin
  if auth.uid() is null then return false; end if;
  update public.approvals set used_at = now()
    where id = (
  select id from public.approvals
    where for_user = auth.uid() and kind = p_kind and used_at is null and expires_at > now()
    order by created_at desc limit 1 for update skip locked
  )
    returning id into v_id;
  return v_id is not null;
end;
$function$;
revoke execute on function public._consume_approval(p_kind text) from public;
revoke execute on function public._consume_approval(p_kind text) from anon;
revoke execute on function public._consume_approval(p_kind text) from authenticated;
CREATE OR REPLACE FUNCTION public._customers_before_write()
RETURNS trigger
LANGUAGE plpgsql
  SET search_path TO 'public'
AS $function$
begin
  new.phone := coalesce(public.normalize_phone(new.phone), new.phone);
  new.name := nullif(trim(coalesce(new.name, '')), '');
  new.updated_at := now();
  return new;
end;
$function$;
CREATE OR REPLACE FUNCTION public._loyalty_apply(p_phone text, p_name text, p_visit_delta integer, p_spent_delta numeric, p_points_delta integer)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
  SET search_path TO 'public'
AS $function$
declare
v_phone text := public.normalize_phone(p_phone);
begin
  if v_phone is null then
    return;
  end if;
  insert into public.customers (phone, name, visit_count, total_spent, points_balance, last_visit_at)
    values (
  v_phone,
  nullif(trim(coalesce(p_name, '')), ''),
  greatest(p_visit_delta, 0),
  greatest(p_spent_delta, 0),
  greatest(p_points_delta, 0),
  case when p_visit_delta > 0 then now() else null end
  )
    on conflict (phone) do update set
  name = coalesce(nullif(trim(coalesce(excluded.name, '')), ''), public.customers.name),
  visit_count = greatest(public.customers.visit_count + p_visit_delta, 0),
  total_spent = greatest(public.customers.total_spent + p_spent_delta, 0),
  points_balance = greatest(public.customers.points_balance + p_points_delta, 0),
  last_visit_at = case when p_visit_delta > 0 then now() else public.customers.last_visit_at end;
end;
$function$;
revoke execute on function public._loyalty_apply(p_phone text, p_name text, p_visit_delta integer, p_spent_delta numeric, p_points_delta integer) from public;
revoke execute on function public._loyalty_apply(p_phone text, p_name text, p_visit_delta integer, p_spent_delta numeric, p_points_delta integer) from anon;
revoke execute on function public._loyalty_apply(p_phone text, p_name text, p_visit_delta integer, p_spent_delta numeric, p_points_delta integer) from authenticated;
CREATE OR REPLACE FUNCTION public._reprice_menu_stock()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
  SET search_path TO 'public'
AS $function$
declare
v_markup numeric := public.app_setting_num('menu_markup_pct', 50);
v_n int;
begin
  with s as (
  select id, menu_group, public._smart_price(unit_price, v_markup) as sug
    from public.ingredients
    where menu_enabled and menu_price_auto
    and menu_cat is distinct from 'shisha-flavor'
    and coalesce(unit_price, 0) > 0
  ), g as (
  select id,
  case when coalesce(menu_group, '') = '' then sug
else max(sug) over (partition by menu_group) end as price
    from s
  )
  update public.ingredients i
    set menu_price = g.price
    from g
    where i.id = g.id and i.menu_price is distinct from g.price;
  get diagnostics v_n = row_count;
  update public.products p
    set price = i.menu_price
    from public.ingredients i
    where p.external_id = i.menu_item_id
    and i.menu_enabled and i.menu_price is not null
    and i.menu_cat is distinct from 'shisha-flavor'
    and p.price is distinct from i.menu_price;
  return v_n;
end;
$function$;
revoke execute on function public._reprice_menu_stock() from public;
revoke execute on function public._reprice_menu_stock() from anon;
revoke execute on function public._reprice_menu_stock() from authenticated;
CREATE OR REPLACE FUNCTION public._restore_sale_item_stock(p_product_id uuid, p_qty numeric, p_addon_ids uuid[])
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
  SET search_path TO 'public'
AS $function$
declare v_addon uuid;
begin
  update public.ingredients i
    set current_stock = i.current_stock + (pi.quantity * p_qty)
    from public.product_ingredients pi
    where pi.product_id = p_product_id and pi.ingredient_id = i.id;
  foreach v_addon in array coalesce(p_addon_ids, '{}'::uuid[]) loop
    update public.ingredients i
      set current_stock = i.current_stock + (ai.quantity * p_qty)
      from public.addon_ingredients ai
      where ai.addon_id = v_addon and ai.ingredient_id = i.id;
  end loop;
  begin
    insert into public.stock_movements (item_kind, item_id, item_name, delta, stock_after, reason, note)
    select 'ingredient', i.id, i.name, d.q, i.current_stock, 'sale', 'إلغاء بيع: ' || coalesce(pr.name, '')
      from (
    select x.ingredient_id, sum(x.q) q from (
    select pi.ingredient_id, pi.quantity * p_qty q
      from public.product_ingredients pi where pi.product_id = p_product_id
      union all
    select ai.ingredient_id, ai.quantity * p_qty
      from public.addon_ingredients ai
      where ai.addon_id = any (coalesce(p_addon_ids, '{}'::uuid[]))
    ) x group by x.ingredient_id
    ) d join public.ingredients i on i.id = d.ingredient_id
      left join public.products pr on pr.id = p_product_id
      where d.q <> 0;
  exception when others then
    null;
  end;
  begin
    update public.supplies s
      set current_stock = s.current_stock + p_qty
      from public.products p
      where p.id = p_product_id and p.cup_supply_id = s.id;
  exception when others then
    null;
  end;
end $function$;
revoke execute on function public._restore_sale_item_stock(p_product_id uuid, p_qty numeric, p_addon_ids uuid[]) from public;
revoke execute on function public._restore_sale_item_stock(p_product_id uuid, p_qty numeric, p_addon_ids uuid[]) from anon;
revoke execute on function public._restore_sale_item_stock(p_product_id uuid, p_qty numeric, p_addon_ids uuid[]) from authenticated;
CREATE OR REPLACE FUNCTION public._sales_normalize_phone()
RETURNS trigger
LANGUAGE plpgsql
  SET search_path TO 'public'
AS $function$
begin
  if new.customer_phone is not null then
    new.customer_phone := public.normalize_phone(new.customer_phone);
  end if;
  return new;
end;
$function$;
CREATE OR REPLACE FUNCTION public._smart_price(p_cost numeric, p_markup numeric)
RETURNS numeric
LANGUAGE sql
IMMUTABLE
  SET search_path TO 'public'
AS $function$
select case when p_cost is null or p_cost <= 0 then null
else ceil((p_cost * (1 + coalesce(p_markup, 50) / 100.0)) / 0.05) * 0.05 end
$function$;
CREATE OR REPLACE FUNCTION public._tg_purchase_line_movement()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
  SET search_path TO 'public'
AS $function$
declare v_doc int; v_name text; v_after numeric; v_kind text; v_id uuid;
begin
  if new.invoice_id is null then return new; end if;
  select doc_no into v_doc from public.purchase_invoices where id = new.invoice_id;
  if new.ingredient_id is not null then
    v_kind := 'ingredient'; v_id := new.ingredient_id;
    select name, current_stock into v_name, v_after from public.ingredients where id = v_id;
  elsif new.supply_id is not null then
    v_kind := 'supply'; v_id := new.supply_id;
    select name, current_stock into v_name, v_after from public.supplies where id = v_id;
  else return new; end if;
    if v_name is null then return new; end if;
    insert into public.stock_movements (item_kind, item_id, item_name, delta, stock_after, reason, note)
      values (v_kind, v_id, v_name, new.quantity, v_after, 'purchase', 'فاتورة شراء #' || coalesce(v_doc::text, ''));
    return new;
  end $function$;
revoke execute on function public._tg_purchase_line_movement() from public;
revoke execute on function public._tg_purchase_line_movement() from anon;
CREATE OR REPLACE FUNCTION public._tg_purchase_void_movement()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
  SET search_path TO 'public'
AS $function$
declare r record; v_name text; v_after numeric; v_kind text; v_id uuid;
begin
  if new.status = 'voided' and old.status is distinct from 'voided' then
    for r in select * from public.purchases where invoice_id = new.id loop
      if r.ingredient_id is not null then
        v_kind := 'ingredient'; v_id := r.ingredient_id;
        select name, current_stock into v_name, v_after from public.ingredients where id = v_id;
      elsif r.supply_id is not null then
        v_kind := 'supply'; v_id := r.supply_id;
        select name, current_stock into v_name, v_after from public.supplies where id = v_id;
      else continue; end if;
        if v_name is null then continue; end if;
        -- الإلغاء بينقص الرصيد بعد هالتريجر بنفس العملية، فنحسب الرصيد بعد الإنقاص
        insert into public.stock_movements (item_kind, item_id, item_name, delta, stock_after, reason, note)
          values (v_kind, v_id, v_name, -r.quantity, v_after - r.quantity, 'purchase', 'إلغاء فاتورة شراء #' || coalesce(new.doc_no::text, ''));
      end loop;
    end if;
    return new;
  end $function$;
revoke execute on function public._tg_purchase_void_movement() from public;
revoke execute on function public._tg_purchase_void_movement() from anon;
CREATE OR REPLACE FUNCTION public._tg_reprice_menu_stock()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
  SET search_path TO 'public'
AS $function$
begin
  if pg_trigger_depth() > 1 then return null; end if;
  perform public._reprice_menu_stock();
  return null;
end;
$function$;
revoke execute on function public._tg_reprice_menu_stock() from public;
revoke execute on function public._tg_reprice_menu_stock() from anon;
revoke execute on function public._tg_reprice_menu_stock() from authenticated;
CREATE OR REPLACE FUNCTION public._tg_sale_item_cup()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
  SET search_path TO 'public'
AS $function$
begin
  -- تقسيم حساب الطاولة: نفس الصنف بس انتقل لحساب ثاني، مش بيع جديد
  if current_setting('olv.tab_split', true) = '1' then return new; end if;
  begin
    update public.supplies s
      set current_stock = s.current_stock - new.qty
      from public.products p
      where p.id = new.product_id and p.cup_supply_id = s.id;
  exception when others then
    null;
  end;
  return new;
end $function$;
revoke execute on function public._tg_sale_item_cup() from public;
revoke execute on function public._tg_sale_item_cup() from anon;
CREATE OR REPLACE FUNCTION public._tg_sale_item_movement()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
  SET search_path TO 'public'
AS $function$
begin
  -- تقسيم حساب الطاولة: نفس الصنف بس انتقل لحساب ثاني، مش بيع جديد
  if current_setting('olv.tab_split', true) = '1' then return new; end if;
  begin
    insert into public.stock_movements (item_kind, item_id, item_name, delta, stock_after, reason, note)
    select 'ingredient', i.id, i.name, -d.q, i.current_stock - d.q, 'sale', 'بيع: ' || coalesce(new.product_name, '')
      from (
    select x.ingredient_id, sum(x.q) q from (
    select pi.ingredient_id, pi.quantity * new.qty q
      from public.product_ingredients pi where pi.product_id = new.product_id
      union all
    select ai.ingredient_id, ai.quantity * new.qty
      from public.addon_ingredients ai
      where ai.addon_id in (select distinct unnest(coalesce(new.addon_ids, '{}'::uuid[])))
    ) x group by x.ingredient_id
    ) d join public.ingredients i on i.id = d.ingredient_id
      where d.q <> 0;
  exception when others then
    null; -- التسجيل ثانوي: ما بنوقف البيع
  end;
  return new;
end $function$;
revoke execute on function public._tg_sale_item_movement() from public;
revoke execute on function public._tg_sale_item_movement() from anon;
CREATE OR REPLACE FUNCTION public._tg_void_item_staff_charge()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
  SET search_path TO 'public'
AS $function$
declare v_line numeric;
begin
  if new.status = 'voided' and old.status is distinct from 'voided' then
    v_line := round((coalesce(new.unit_price,0) + coalesce(new.addons_total,0)) * coalesce(new.qty,0), 2);
    delete from public.salary_advances
      where sale_id = new.sale_id and kind = 'purchase' and settled_payroll_id is null and amount <= v_line;
    update public.salary_advances
      set amount = round(amount - v_line, 2)
      where sale_id = new.sale_id and kind = 'purchase' and settled_payroll_id is null;
  end if;
  return new;
end $function$;
revoke execute on function public._tg_void_item_staff_charge() from public;
revoke execute on function public._tg_void_item_staff_charge() from anon;
revoke execute on function public._tg_void_item_staff_charge() from authenticated;
CREATE OR REPLACE FUNCTION public._tg_void_staff_charge()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
  SET search_path TO 'public'
AS $function$
begin
  if new.status = 'voided' and old.status is distinct from 'voided' then
    delete from public.salary_advances
      where sale_id = new.id and kind = 'purchase' and settled_payroll_id is null;
  end if;
  return new;
end $function$;
revoke execute on function public._tg_void_staff_charge() from public;
revoke execute on function public._tg_void_staff_charge() from anon;
revoke execute on function public._tg_void_staff_charge() from authenticated;
CREATE OR REPLACE FUNCTION public._waiter_ok()
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
  SET search_path TO 'public'
AS $function$ select exists (select 1 from public.profiles where id = auth.uid() and is_active is not false) $function$;
revoke execute on function public._waiter_ok() from public;
revoke execute on function public._waiter_ok() from anon;
CREATE OR REPLACE FUNCTION public.add_items_to_sale(p_sale_id uuid, p_items jsonb, p_cash numeric DEFAULT 0, p_card numeric DEFAULT 0, p_delivery numeric DEFAULT 0, p_client_ref uuid DEFAULT NULL::uuid)
RETURNS uuid[]
LANGUAGE plpgsql
SECURITY DEFINER
  SET search_path TO 'public'
AS $function$
declare
v_role text := public.auth_role();
v_sale record;
v_item jsonb;
v_addon_id uuid;
v_product_id uuid;
v_qty numeric;
v_product_name text;
v_unit_price numeric;
v_note text;
v_addons_summary text;
v_addons_total numeric;
v_addons_found int;
v_addons_wanted int;
v_expected numeric := 0;
v_paid numeric;
v_discount numeric;
v_max_pct numeric;
v_hours numeric;
v_hall boolean;
v_new_id uuid;
v_new_ids uuid[] := '{}';
v_printer record;
v_ids uuid[];
v_claimed text[];
v_prev uuid[];
begin
  if v_role is null then
    raise exception 'غير مصرّح — سجّل دخول بحساب فعّال';
  end if;
  -- نفس الطلب وصل قبل (إعادة إرسال): منرجّع نتيجته بدل ما تتكرر الأصناف
  if p_client_ref is not null then
    perform pg_advisory_xact_lock(hashtextextended(p_client_ref::text, 0));
    select item_ids into v_prev from public.sale_additions where client_ref = p_client_ref;
    if v_prev is not null then
      return v_prev;
    end if;
  end if;
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'ما في أصناف للإضافة';
  end if;
  if coalesce(p_cash, 0) < 0 or coalesce(p_card, 0) < 0 or coalesce(p_delivery, 0) < 0 then
    raise exception 'مبلغ غير صالح';
  end if;
  select * into v_sale from public.sales_entries where id = p_sale_id for update;
  if v_sale.id is null then
    raise exception 'الطلب غير موجود';
  end if;
  if v_sale.status = 'voided' then
    raise exception 'الطلب ملغى — ما بتنضاف عليه أصناف';
  end if;
  if v_role = 'staff' then
    v_hours := public.app_setting_num('staff_reprint_hours', 24);
    if v_sale.created_by is distinct from auth.uid() and not coalesce(v_sale.tab_open, false) then
      raise exception 'الكاشير بيضيف على طلباته هو بس — بلّغ المدير';
    end if;
    if not coalesce(v_sale.tab_open, false) and now() - v_sale.created_at > v_hours * interval '1 hour' then
      raise exception 'مرّت أكتر من % ساعة على هذا الطلب — بلّغ المدير', v_hours;
    end if;
  end if;
  v_hall := (btrim(coalesce(v_sale.order_type, '')) = 'صالة');
  -- مرور أول: تحقق وحساب المجموع من أسعار قاعدة البيانات
  for v_item in select * from jsonb_array_elements(p_items)
  loop
    v_product_id := (v_item->>'product_id')::uuid;
    v_qty := (v_item->>'qty')::numeric;
    if v_qty is null or v_qty <= 0 or v_qty > 200 then
      raise exception 'كمية غير صالحة';
    end if;
    select case when v_hall and hall_price > 0 then hall_price else price end into v_unit_price
      from public.products where id = v_product_id;
    if not found then
      raise exception 'صنف غير موجود بقائمة المنتجات';
    end if;
    select coalesce(sum(price), 0), count(*) into v_addons_total, v_addons_found
      from public.addons
      where id in (select (jsonb_array_elements_text(coalesce(v_item->'addon_ids', '[]'::jsonb)))::uuid);
    select count(distinct x) into v_addons_wanted
      from jsonb_array_elements_text(coalesce(v_item->'addon_ids', '[]'::jsonb)) x;
    if v_addons_found <> v_addons_wanted then
      raise exception 'إضافة غير موجودة';
    end if;
    v_expected := v_expected + (coalesce(v_unit_price, 0) + v_addons_total) * v_qty;
  end loop;
  v_paid := coalesce(p_cash, 0) + coalesce(p_card, 0) + coalesce(p_delivery, 0);
  if v_paid > v_expected + 0.01 then
    raise exception 'المبلغ المدفوع (%) أكبر من قيمة الأصناف المضافة (%)', round(v_paid, 2), round(v_expected, 2);
  end if;
  v_discount := greatest(round(v_expected - v_paid, 2), 0);
  if v_discount < 0.02 then v_discount := 0; end if;
  if v_discount > 0 and v_role = 'staff' and not public._consume_approval('discount') then
    v_max_pct := public.app_setting_num('staff_max_discount_percent', 10);
    if v_discount > round(v_expected * v_max_pct / 100, 2) + 0.01 then
      raise exception 'الخصم يتعدى الحد المسموح للكاشير (% %%) — يحتاج موافقة مدير', v_max_pct;
    end if;
  end if;
  -- مرور ثاني: إدخال الأصناف وخصم المخزون
  for v_item in select * from jsonb_array_elements(p_items)
  loop
    v_product_id := (v_item->>'product_id')::uuid;
    v_qty := (v_item->>'qty')::numeric;
    v_note := left(v_item->>'note', 300);
    select name, case when v_hall and hall_price > 0 then hall_price else price end
    into v_product_name, v_unit_price from public.products where id = v_product_id;
    select string_agg(name, '، '), coalesce(sum(price), 0)
    into v_addons_summary, v_addons_total
      from public.addons
      where id in (select (jsonb_array_elements_text(coalesce(v_item->'addon_ids', '[]'::jsonb)))::uuid);
    insert into public.sale_items (sale_id, product_id, product_name, qty, unit_price, note, addons_summary, addons_total, addon_ids)
      values (p_sale_id, v_product_id, v_product_name, v_qty, v_unit_price, v_note, v_addons_summary, coalesce(v_addons_total, 0),
    (select array_agg(x::uuid) from jsonb_array_elements_text(coalesce(v_item->'addon_ids', '[]'::jsonb)) x))
      returning id into v_new_id;
    v_new_ids := v_new_ids || v_new_id;
    update public.ingredients i
      set current_stock = i.current_stock - (pi.quantity * v_qty)
      from public.product_ingredients pi
      where pi.product_id = v_product_id and pi.ingredient_id = i.id;
    for v_addon_id in select distinct (jsonb_array_elements_text(coalesce(v_item->'addon_ids', '[]'::jsonb)))::uuid
    loop
      update public.ingredients i
        set current_stock = i.current_stock - (ai.quantity * v_qty)
        from public.addon_ingredients ai
        where ai.addon_id = v_addon_id and ai.ingredient_id = i.id;
    end loop;
  end loop;
  -- الدفعة والخصم على نفس الطلب، والمطبخ يرجع «قيد التحضير» لو كان جاهز
  update public.sales_entries
    set cash_amount = coalesce(cash_amount, 0) + coalesce(p_cash, 0),
  card_amount = coalesce(card_amount, 0) + coalesce(p_card, 0),
  delivery_amount = coalesce(delivery_amount, 0) + coalesce(p_delivery, 0),
  discount_amount = coalesce(discount_amount, 0) + v_discount,
  kitchen_status = 'قيد التحضير',
  kitchen_ready_at = null
    where id = p_sale_id;
  -- تذكرة تحضير للأقسام: الأصناف الجديدة بس (item_ids)، والقديمة ما بتنطبع
  if exists (select 1 from public.printers) then
    select coalesce(array_agg(distinct c), '{}') into v_claimed
      from public.printers p, unnest(p.categories) c
      where p.enabled and p.kind = 'station';
    for v_printer in select * from public.printers where enabled and kind = 'station' order by sort_order loop
      select array_agg(si.id) into v_ids
        from public.sale_items si
        left join public.products pr on pr.id = si.product_id
        where si.id = any(v_new_ids)
        and (
      coalesce(pr.category, '') = any(v_printer.categories)
        or (v_printer.catch_unassigned and not (coalesce(pr.category, '') = any(v_claimed)))
      );
      if v_ids is not null then
        insert into public.print_jobs (sale_id, job_type, printer_id, item_ids, is_addition)
          values (p_sale_id, 'kitchen', v_printer.id, v_ids, true);
      end if;
    end loop;
  end if;
  perform public._loyalty_apply(v_sale.customer_phone, v_sale.customer_name, 0, v_paid, floor(v_paid)::integer);
  insert into public.sale_additions (sale_id, client_ref, actor, actor_name, item_ids, items_total, paid)
    values (p_sale_id, p_client_ref, auth.uid(), (select full_name from public.profiles where id = auth.uid()),
  v_new_ids, v_expected, v_paid);
  return v_new_ids;
end;
$function$;
revoke execute on function public.add_items_to_sale(p_sale_id uuid, p_items jsonb, p_cash numeric, p_card numeric, p_delivery numeric, p_client_ref uuid) from public;
revoke execute on function public.add_items_to_sale(p_sale_id uuid, p_items jsonb, p_cash numeric, p_card numeric, p_delivery numeric, p_client_ref uuid) from anon;
CREATE OR REPLACE FUNCTION public.adjust_stock(p_kind text, p_id uuid, p_delta numeric, p_reason text DEFAULT 'adjust'::text, p_note text DEFAULT NULL::text)
RETURNS numeric
LANGUAGE plpgsql
SECURITY DEFINER
  SET search_path TO 'public'
AS $function$
declare
v_after numeric;
v_name text;
v_reason text := coalesce(nullif(trim(p_reason), ''), 'adjust');
begin
  if not public.is_admin() then
    raise exception 'تعديل المخزون للمالك والمدير فقط';
  end if;
  if p_delta is null or p_delta = 0 or abs(p_delta) > 1000000 then
    raise exception 'كمية التعديل غير صالحة';
  end if;
  if v_reason not in ('adjust', 'waste') then
    raise exception 'سبب التعديل غير صالح';
  end if;
  if p_kind = 'ingredient' then
    update public.ingredients set current_stock = current_stock + p_delta
      where id = p_id returning current_stock, name into v_after, v_name;
  elsif p_kind = 'supply' then
    update public.supplies set current_stock = current_stock + p_delta
      where id = p_id returning current_stock, name into v_after, v_name;
  else
    raise exception 'نوع الصنف غير صالح';
  end if;
  if v_name is null then
    raise exception 'الصنف غير موجود';
  end if;
  insert into public.stock_movements (item_kind, item_id, item_name, delta, stock_after, reason, note)
    values (p_kind, p_id, v_name, p_delta, v_after, v_reason, left(p_note, 300));
  return v_after;
end;
$function$;
revoke execute on function public.adjust_stock(p_kind text, p_id uuid, p_delta numeric, p_reason text, p_note text) from public;
revoke execute on function public.adjust_stock(p_kind text, p_id uuid, p_delta numeric, p_reason text, p_note text) from anon;
CREATE OR REPLACE FUNCTION public.app_setting_num(p_key text, p_default numeric)
RETURNS numeric
LANGUAGE plpgsql
STABLE SECURITY DEFINER
  SET search_path TO 'public'
AS $function$
declare v text;
begin
  if p_key = 'reset_pin' then return p_default; end if;
  select value into v from public.app_settings where key = p_key;
  if v is null or trim(v) = '' then return p_default; end if;
  return v::numeric;
exception when others then
  return p_default;
end;
$function$;
revoke execute on function public.app_setting_num(p_key text, p_default numeric) from public;
revoke execute on function public.app_setting_num(p_key text, p_default numeric) from anon;
revoke execute on function public.app_setting_num(p_key text, p_default numeric) from authenticated;
CREATE OR REPLACE FUNCTION public.assign_order_no()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
  SET search_path TO 'public'
AS $function$
declare
v_day date;
begin
  if new.order_no is null then
    -- يوم العمل يبدأ الساعة 3 الصبح (توقيت عمّان): قبل 3 بنحسبه من اليوم اللي قبله
    v_day := ((now() at time zone 'Asia/Amman') - interval '3 hours')::date;
    insert into public.daily_order_counters as c (entry_date, last_no)
      values (v_day, 1)
      on conflict (entry_date) do update set last_no = c.last_no + 1
      returning c.last_no into new.order_no;
  end if;
  return new;
end;
$function$;
revoke execute on function public.assign_order_no() from public;
revoke execute on function public.assign_order_no() from anon;
revoke execute on function public.assign_order_no() from authenticated;
CREATE OR REPLACE FUNCTION public.assign_purchase_doc_no()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
  SET search_path TO 'public'
AS $function$
begin
  if new.doc_no is null then new.doc_no := nextval('public.purchase_doc_seq'); end if;
  return new;
end;
$function$;
revoke execute on function public.assign_purchase_doc_no() from public;
revoke execute on function public.assign_purchase_doc_no() from anon;
revoke execute on function public.assign_purchase_doc_no() from authenticated;
CREATE OR REPLACE FUNCTION public.assign_sale_doc_no()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
  SET search_path TO 'public'
AS $function$
begin
  if new.doc_no is null then new.doc_no := nextval('public.sale_doc_seq'); end if;
  return new;
end;
$function$;
revoke execute on function public.assign_sale_doc_no() from public;
revoke execute on function public.assign_sale_doc_no() from anon;
revoke execute on function public.assign_sale_doc_no() from authenticated;
CREATE OR REPLACE FUNCTION public.assign_supplier_no()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
  SET search_path TO 'public'
AS $function$
begin
  if new.supplier_no is null then new.supplier_no := nextval('public.supplier_no_seq'); end if;
  return new;
end;
$function$;
revoke execute on function public.assign_supplier_no() from public;
revoke execute on function public.assign_supplier_no() from anon;
revoke execute on function public.assign_supplier_no() from authenticated;
CREATE OR REPLACE FUNCTION public.auth_role()
RETURNS text
LANGUAGE sql
STABLE SECURITY DEFINER
  SET search_path TO 'public'
AS $function$
select case
when p.role = 'waiter' then
case current_setting('olv.waiter_rpc', true)
when '1' then 'staff'
when '2' then 'manager'  -- داخل waiter_void_item بس (بعد فحص إنه صنف بحساب طاولة مفتوح)
else null
end
else p.role
end
  from public.profiles p
  where p.id = auth.uid() and p.is_active is not false
$function$;
CREATE OR REPLACE FUNCTION public.cancel_item_print()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
  SET search_path TO 'public'
AS $function$
declare
v_job record;
begin
  if new.status = 'voided' and old.status is distinct from 'voided' then
    for v_job in
    select * from public.print_jobs
      where sale_id = new.sale_id and job_type = 'kitchen' and status = 'printed'
      and printer_id is not null and new.id = any(item_ids)
    loop
      insert into public.print_jobs (sale_id, job_type, printer_id, item_ids)
        values (new.sale_id, 'cancel', v_job.printer_id, array[new.id]);
    end loop;
  end if;
  return new;
end;
$function$;
revoke execute on function public.cancel_item_print() from public;
revoke execute on function public.cancel_item_print() from anon;
revoke execute on function public.cancel_item_print() from authenticated;
CREATE OR REPLACE FUNCTION public.cancel_sale_print()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
  SET search_path TO 'public'
AS $function$
declare
v_job record;
v_ids uuid[];
begin
  if new.status = 'voided' and old.status is distinct from 'voided' then
    for v_job in
    select * from public.print_jobs
      where sale_id = new.id and job_type = 'kitchen' and status = 'printed' and printer_id is not null
    loop
      select array_agg(si.id) into v_ids
        from public.sale_items si
        where si.sale_id = new.id and si.status = 'completed' and si.id = any(v_job.item_ids);
      if v_ids is not null then
        insert into public.print_jobs (sale_id, job_type, printer_id, item_ids)
          values (new.id, 'cancel', v_job.printer_id, v_ids);
      end if;
    end loop;
  end if;
  return new;
end;
$function$;
revoke execute on function public.cancel_sale_print() from public;
revoke execute on function public.cancel_sale_print() from anon;
revoke execute on function public.cancel_sale_print() from authenticated;
CREATE OR REPLACE FUNCTION public.edit_purchase_invoice(p_invoice_id uuid, p_supplier_id uuid, p_invoice_no text, p_invoice_date date, p_paid numeric, p_notes text, p_attachment text, p_lines jsonb, p_discount_amount numeric DEFAULT 0, p_discount_pct numeric DEFAULT NULL::numeric, p_tax_rate numeric DEFAULT 0, p_tax_inclusive boolean DEFAULT false, p_tax_recoverable boolean DEFAULT true)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
  SET search_path TO 'public'
AS $function$
declare
v_old record;
v_new uuid;
begin
  if not public.is_owner() then
    raise exception 'تعديل فاتورة مشتريات لصاحب المطعم فقط';
  end if;
  select * into v_old from public.purchase_invoices where id = p_invoice_id for update;
  if v_old.id is null then raise exception 'الفاتورة غير موجودة'; end if;
  if v_old.status = 'voided' then raise exception 'هذه الفاتورة ملغاة، ما بينفع تتعدّل'; end if;
  perform public.void_purchase_invoice(p_invoice_id, 'تعديل الفاتورة');
  v_new := public.record_purchase_invoice(
  p_supplier_id, p_invoice_no, p_invoice_date, p_paid, p_notes, p_attachment, p_lines,
  p_discount_amount, p_discount_pct, p_tax_rate, p_tax_inclusive, p_tax_recoverable
  );
  update public.purchase_invoices set replaced_by = v_new where id = p_invoice_id;
  return v_new;
end;
$function$;
revoke execute on function public.edit_purchase_invoice(p_invoice_id uuid, p_supplier_id uuid, p_invoice_no text, p_invoice_date date, p_paid numeric, p_notes text, p_attachment text, p_lines jsonb, p_discount_amount numeric, p_discount_pct numeric, p_tax_rate numeric, p_tax_inclusive boolean, p_tax_recoverable boolean) from public;
revoke execute on function public.edit_purchase_invoice(p_invoice_id uuid, p_supplier_id uuid, p_invoice_no text, p_invoice_date date, p_paid numeric, p_notes text, p_attachment text, p_lines jsonb, p_discount_amount numeric, p_discount_pct numeric, p_tax_rate numeric, p_tax_inclusive boolean, p_tax_recoverable boolean) from anon;
CREATE OR REPLACE FUNCTION public.edit_sale_item(p_sale_item_id uuid, p_new_qty numeric, p_new_unit_price numeric DEFAULT NULL::numeric, p_reason text DEFAULT NULL::text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
  SET search_path TO 'public'
AS $function$
declare
v_sale_id uuid;
v_sale record;
v_item record;
v_new_price numeric;
v_old_line numeric;
v_new_line numeric;
v_delta numeric;
begin
  if not public.is_admin() then
    raise exception 'تعديل الفاتورة بعد البيع للمالك والمدير فقط';
  end if;
  if length(trim(coalesce(p_reason, ''))) < 3 then
    raise exception 'سبب التعديل مطلوب (3 أحرف على الأقل)';
  end if;
  if p_new_qty is null or p_new_qty <= 0 or p_new_qty > 1000 then
    raise exception 'الكمية لازم تكون أكبر من صفر (لحذف الصنف استخدم إلغاء الصنف)';
  end if;
  if p_new_unit_price is not null and (p_new_unit_price < 0 or p_new_unit_price > 100000) then
    raise exception 'سعر غير صالح';
  end if;
  -- القفل بنفس ترتيب void_sale_item: الطلب أول، بعدين الصنف
  select sale_id into v_sale_id from public.sale_items where id = p_sale_item_id;
  if v_sale_id is null then
    raise exception 'صنف البيع غير موجود';
  end if;
  select * into v_sale from public.sales_entries where id = v_sale_id for update;
  select * into v_item from public.sale_items where id = p_sale_item_id for update;
  if v_sale.status = 'voided' then
    raise exception 'الطلب ملغى — ما بينعدّل';
  end if;
  if v_item.status = 'voided' then
    raise exception 'الصنف ملغى — ما بينعدّل';
  end if;
  v_new_price := coalesce(p_new_unit_price, v_item.unit_price);
  if p_new_qty = v_item.qty and v_new_price = v_item.unit_price then
    raise exception 'ما في أي تغيير';
  end if;
  v_old_line := (v_item.unit_price + coalesce(v_item.addons_total, 0)) * v_item.qty;
  v_new_line := (v_new_price + coalesce(v_item.addons_total, 0)) * p_new_qty;
  v_delta := v_new_line - v_old_line;
  -- فرق المخزون: موجب = رجّع، سالب = اخصم (الدالة بتضرب بالكمية)
  if p_new_qty <> v_item.qty then
    perform public._restore_sale_item_stock(v_item.product_id, v_item.qty - p_new_qty, v_item.addon_ids);
  end if;
  -- فرق المبلغ على قناة الدفع الأكبر (الدفع المختلط بيتحمّله الأكبر)
  update public.sales_entries
    set cash_amount = case when cash_amount >= card_amount and cash_amount >= delivery_amount then greatest(cash_amount + v_delta, 0) else cash_amount end,
  card_amount = case when not (cash_amount >= card_amount and cash_amount >= delivery_amount) and card_amount >= delivery_amount then greatest(card_amount + v_delta, 0) else card_amount end,
  delivery_amount = case when not (cash_amount >= card_amount and cash_amount >= delivery_amount) and not (card_amount >= delivery_amount) then greatest(delivery_amount + v_delta, 0) else delivery_amount end
    where id = v_sale_id;
  update public.sale_items set qty = p_new_qty, unit_price = v_new_price where id = p_sale_item_id;
  perform public._loyalty_apply(v_sale.customer_phone, null, 0, v_delta, trunc(v_delta)::integer);
  insert into public.sale_edit_log (actor, actor_name, sale_id, sale_item_id, product_name, old_qty, new_qty,
  old_unit_price, new_unit_price, old_total, new_total, reason)
    values (auth.uid(), (select full_name from public.profiles where id = auth.uid()), v_sale_id, p_sale_item_id,
  v_item.product_name, v_item.qty, p_new_qty, v_item.unit_price, v_new_price, v_old_line, v_new_line,
  left(trim(p_reason), 300));
end;
$function$;
revoke execute on function public.edit_sale_item(p_sale_item_id uuid, p_new_qty numeric, p_new_unit_price numeric, p_reason text) from public;
revoke execute on function public.edit_sale_item(p_sale_item_id uuid, p_new_qty numeric, p_new_unit_price numeric, p_reason text) from anon;
CREATE OR REPLACE FUNCTION public.fan_out_print_job()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
  SET search_path TO 'public'
AS $function$
declare
v_printer record;
v_item_ids uuid[];
v_claimed text[];
v_order_type text;
begin
  if new.printer_id is not null then return new; end if;
  if not exists (select 1 from public.printers) then return new; end if;
  if exists (select 1 from public.sales_entries s where s.id = new.sale_id and s.notes like '%على حساب الموظف%') then
    delete from public.print_jobs where id = new.id;
    return new;
  end if;
  select s.order_type into v_order_type from public.sales_entries s where s.id = new.sale_id;
  if new.job_type = 'receipt' then
    insert into public.print_jobs (sale_id, job_type, printer_id, reprint_reason, reprint_no, reprint_by)
    select new.sale_id, 'receipt', p.id, new.reprint_reason, new.reprint_no, new.reprint_by
      from public.printers p where p.enabled and p.kind = 'receipt';
  else
    select coalesce(array_agg(distinct c), '{}') into v_claimed
      from public.printers p, unnest(p.categories) c
      where p.enabled and p.kind = 'station';
    for v_printer in select * from public.printers where enabled and kind = 'station' order by sort_order loop
      select array_agg(si.id) into v_item_ids
        from public.sale_items si
        left join public.products pr on pr.id = si.product_id
        where si.sale_id = new.sale_id and si.status = 'completed'
        and coalesce(pr.no_kitchen_print, false) = false
        and not (coalesce(pr.no_print_takeaway, false) and coalesce(v_order_type, '') = 'سفري')
        and (
      coalesce(pr.category, '') = any(v_printer.categories)
        or (v_printer.catch_unassigned and not (coalesce(pr.category, '') = any(v_claimed)))
      );
      if v_item_ids is not null then
        insert into public.print_jobs (sale_id, job_type, printer_id, item_ids)
          values (new.sale_id, 'kitchen', v_printer.id, v_item_ids);
      end if;
    end loop;
  end if;
  delete from public.print_jobs where id = new.id;
  return new;
end;
$function$;
revoke execute on function public.fan_out_print_job() from public;
revoke execute on function public.fan_out_print_job() from anon;
revoke execute on function public.fan_out_print_job() from authenticated;
CREATE OR REPLACE FUNCTION public.force_actor()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
  SET search_path TO 'public'
AS $function$
begin
  if auth.uid() is not null then
    if tg_table_name = 'expenses' then new.created_by := auth.uid(); end if;
    if tg_table_name = 'cash_closings' then new.closed_by := auth.uid(); end if;
  end if;
  return new;
end;
$function$;
revoke execute on function public.force_actor() from public;
revoke execute on function public.force_actor() from anon;
revoke execute on function public.force_actor() from authenticated;
CREATE OR REPLACE FUNCTION public.guard_supplier_delete()
RETURNS trigger
LANGUAGE plpgsql
  SET search_path TO 'public'
AS $function$
begin
  if exists (select 1 from public.supplier_transactions where supplier_id = old.id)
      or exists (select 1 from public.purchase_invoices where supplier_id = old.id and status = 'active') then
    raise exception 'ما بينحذف «%» لأنه إله سجل فواتير أو دفعات — الحذف بيضيّع الدين', old.name
    using errcode = 'P0001';
  end if;
  return old;
end;
$function$;
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
  SET search_path TO 'public'
AS $function$ select coalesce(public.auth_role() in ('owner', 'manager'), false) $function$;
CREATE OR REPLACE FUNCTION public.is_owner()
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
  SET search_path TO 'public'
AS $function$ select coalesce(public.auth_role() = 'owner', false) $function$;
CREATE OR REPLACE FUNCTION public.log_audit()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
  SET search_path TO 'public'
AS $function$
declare
v_ignore text[] := case when tg_nargs > 0 then string_to_array(tg_argv[0], ',') else '{}'::text[] end;
v_old jsonb := case when tg_op = 'INSERT' then null else to_jsonb(old) end;
v_new jsonb := case when tg_op = 'DELETE' then null else to_jsonb(new) end;
v_row jsonb := coalesce(v_new, v_old);
d_old jsonb;
d_new jsonb;
begin
  if tg_table_name = 'app_settings' and v_row->>'key' = 'print_bridge_heartbeat' then
    return coalesce(new, old);
  end if;
  if tg_op = 'UPDATE' then
    v_old := v_old - v_ignore;
    v_new := v_new - v_ignore;
    if v_old = v_new then return new; end if;
    select coalesce(jsonb_object_agg(k, v), '{}') into d_old
      from jsonb_each(v_old) e(k, v) where v_new->k is distinct from v;
    select coalesce(jsonb_object_agg(k, v), '{}') into d_new
      from jsonb_each(v_new) e(k, v) where v_old->k is distinct from v;
    v_old := d_old;
    v_new := d_new;
  end if;
  if tg_table_name = 'app_settings' and v_row->>'key' = 'reset_pin' then
    v_old := case when v_old is null then null else '{"value":"***"}'::jsonb end;
    v_new := case when v_new is null then null else '{"value":"***"}'::jsonb end;
  end if;
  insert into public.audit_log (actor, actor_name, table_name, op, row_id, old_data, new_data)
    values (
  auth.uid(),
  coalesce((select full_name from public.profiles where id = auth.uid()), case when auth.uid() is null then 'النظام' end),
  tg_table_name, tg_op, v_row->>'id', v_old, v_new
  );
  return coalesce(new, old);
end;
$function$;
revoke execute on function public.log_audit() from public;
revoke execute on function public.log_audit() from anon;
revoke execute on function public.log_audit() from authenticated;
CREATE OR REPLACE FUNCTION public.merge_ingredients(p_from uuid, p_into uuid, p_rate numeric DEFAULT 1)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
  SET search_path TO 'public'
AS $function$
declare
f record; t record; r record; v_moved numeric;
n_prod int := 0; n_add int := 0; n_pur int := 0;
begin
  if not public.is_owner() then raise exception 'دمج المواد لصاحب المطعم فقط'; end if;
  if p_from is null or p_into is null or p_from = p_into then raise exception 'اختر مادتين مختلفتين'; end if;
  if p_rate is null or p_rate <= 0 or p_rate > 100000 then raise exception 'معامل التحويل غير صالح'; end if;
  select * into f from public.ingredients where id = p_from for update;
  select * into t from public.ingredients where id = p_into for update;
  if f.id is null or t.id is null then raise exception 'مادة غير موجودة'; end if;
  if coalesce(f.menu_enabled, false) then raise exception 'المادة «%» عليها بطاقة منيو، فك الربط أول', f.name; end if;
  v_moved := round(coalesce(f.current_stock, 0) * p_rate, 3);
  for r in select * from public.product_ingredients where ingredient_id = p_from loop
    if exists (select 1 from public.product_ingredients where product_id = r.product_id and ingredient_id = p_into) then
      update public.product_ingredients set quantity = quantity + r.quantity * p_rate where product_id = r.product_id and ingredient_id = p_into;
      delete from public.product_ingredients where id = r.id;
    else
      update public.product_ingredients set ingredient_id = p_into, quantity = r.quantity * p_rate where id = r.id;
    end if;
    n_prod := n_prod + 1;
  end loop;
  for r in select * from public.addon_ingredients where ingredient_id = p_from loop
    if exists (select 1 from public.addon_ingredients where addon_id = r.addon_id and ingredient_id = p_into) then
      update public.addon_ingredients set quantity = quantity + r.quantity * p_rate where addon_id = r.addon_id and ingredient_id = p_into;
      delete from public.addon_ingredients where id = r.id;
    else
      update public.addon_ingredients set ingredient_id = p_into, quantity = r.quantity * p_rate where id = r.id;
    end if;
    n_add := n_add + 1;
  end loop;
  update public.purchases set ingredient_id = p_into where ingredient_id = p_from;
  get diagnostics n_pur = row_count;
  update public.purchase_order_lines set ingredient_id = p_into where ingredient_id = p_from;
  delete from public.supplier_items s where s.ingredient_id = p_from
    and exists (select 1 from public.supplier_items x where x.supplier_id = s.supplier_id and x.ingredient_id = p_into);
  update public.supplier_items set ingredient_id = p_into where ingredient_id = p_from;
  update public.item_barcodes set item_id = p_into where item_kind = 'ingredient' and item_id = p_from;
  update public.stock_movements set item_id = p_into, item_name = t.name where item_kind = 'ingredient' and item_id = p_from;
  update public.ingredients set
  current_stock = coalesce(current_stock, 0) + v_moved,
  unit_price = case when coalesce(unit_price, 0) > 0 then unit_price when coalesce(f.unit_price, 0) > 0 then f.unit_price / p_rate else unit_price end,
  low_stock_threshold = greatest(coalesce(low_stock_threshold, 0), round(coalesce(f.low_stock_threshold, 0) * p_rate, 3))
    where id = p_into;
  insert into public.stock_movements (item_kind, item_id, item_name, delta, stock_after, reason, note)
  select 'ingredient', p_into, t.name, v_moved, current_stock, 'adjust', left('دمج «' || f.name || '» بهالمادة', 300)
    from public.ingredients where id = p_into;
  delete from public.ingredients where id = p_from;
  return jsonb_build_object('from', f.name, 'into', t.name, 'stock_moved', v_moved, 'recipes', n_prod + n_add, 'purchases', n_pur);
end $function$;
revoke execute on function public.merge_ingredients(p_from uuid, p_into uuid, p_rate numeric) from public;
revoke execute on function public.merge_ingredients(p_from uuid, p_into uuid, p_rate numeric) from anon;
CREATE OR REPLACE FUNCTION public.merge_sales(p_target uuid, p_sources uuid[])
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
  SET search_path TO 'public'
AS $function$
declare
v_role text := public.auth_role();
v_hours numeric;
v_t record;
v_s record;
v_n int := 0;
v_ids uuid[] := '{}';
v_labels text[] := '{}';
v_moved numeric := 0;
v_cash numeric; v_card numeric; v_del numeric; v_disc numeric; v_recv numeric; v_chg numeric;
v_notes text;
v_ready boolean;
v_sum numeric;
begin
  if v_role is null then
    raise exception 'غير مصرّح — سجّل دخول بحساب فعّال';
  end if;
  if p_sources is null or coalesce(array_length(p_sources, 1), 0) = 0 then
    raise exception 'اختر طلب واحد على الأقل للدمج';
  end if;
  if p_target = any(p_sources) then
    raise exception 'ما بينفع تدمج الطلب مع نفسه';
  end if;
  -- قفل ثابت الترتيب (الهدف ثم المصادر) لمنع التعارض لو تنفّذ دمجين بنفس الوقت
  select * into v_t from public.sales_entries where id = p_target for update;
  if v_t.id is null then raise exception 'الطلب الهدف غير موجود'; end if;
  perform 1 from public.sales_entries where id = any(p_sources) order by id for update;
  v_cash := coalesce(v_t.cash_amount, 0); v_card := coalesce(v_t.card_amount, 0);
  v_del := coalesce(v_t.delivery_amount, 0); v_disc := coalesce(v_t.discount_amount, 0);
  v_recv := v_t.cash_received; v_chg := v_t.change_due; v_notes := v_t.notes;
  v_ready := coalesce(v_t.kitchen_status, '') = 'جاهز';
  for v_s in select * from public.sales_entries where id = any(p_sources) order by created_at
  loop
    if v_s.status = 'voided' then
      raise exception 'في طلب ملغى بين المختارين — ما بينفع دمجه';
    end if;
    v_n := v_n + 1;
    v_ids := v_ids || v_s.id;
    v_labels := v_labels || (coalesce(v_s.doc_no::text, '') || '/' || coalesce(v_s.order_no::text, ''));
    v_cash := v_cash + coalesce(v_s.cash_amount, 0);
    v_card := v_card + coalesce(v_s.card_amount, 0);
    v_del := v_del + coalesce(v_s.delivery_amount, 0);
    v_disc := v_disc + coalesce(v_s.discount_amount, 0);
    if v_s.cash_received is not null then v_recv := coalesce(v_recv, 0) + v_s.cash_received; end if;
    if v_s.change_due is not null then v_chg := coalesce(v_chg, 0) + v_s.change_due; end if;
    if nullif(btrim(coalesce(v_s.notes, '')), '') is not null and v_s.notes is distinct from v_notes then
      v_notes := concat_ws(' | ', nullif(v_notes, ''), v_s.notes);
    end if;
    v_ready := v_ready and coalesce(v_s.kitchen_status, '') = 'جاهز';
    if v_role = 'staff' and not (coalesce(v_t.tab_open, false) and coalesce(v_s.tab_open, false)) then
      v_hours := public.app_setting_num('staff_reprint_hours', 24);
      if v_s.created_by is distinct from auth.uid() then
        raise exception 'الكاشير بيدمج طلباته هو بس — بلّغ المدير';
      end if;
      if now() - v_s.created_at > v_hours * interval '1 hour' then
        raise exception 'مرّت أكتر من % ساعة على أحد الطلبات — بلّغ المدير', v_hours;
      end if;
    end if;
    select coalesce(sum((unit_price + coalesce(addons_total, 0)) * qty), 0) into v_sum
      from public.sale_items where sale_id = v_s.id and coalesce(status, '') <> 'voided';
    v_moved := v_moved + v_sum;
  end loop;
  if v_n <> array_length(p_sources, 1) then
    raise exception 'في طلب غير موجود بين المختارين';
  end if;
  if v_role = 'staff' and not coalesce(v_t.tab_open, false) and v_t.created_by is distinct from auth.uid() then
    raise exception 'الكاشير بيدمج طلباته هو بس — بلّغ المدير';
  end if;
  if v_t.status = 'voided' then raise exception 'الطلب الهدف ملغى'; end if;
  -- نقل الأصناف والسجلات (الأصناف بتحتفظ بمعرّفها فتذاكر المطبخ القديمة بتضل صالحة)
  update public.sale_items set sale_id = p_target where sale_id = any(p_sources);
  update public.print_jobs set sale_id = p_target where sale_id = any(p_sources);
  update public.receipt_reprints set sale_id = p_target where sale_id = any(p_sources);
  update public.sale_edit_log set sale_id = p_target where sale_id = any(p_sources);
  update public.sale_additions set sale_id = p_target where sale_id = any(p_sources);
  update public.sales_entries
    set cash_amount = v_cash, card_amount = v_card, delivery_amount = v_del,
  discount_amount = v_disc, cash_received = v_recv, change_due = v_chg, notes = v_notes,
  customer_phone = coalesce(customer_phone, (select customer_phone from public.sales_entries where id = any(p_sources) and customer_phone is not null limit 1)),
  customer_name = coalesce(customer_name, (select customer_name from public.sales_entries where id = any(p_sources) and customer_name is not null limit 1)),
  table_number = coalesce(table_number, (select table_number from public.sales_entries where id = any(p_sources) and table_number is not null limit 1)),
  kitchen_status = case when v_ready then 'جاهز' else 'قيد التحضير' end,
  kitchen_ready_at = case when v_ready then kitchen_ready_at else null end
    where id = p_target;
  -- السجل أولًا (مرتبط بالهدف) ثم حذف الطلبات الفاضية
  insert into public.sale_merges (target_id, actor, actor_name, source_ids, source_labels, moved_total)
    values (p_target, auth.uid(), (select full_name from public.profiles where id = auth.uid()), v_ids, v_labels, v_moved);
  delete from public.sales_entries where id = any(p_sources);
  return v_n;
end;
$function$;
revoke execute on function public.merge_sales(p_target uuid, p_sources uuid[]) from public;
revoke execute on function public.merge_sales(p_target uuid, p_sources uuid[]) from anon;
CREATE OR REPLACE FUNCTION public.merge_supplies(p_from uuid, p_into uuid, p_rate numeric DEFAULT 1)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
  SET search_path TO 'public'
AS $function$
declare
f record; t record; v_moved numeric; n_prod int := 0; n_pur int := 0;
begin
  if not public.is_owner() then raise exception 'دمج المستلزمات لصاحب المطعم فقط'; end if;
  if p_from is null or p_into is null or p_from = p_into then raise exception 'اختر مستلزمين مختلفين'; end if;
  if p_rate is null or p_rate <= 0 or p_rate > 100000 then raise exception 'معامل التحويل غير صالح'; end if;
  select * into f from public.supplies where id = p_from for update;
  select * into t from public.supplies where id = p_into for update;
  if f.id is null or t.id is null then raise exception 'مستلزم غير موجود'; end if;
  v_moved := round(coalesce(f.current_stock, 0) * p_rate, 3);
  update public.products set cup_supply_id = p_into where cup_supply_id = p_from;
  get diagnostics n_prod = row_count;
  update public.purchases set supply_id = p_into where supply_id = p_from;
  get diagnostics n_pur = row_count;
  update public.purchase_order_lines set supply_id = p_into where supply_id = p_from;
  delete from public.supplier_items s where s.supply_id = p_from
    and exists (select 1 from public.supplier_items x where x.supplier_id = s.supplier_id and x.supply_id = p_into);
  update public.supplier_items set supply_id = p_into where supply_id = p_from;
  update public.item_barcodes set item_id = p_into where item_kind = 'supply' and item_id = p_from;
  update public.stock_movements set item_id = p_into, item_name = t.name where item_kind = 'supply' and item_id = p_from;
  update public.supplies set
  current_stock = coalesce(current_stock, 0) + v_moved,
  unit_price = case when coalesce(unit_price, 0) > 0 then unit_price when coalesce(f.unit_price, 0) > 0 then f.unit_price / p_rate else unit_price end,
  low_stock_threshold = greatest(coalesce(low_stock_threshold, 0), round(coalesce(f.low_stock_threshold, 0) * p_rate, 3))
    where id = p_into;
  insert into public.stock_movements (item_kind, item_id, item_name, delta, stock_after, reason, note)
  select 'supply', p_into, t.name, v_moved, current_stock, 'adjust', left('دمج «' || f.name || '» بهالمستلزم', 300)
    from public.supplies where id = p_into;
  delete from public.supplies where id = p_from;
  return jsonb_build_object('from', f.name, 'into', t.name, 'stock_moved', v_moved, 'recipes', n_prod, 'purchases', n_pur);
end $function$;
revoke execute on function public.merge_supplies(p_from uuid, p_into uuid, p_rate numeric) from public;
revoke execute on function public.merge_supplies(p_from uuid, p_into uuid, p_rate numeric) from anon;
CREATE OR REPLACE FUNCTION public.move_table_tab(p_from text, p_to text)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
  SET search_path TO 'public'
AS $function$
declare
v_from text := btrim(coalesce(p_from, ''));
v_to text := btrim(coalesce(p_to, ''));
v_n int;
begin
  if public.auth_role() is null then
    raise exception 'غير مصرّح — سجّل دخول بحساب فعّال';
  end if;
  if v_from = '' or v_to = '' then
    raise exception 'اختار الطاولة';
  end if;
  if lower(v_from) = lower(v_to) then
    raise exception 'الطاولة هي نفسها';
  end if;
  if not exists (select 1 from public.restaurant_tables where lower(btrim(table_number)) = lower(v_to)) then
    raise exception 'طاولة % مش بقائمة الطاولات', v_to;
  end if;
  perform 1 from public.sales_entries
    where tab_open and status = 'completed' and lower(btrim(table_number)) = lower(v_from)
    order by id for update;
  update public.sales_entries
    set table_number = v_to
    where tab_open and status = 'completed' and lower(btrim(table_number)) = lower(v_from);
  get diagnostics v_n = row_count;
  if v_n = 0 then
    raise exception 'ما في حساب مفتوح على طاولة %، حدّث الصفحة', v_from;
  end if;
  -- الطاولة القديمة بتصير «بدها ترتيب»
  insert into public.table_occupancy (table_number, is_occupied, freed_at)
    values (v_from, false, now())
    on conflict (table_number) do update set is_occupied = false, freed_at = now();
  return v_n;
end;
$function$;
revoke execute on function public.move_table_tab(p_from text, p_to text) from public;
revoke execute on function public.move_table_tab(p_from text, p_to text) from anon;
CREATE OR REPLACE FUNCTION public.normalize_phone(p text)
RETURNS text
LANGUAGE plpgsql
IMMUTABLE
  SET search_path TO 'public'
AS $function$
declare
d text := regexp_replace(coalesce(p, ''), '[^0-9]', '', 'g');
begin
  if d = '' then
    return null;
  end if;
  if d like '00962%' then
    d := '0' || substr(d, 6);
  elsif d like '962%' and length(d) = 12 then
    d := '0' || substr(d, 4);
  elsif length(d) = 9 and d like '7%' then
    d := '0' || d;
  end if;
  return d;
end;
$function$;
CREATE OR REPLACE FUNCTION public.olv_business_day(p_ts timestamp with time zone DEFAULT now())
RETURNS date
LANGUAGE sql
IMMUTABLE
  SET search_path TO 'pg_catalog', 'public'
AS $function$ select ((p_ts at time zone 'Asia/Amman') - interval '3 hours')::date $function$;
CREATE OR REPLACE FUNCTION public.place_table_order(p_entry_date date, p_total numeric, p_notes text, p_items jsonb, p_client_ref uuid, p_table_number text, p_customer_phone text DEFAULT NULL::text, p_customer_name text DEFAULT NULL::text)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
  SET search_path TO 'public'
AS $function$
declare
v_role text := public.auth_role();
v_table text := btrim(coalesce(p_table_number, ''));
v_sale public.sales_entries%rowtype;
v_id uuid;
v_item jsonb;
v_unit numeric;
v_addons numeric;
v_expected numeric := 0;
v_hall boolean;
begin
  if v_role is null then
    raise exception 'غير مصرّح — سجّل دخول بحساب فعّال';
  end if;
  if v_table = '' then
    raise exception 'رقم الطاولة ناقص';
  end if;
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'الطلب فاضي';
  end if;
  -- طلبين لنفس الطاولة بنفس اللحظة ما لازم يفتحوا حسابين
  perform pg_advisory_xact_lock(hashtextextended('tab:' || lower(v_table), 0));
  -- إعادة إرسال نفس الطلب: منرجّع الحساب اللي انحسب عليه أول مرة
  if p_client_ref is not null then
    select id into v_id from public.sales_entries where client_ref = p_client_ref;
    if v_id is not null then return v_id; end if;
    select sale_id into v_id from public.sale_additions where client_ref = p_client_ref;
    if v_id is not null then return v_id; end if;
  end if;
  select * into v_sale from public.sales_entries
    where tab_open and status = 'completed' and lower(btrim(table_number)) = lower(v_table)
    order by created_at limit 1 for update;
  if v_sale.id is null then
    -- حساب جديد: record_sale بتحسب وبتطبع للأقسام، وبعدين بنرجّع الدفع صفر ونعلّم الحساب مفتوح
    v_id := public.record_sale(
    p_entry_date, p_total, 0, 0, p_notes, p_items, p_client_ref,
    'صالة', null, null, v_table, p_customer_phone, p_customer_name
    );
    update public.sales_entries
      set cash_amount = 0, card_amount = 0, delivery_amount = 0, discount_amount = 0,
    cash_received = null, change_due = null, tab_open = true
      where id = v_id and created_at = now();
    -- الفاتورة بتنطبع عند الحساب مو عند الفتح
    delete from public.print_jobs
      where sale_id = v_id and job_type = 'receipt' and created_at = now();
    return v_id;
  end if;
  -- حساب موجود: نضيف الأصناف الجديدة. add_items_to_sale بتحسب الفرق «خصم» لو الدفع أقل،
  -- فبنعطيها قيمة الأصناف كاملة كدفعة وبعدين بنرجّع أرقام الدفع لما كانت عليه (صفر)
  v_hall := (btrim(coalesce(v_sale.order_type, '')) = 'صالة');
  for v_item in select * from jsonb_array_elements(p_items)
  loop
    select case when v_hall and hall_price > 0 then hall_price else price end into v_unit
      from public.products where id = (v_item->>'product_id')::uuid;
    if not found then raise exception 'صنف غير موجود بقائمة المنتجات'; end if;
    select coalesce(sum(price), 0) into v_addons
      from public.addons
      where id in (select (jsonb_array_elements_text(coalesce(v_item->'addon_ids', '[]'::jsonb)))::uuid);
    v_expected := v_expected + (coalesce(v_unit, 0) + v_addons) * (v_item->>'qty')::numeric;
  end loop;
  perform public.add_items_to_sale(v_sale.id, p_items, v_expected, 0, 0, p_client_ref);
  update public.sales_entries
    set cash_amount = v_sale.cash_amount, card_amount = v_sale.card_amount,
  delivery_amount = v_sale.delivery_amount, discount_amount = v_sale.discount_amount
    where id = v_sale.id;
  return v_sale.id;
end;
$function$;
revoke execute on function public.place_table_order(p_entry_date date, p_total numeric, p_notes text, p_items jsonb, p_client_ref uuid, p_table_number text, p_customer_phone text, p_customer_name text) from public;
revoke execute on function public.place_table_order(p_entry_date date, p_total numeric, p_notes text, p_items jsonb, p_client_ref uuid, p_table_number text, p_customer_phone text, p_customer_name text) from anon;
CREATE OR REPLACE FUNCTION public.protect_profile_privileges()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
  SET search_path TO 'public'
AS $function$
declare
caller_role text;
begin
  if auth.uid() is null then
    return new;
  end if;
  select role into caller_role from public.profiles where id = auth.uid();
  if caller_role in ('owner', 'manager') then
    if caller_role = 'manager' and (
      new.role is distinct from old.role or old.role = 'owner'
      ) then
      raise exception 'تعديل الأدوار وحسابات المالك لصاحب المطعم فقط';
    end if;
    return new;
  end if;
  if new.role is distinct from old.role
      or new.hourly_wage is distinct from old.hourly_wage
      or new.is_active is distinct from old.is_active
      or new.full_name is distinct from old.full_name
      or new.device_user_id is distinct from old.device_user_id then
    raise exception 'غير مسموح تعديل الدور أو الأجر أو الاسم أو رقم البصمة — راجع مديرك';
  end if;
  return new;
end;
$function$;
revoke execute on function public.protect_profile_privileges() from public;
revoke execute on function public.protect_profile_privileges() from anon;
revoke execute on function public.protect_profile_privileges() from authenticated;
CREATE OR REPLACE FUNCTION public.record_purchase_invoice(p_supplier_id uuid, p_invoice_no text, p_invoice_date date, p_paid numeric, p_notes text, p_attachment text, p_lines jsonb, p_discount_amount numeric DEFAULT 0, p_discount_pct numeric DEFAULT NULL::numeric, p_tax_rate numeric DEFAULT 0, p_tax_inclusive boolean DEFAULT false, p_tax_recoverable boolean DEFAULT true)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
  SET search_path TO 'public'
AS $function$
declare
v_line jsonb;
v_ing uuid;
v_sup uuid;
v_qty numeric;
v_price numeric;
v_name text;
v_unit text;
v_subtotal numeric := 0;
v_discount numeric := 0;
v_net numeric;
v_rate numeric := coalesce(p_tax_rate, 0);
v_tax numeric := 0;
v_total numeric;
v_paid numeric := coalesce(p_paid, 0);
v_type text;
v_inv uuid;
v_no text := nullif(btrim(coalesce(p_invoice_no, '')), '');
v_supplier_name text;
v_category uuid;
v_expense uuid;
v_share numeric;
v_cost numeric;
v_lr numeric;
v_lraw numeric;
v_tax_raw numeric := 0;
v_desc text;
begin
  if not public.is_admin() then
    raise exception 'فواتير المشتريات للمالك والمدير فقط';
  end if;
  if jsonb_typeof(p_lines) is distinct from 'array' or jsonb_array_length(p_lines) = 0 then
    raise exception 'الفاتورة فاضية — أضف صنف واحد على الأقل';
  end if;
  if jsonb_array_length(p_lines) > 150 then
    raise exception 'عدد الأصناف كبير زيادة بالفاتورة الواحدة';
  end if;
  if p_invoice_date is null or p_invoice_date > current_date + 1 or p_invoice_date < current_date - 400 then
    raise exception 'تاريخ الفاتورة غير منطقي';
  end if;
  if v_rate < 0 or v_rate > 100 then
    raise exception 'نسبة الضريبة لازم تكون بين 0 و100';
  end if;
  if p_discount_pct is not null and (p_discount_pct < 0 or p_discount_pct > 100) then
    raise exception 'نسبة الخصم لازم تكون بين 0 و100';
  end if;
  if coalesce(p_discount_amount, 0) < 0 then
    raise exception 'مبلغ الخصم غير صالح';
  end if;
  for v_line in select * from jsonb_array_elements(p_lines) loop
    v_ing := nullif(v_line->>'ingredient_id', '')::uuid;
    v_sup := nullif(v_line->>'supply_id', '')::uuid;
    v_qty := (v_line->>'qty')::numeric;
    v_price := (v_line->>'unit_price')::numeric;
    if (v_ing is null) = (v_sup is null) then
      raise exception 'كل سطر لازم يكون مادة خام أو مستلزم (واحد بس)';
    end if;
    if v_qty is null or v_qty <= 0 or v_qty > 1000000 then
      raise exception 'كمية غير صالحة بأحد الأصناف';
    end if;
    if v_price is null or v_price < 0 or v_price > 1000000 then
      raise exception 'سعر غير صالح بأحد الأصناف';
    end if;
    v_lraw := nullif(v_line->>'tax_rate', '')::numeric;
    if v_lraw is not null and (v_lraw < 0 or v_lraw > 100) then
      raise exception 'نسبة الضريبة لازم تكون بين 0 و100';
    end if;
    v_subtotal := v_subtotal + round(v_qty * v_price, 2);
  end loop;
  if p_discount_pct is not null and p_discount_pct > 0 then
    v_discount := round(v_subtotal * p_discount_pct / 100, 2);
  else
    v_discount := least(coalesce(p_discount_amount, 0), v_subtotal);
  end if;
  v_net := v_subtotal - v_discount;
  for v_line in select * from jsonb_array_elements(p_lines) loop
    v_lr := coalesce(nullif(v_line->>'tax_rate', '')::numeric, v_rate);
    v_cost := round((v_line->>'qty')::numeric * (v_line->>'unit_price')::numeric, 2)
    * case when v_subtotal > 0 then v_net / v_subtotal else 1 end;
    if coalesce(p_tax_inclusive, false) then
      v_tax_raw := v_tax_raw + (v_cost - v_cost / (1 + v_lr / 100));
    else
      v_tax_raw := v_tax_raw + (v_cost * v_lr / 100);
    end if;
  end loop;
  v_tax := round(v_tax_raw, 2);
  v_total := case when coalesce(p_tax_inclusive, false) then v_net else v_net + v_tax end;
  if v_paid < 0 or v_paid > v_total + 0.004 then
    raise exception 'المبلغ المدفوع لازم يكون بين 0 وإجمالي الفاتورة المستحق (%)', v_total;
  end if;
  v_paid := least(v_paid, v_total);
  v_type := case when v_paid >= v_total then 'cash' when v_paid <= 0 then 'credit' else 'partial' end;
  if v_type <> 'cash' and p_supplier_id is null then
    raise exception 'الدفع الآجل أو الجزئي لازم يكون معه مورّد';
  end if;
  if p_supplier_id is not null then
    select name into v_supplier_name from public.suppliers where id = p_supplier_id;
    if v_supplier_name is null then raise exception 'المورّد غير موجود'; end if;
  end if;
  begin
    insert into public.purchase_invoices (
    supplier_id, invoice_no, invoice_date, total_amount, paid_amount, payment_type,
    notes, attachment_path, created_by,
    subtotal_amount, discount_amount, discount_pct, tax_rate, tax_amount, tax_inclusive, tax_recoverable
    ) values (
    p_supplier_id, v_no, p_invoice_date, v_total, v_paid, v_type,
    left(p_notes, 500), left(p_attachment, 300), auth.uid(),
    v_subtotal, v_discount, case when p_discount_pct > 0 then p_discount_pct end,
    v_rate, v_tax, coalesce(p_tax_inclusive, false), coalesce(p_tax_recoverable, true)
    ) returning id into v_inv;
  exception when unique_violation then
    raise exception 'فاتورة بنفس الرقم (%) مسجّلة قبل لهذا المورّد', v_no;
  end;
  v_share := case when v_subtotal > 0 then v_net / v_subtotal else 1 end;
  for v_line in select * from jsonb_array_elements(p_lines) loop
    v_ing := nullif(v_line->>'ingredient_id', '')::uuid;
    v_sup := nullif(v_line->>'supply_id', '')::uuid;
    v_qty := (v_line->>'qty')::numeric;
    v_price := (v_line->>'unit_price')::numeric;
    v_lraw := nullif(v_line->>'tax_rate', '')::numeric;
    v_lr := coalesce(v_lraw, v_rate);
    v_cost := v_price * v_share;
    if coalesce(p_tax_inclusive, false) then
      if coalesce(p_tax_recoverable, true) then v_cost := v_cost / (1 + v_lr / 100); end if;
    else
      if not coalesce(p_tax_recoverable, true) then v_cost := v_cost * (1 + v_lr / 100); end if;
    end if;
    v_cost := round(v_cost, 5);
    if v_ing is not null then
      select name, unit into v_name, v_unit from public.ingredients where id = v_ing;
      if v_name is null then raise exception 'مادة خام غير موجودة'; end if;
      update public.ingredients
        set current_stock = current_stock + v_qty, unit_price = case when v_cost > 0 then v_cost else unit_price end
        where id = v_ing;
    else
      select name, unit into v_name, v_unit from public.supplies where id = v_sup;
      if v_name is null then raise exception 'مستلزم غير موجود'; end if;
      update public.supplies
        set current_stock = current_stock + v_qty, unit_price = case when v_cost > 0 then v_cost else unit_price end
        where id = v_sup;
    end if;
    insert into public.purchases (
    ingredient_id, supply_id, item_name, unit, quantity, unit_price, list_price,
    supplier_id, purchase_date, notes, created_by, invoice_id, line_tax_rate
    ) values (
    v_ing, v_sup, v_name, v_unit, v_qty, v_cost, v_price,
    p_supplier_id, p_invoice_date, left(p_notes, 500), auth.uid(), v_inv, v_lraw
    );
  end loop;
  v_desc := 'فاتورة مشتريات' || coalesce(' #' || v_no, '') || coalesce(' — ' || v_supplier_name, '')
  || case when v_discount > 0 then ' (خصم ' || v_discount || ')' else '' end
  || case when v_tax > 0 then ' (ضريبة ' || v_tax || ')' else '' end
  || case v_type when 'credit' then ' (آجل)' when 'partial' then ' (دفع جزئي)' else '' end;
  select id into v_category from public.expense_categories where name = 'مشتريات ومخزون' limit 1;
  insert into public.expenses (expense_date, category_id, amount, description, created_by)
    values (p_invoice_date, v_category, v_total, v_desc, auth.uid())
    returning id into v_expense;
  update public.purchase_invoices set expense_id = v_expense where id = v_inv;
  if p_supplier_id is not null and v_total > 0 then
    insert into public.supplier_transactions (supplier_id, type, amount, description, transaction_date, created_by, invoice_id)
      values (p_supplier_id, 'invoice', v_total, 'فاتورة مشتريات' || coalesce(' #' || v_no, ''), p_invoice_date, auth.uid(), v_inv);
    if v_paid > 0 then
      insert into public.supplier_transactions (supplier_id, type, amount, description, transaction_date, created_by, invoice_id)
        values (p_supplier_id, 'payment', v_paid, 'دفعة عند الفاتورة' || coalesce(' #' || v_no, ''), p_invoice_date, auth.uid(), v_inv);
    end if;
  end if;
  return v_inv;
end;
$function$;
revoke execute on function public.record_purchase_invoice(p_supplier_id uuid, p_invoice_no text, p_invoice_date date, p_paid numeric, p_notes text, p_attachment text, p_lines jsonb, p_discount_amount numeric, p_discount_pct numeric, p_tax_rate numeric, p_tax_inclusive boolean, p_tax_recoverable boolean) from public;
revoke execute on function public.record_purchase_invoice(p_supplier_id uuid, p_invoice_no text, p_invoice_date date, p_paid numeric, p_notes text, p_attachment text, p_lines jsonb, p_discount_amount numeric, p_discount_pct numeric, p_tax_rate numeric, p_tax_inclusive boolean, p_tax_recoverable boolean) from anon;
CREATE OR REPLACE FUNCTION public.record_sale(p_entry_date date, p_cash numeric, p_card numeric, p_delivery numeric, p_notes text, p_items jsonb, p_client_ref uuid, p_order_type text DEFAULT NULL::text, p_cash_received numeric DEFAULT NULL::numeric, p_change_due numeric DEFAULT NULL::numeric, p_table_number text DEFAULT NULL::text, p_customer_phone text DEFAULT NULL::text, p_customer_name text DEFAULT NULL::text)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
  SET search_path TO 'public'
AS $function$
declare
v_role text := public.auth_role();
v_sale_id uuid;
v_item jsonb;
v_addon_id uuid;
v_product_id uuid;
v_qty numeric;
v_product_name text;
v_unit_price numeric;
v_note text;
v_addons_summary text;
v_addons_total numeric;
v_addons_found int;
v_addons_wanted int;
v_total numeric;
v_expected numeric := 0;
v_paid numeric;
v_discount numeric;
v_max_pct numeric;
v_change numeric;
v_hall boolean := (btrim(coalesce(p_order_type, '')) = 'صالة');
begin
  if v_role is null then
    raise exception 'غير مصرّح — سجّل دخول بحساب فعّال';
  end if;
  if p_client_ref is not null then
    perform pg_advisory_xact_lock(hashtextextended(p_client_ref::text, 0));
    select id into v_sale_id from public.sales_entries where client_ref = p_client_ref;
    if v_sale_id is not null then
      return v_sale_id;
    end if;
  end if;
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'الطلب فاضي';
  end if;
  if coalesce(p_cash, 0) < 0 or coalesce(p_card, 0) < 0 or coalesce(p_delivery, 0) < 0 then
    raise exception 'مبلغ غير صالح';
  end if;
  if v_role = 'staff' and (
    p_entry_date is null or p_entry_date < current_date - 2 or p_entry_date > current_date + 1
    ) then
    raise exception 'تاريخ البيع خارج المسموح للكاشير';
  end if;
  for v_item in select * from jsonb_array_elements(p_items)
  loop
    v_product_id := (v_item->>'product_id')::uuid;
    v_qty := (v_item->>'qty')::numeric;
    if v_qty is null or v_qty <= 0 or v_qty > 200 then
      raise exception 'كمية غير صالحة';
    end if;
    select case when v_hall and hall_price > 0 then hall_price else price end into v_unit_price
      from public.products where id = v_product_id;
    if not found then
      raise exception 'صنف غير موجود بقائمة المنتجات';
    end if;
    select coalesce(sum(price), 0), count(*) into v_addons_total, v_addons_found
      from public.addons
      where id in (select (jsonb_array_elements_text(coalesce(v_item->'addon_ids', '[]'::jsonb)))::uuid);
    select count(distinct x) into v_addons_wanted
      from jsonb_array_elements_text(coalesce(v_item->'addon_ids', '[]'::jsonb)) x;
    if v_addons_found <> v_addons_wanted then
      raise exception 'إضافة غير موجودة';
    end if;
    v_expected := v_expected + (coalesce(v_unit_price, 0) + v_addons_total) * v_qty;
  end loop;
  v_paid := coalesce(p_cash, 0) + coalesce(p_card, 0) + coalesce(p_delivery, 0);
  if v_paid > v_expected * 2 + 0.01 then
    raise exception 'المبلغ المدفوع (%) أكبر بكثير من قيمة الطلب (%) — تأكد من المبلغ', round(v_paid, 2), round(v_expected, 2);
  end if;
  v_discount := greatest(round(v_expected - v_paid, 2), 0);
  if v_discount < 0.02 then v_discount := 0; end if;
  if v_discount > 0 and v_role = 'staff' and not public._consume_approval('discount') then
    v_max_pct := public.app_setting_num('staff_max_discount_percent', 10);
    if v_discount > round(v_expected * v_max_pct / 100, 2) + 0.01 then
      raise exception 'الخصم يتعدى الحد المسموح للكاشير (% %%) — يحتاج موافقة مدير', v_max_pct;
    end if;
  end if;
  v_change := case
  when p_cash_received is not null and coalesce(p_cash, 0) > 0 then greatest(p_cash_received - p_cash, 0)
else p_change_due
end;
insert into public.sales_entries (
entry_date, cash_amount, card_amount, delivery_amount, notes, order_type,
cash_received, change_due, table_number, customer_phone, customer_name, created_by,
discount_amount, client_ref
)
  values (
p_entry_date, p_cash, p_card, p_delivery, left(p_notes, 1000), left(p_order_type, 60),
p_cash_received, v_change, left(p_table_number, 30), left(p_customer_phone, 30),
left(p_customer_name, 120), auth.uid(), v_discount, p_client_ref
)
  returning id into v_sale_id;
for v_item in select * from jsonb_array_elements(p_items)
loop
  v_product_id := (v_item->>'product_id')::uuid;
  v_qty := (v_item->>'qty')::numeric;
  v_note := left(v_item->>'note', 300);
  select name, case when v_hall and hall_price > 0 then hall_price else price end
  into v_product_name, v_unit_price from public.products where id = v_product_id;
  select string_agg(name, '، '), coalesce(sum(price), 0)
  into v_addons_summary, v_addons_total
    from public.addons
    where id in (
  select (jsonb_array_elements_text(coalesce(v_item->'addon_ids', '[]'::jsonb)))::uuid
  );
  insert into public.sale_items (sale_id, product_id, product_name, qty, unit_price, note, addons_summary, addons_total, addon_ids)
    values (v_sale_id, v_product_id, v_product_name, v_qty, v_unit_price, v_note, v_addons_summary, coalesce(v_addons_total, 0),
  (select array_agg(x::uuid) from jsonb_array_elements_text(coalesce(v_item->'addon_ids', '[]'::jsonb)) x));
  update public.ingredients i
    set current_stock = i.current_stock - (pi.quantity * v_qty)
    from public.product_ingredients pi
    where pi.product_id = v_product_id and pi.ingredient_id = i.id;
  for v_addon_id in select distinct (jsonb_array_elements_text(coalesce(v_item->'addon_ids', '[]'::jsonb)))::uuid
  loop
    update public.ingredients i
      set current_stock = i.current_stock - (ai.quantity * v_qty)
      from public.addon_ingredients ai
      where ai.addon_id = v_addon_id and ai.ingredient_id = i.id;
  end loop;
end loop;
insert into public.print_jobs (sale_id, job_type)
  values (v_sale_id, 'kitchen'), (v_sale_id, 'receipt');
v_total := v_paid;
perform public._loyalty_apply(p_customer_phone, p_customer_name, 1, v_total, floor(v_total)::integer);
return v_sale_id;
end;
$function$;
revoke execute on function public.record_sale(p_entry_date date, p_cash numeric, p_card numeric, p_delivery numeric, p_notes text, p_items jsonb, p_client_ref uuid, p_order_type text, p_cash_received numeric, p_change_due numeric, p_table_number text, p_customer_phone text, p_customer_name text) from public;
revoke execute on function public.record_sale(p_entry_date date, p_cash numeric, p_card numeric, p_delivery numeric, p_notes text, p_items jsonb, p_client_ref uuid, p_order_type text, p_cash_received numeric, p_change_due numeric, p_table_number text, p_customer_phone text, p_customer_name text) from anon;
CREATE OR REPLACE FUNCTION public.record_sale(p_entry_date date, p_cash numeric, p_card numeric, p_delivery numeric, p_notes text, p_items jsonb, p_order_type text DEFAULT NULL::text, p_cash_received numeric DEFAULT NULL::numeric, p_change_due numeric DEFAULT NULL::numeric, p_table_number text DEFAULT NULL::text, p_customer_phone text DEFAULT NULL::text, p_customer_name text DEFAULT NULL::text)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
  SET search_path TO 'public'
AS $function$
begin
  return public.record_sale(
  p_entry_date, p_cash, p_card, p_delivery, p_notes, p_items, null::uuid,
  p_order_type, p_cash_received, p_change_due, p_table_number, p_customer_phone, p_customer_name
  );
end;
$function$;
revoke execute on function public.record_sale(p_entry_date date, p_cash numeric, p_card numeric, p_delivery numeric, p_notes text, p_items jsonb, p_order_type text, p_cash_received numeric, p_change_due numeric, p_table_number text, p_customer_phone text, p_customer_name text) from public;
revoke execute on function public.record_sale(p_entry_date date, p_cash numeric, p_card numeric, p_delivery numeric, p_notes text, p_items jsonb, p_order_type text, p_cash_received numeric, p_change_due numeric, p_table_number text, p_customer_phone text, p_customer_name text) from anon;
CREATE OR REPLACE FUNCTION public.record_staff_meal(p_profile_id uuid, p_sandwich_id uuid, p_drink_id uuid, p_client_ref uuid DEFAULT NULL::uuid, p_override boolean DEFAULT false)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
  SET search_path TO 'public'
AS $function$
declare
v_role text := public.auth_role();
v_day date := public.olv_business_day(now());
v_from timestamptz := ((v_day::text || ' 03:00')::timestamp at time zone 'Asia/Amman');
v_name text;
v_sale uuid;
v_ids text;
v_prod record;
v_pid uuid;
v_cost numeric := 0;
v_c numeric;
v_sname text;
v_dname text;
v_last timestamptz;
v_extra boolean := false;
v_no int;
v_person boolean := false;
begin
  if v_role is null or v_role not in ('owner', 'manager', 'staff') then raise exception 'غير مصرّح'; end if;
  if p_client_ref is not null then
    perform pg_advisory_xact_lock(hashtextextended(p_client_ref::text, 0));
    select id into v_sale from public.sales_entries where client_ref = p_client_ref;
    if v_sale is not null then
      return jsonb_build_object('sale_id', v_sale, 'order_no', (select order_no from public.sales_entries where id = v_sale));
    end if;
  end if;
  perform pg_advisory_xact_lock(hashtextextended('staff_meal:' || p_profile_id::text, 0));
  select full_name into v_name from public.staff_meal_people where id = p_profile_id and is_active;
  if v_name is not null then
    v_person := true;
  else
    select full_name into v_name from public.profiles where id = p_profile_id and coalesce(is_active, true);
    if v_name is null then raise exception 'الموظف غير موجود'; end if;
    if not exists (select 1 from public.employee_punches e
        where e.profile_id = p_profile_id and e.punched_at >= v_from and e.punched_at < v_from + interval '1 day') then
      raise exception 'الموظف ما بصم اليوم';
    end if;
  end if;
  select value into v_ids from public.app_settings where key = 'staff_meal_sandwiches';
  if p_sandwich_id is null or not (p_sandwich_id::text = any (string_to_array(coalesce(v_ids, ''), ','))) then
    raise exception 'الساندويش مش من قائمة وجبة الموظفين';
  end if;
  select value into v_ids from public.app_settings where key = 'staff_meal_drinks';
  if p_drink_id is null or not (p_drink_id::text = any (string_to_array(coalesce(v_ids, ''), ','))) then
    raise exception 'المشروب مش من قائمة وجبة الموظفين';
  end if;
  select max(created_at) into v_last from public.staff_meals
    where meal_day = v_day and (case when v_person then person_id else profile_id end) = p_profile_id;
  if v_last is not null then
    if not p_override then
      raise exception 'استلم وجبته الساعة %', to_char(v_last at time zone 'Asia/Amman', 'HH12:MI AM');
    end if;
    if v_role = 'staff' and not public._consume_approval('discount') then
      raise exception 'وجبة ثانية بنفس اليوم — يحتاج موافقة مدير';
    end if;
    v_extra := true;
  end if;
  insert into public.sales_entries (entry_date, cash_amount, card_amount, delivery_amount, notes, order_type,
  customer_name, created_by, discount_amount, client_ref)
    values (v_day, 0, 0, 0, 'وجبة موظف — ' || v_name, 'وجبة موظف', left(v_name, 120), auth.uid(), 0, p_client_ref)
    returning id into v_sale;
  foreach v_pid in array array[p_sandwich_id, p_drink_id] loop
    select * into v_prod from public.products where id = v_pid;
    if not found then raise exception 'صنف غير موجود'; end if;
    insert into public.sale_items (sale_id, product_id, product_name, qty, unit_price, note, addons_total)
      values (v_sale, v_pid, v_prod.name, 1, 0, case when v_pid = p_sandwich_id then 'وجبة موظف — مع بطاطا' else 'وجبة موظف' end, 0);
    update public.ingredients i set current_stock = i.current_stock - pi.quantity
      from public.product_ingredients pi where pi.product_id = v_pid and pi.ingredient_id = i.id;
    select coalesce(v_prod.cost_manual,
    (select sum(pi.quantity * coalesce(i.unit_price, 0)) from public.product_ingredients pi
      join public.ingredients i on i.id = pi.ingredient_id where pi.product_id = v_pid), 0) into v_c;
    v_cost := v_cost + coalesce(v_c, 0);
    if v_pid = p_sandwich_id then v_sname := v_prod.name; else v_dname := v_prod.name; end if;
  end loop;
  insert into public.staff_meals (profile_id, person_id, employee_name, meal_day, sale_id, sandwich_name, drink_name, cost, is_extra, created_by)
    values (case when v_person then null else p_profile_id end, case when v_person then p_profile_id else null end, v_name, v_day, v_sale, v_sname, v_dname, round(v_cost, 4), v_extra, auth.uid());
  insert into public.print_jobs (sale_id, job_type) values (v_sale, 'kitchen');
  insert into public.audit_log (actor, actor_name, table_name, op, row_id, new_data)
    values (auth.uid(), (select full_name from public.profiles where id = auth.uid()), 'staff_meals', 'INSERT', v_sale::text,
  jsonb_build_object('employee', v_name, 'sandwich', v_sname, 'drink', v_dname, 'extra', v_extra));
  select order_no into v_no from public.sales_entries where id = v_sale;
  return jsonb_build_object('sale_id', v_sale, 'order_no', v_no);
end;
$function$;
revoke execute on function public.record_staff_meal(p_profile_id uuid, p_sandwich_id uuid, p_drink_id uuid, p_client_ref uuid, p_override boolean) from public;
revoke execute on function public.record_staff_meal(p_profile_id uuid, p_sandwich_id uuid, p_drink_id uuid, p_client_ref uuid, p_override boolean) from anon;
CREATE OR REPLACE FUNCTION public.record_stock_count(p_counts jsonb, p_note text DEFAULT NULL::text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
  SET search_path TO 'public'
AS $function$
declare
v_row jsonb;
v_kind text;
v_id uuid;
v_counted numeric;
v_before numeric;
v_name text;
v_changed int := 0;
v_value_diff numeric := 0;
v_cost numeric;
begin
  if not public.is_admin() then
    raise exception 'الجرد للمالك والمدير فقط';
  end if;
  if jsonb_typeof(p_counts) is distinct from 'array' or jsonb_array_length(p_counts) = 0 then
    raise exception 'ما في أصناف بالجرد';
  end if;
  if jsonb_array_length(p_counts) > 2000 then
    raise exception 'عدد الأصناف كبير زيادة';
  end if;
  for v_row in select * from jsonb_array_elements(p_counts) loop
    v_kind := v_row->>'kind';
    v_id := (v_row->>'id')::uuid;
    v_counted := (v_row->>'counted')::numeric;
    if v_counted is null or v_counted < 0 or v_counted > 1000000 then
      raise exception 'كمية جرد غير صالحة';
    end if;
    if v_kind = 'ingredient' then
      select current_stock, name, coalesce(unit_price, 0) into v_before, v_name, v_cost
        from public.ingredients where id = v_id for update;
    elsif v_kind = 'supply' then
      select current_stock, name, coalesce(unit_price, 0) into v_before, v_name, v_cost
        from public.supplies where id = v_id for update;
    else
      raise exception 'نوع الصنف غير صالح';
    end if;
    if v_name is null then
      raise exception 'صنف غير موجود بالجرد';
    end if;
    continue when v_before = v_counted;
    if v_kind = 'ingredient' then
      update public.ingredients set current_stock = v_counted where id = v_id;
    else
      update public.supplies set current_stock = v_counted where id = v_id;
    end if;
    insert into public.stock_movements (item_kind, item_id, item_name, delta, stock_after, reason, note)
      values (v_kind, v_id, v_name, v_counted - v_before, v_counted, 'count', left(p_note, 300));
    v_changed := v_changed + 1;
    v_value_diff := v_value_diff + (v_counted - v_before) * v_cost;
  end loop;
  return jsonb_build_object('changed', v_changed, 'value_diff', round(v_value_diff, 2));
end;
$function$;
revoke execute on function public.record_stock_count(p_counts jsonb, p_note text) from public;
revoke execute on function public.record_stock_count(p_counts jsonb, p_note text) from anon;
CREATE OR REPLACE FUNCTION public.sales_set_settled_at()
RETURNS trigger
LANGUAGE plpgsql
  SET search_path TO 'pg_catalog', 'public'
AS $function$
begin
  if old.tab_open and not new.tab_open and new.settled_at is null then
    new.settled_at := now();
  end if;
  return new;
end;
$function$;
CREATE OR REPLACE FUNCTION public.settle_table_tab(p_sale_ids uuid[], p_cash numeric, p_card numeric, p_discount numeric DEFAULT 0, p_entry_date date DEFAULT CURRENT_DATE, p_cash_received numeric DEFAULT NULL::numeric)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
  SET search_path TO 'public'
AS $function$
declare
v_role text := public.auth_role();
v_target uuid;
v_n int;
v_total numeric;
v_disc numeric := coalesce(p_discount, 0);
v_max_pct numeric;
v_table text;
begin
  if v_role is null then
    raise exception 'غير مصرّح — سجّل دخول بحساب فعّال';
  end if;
  if coalesce(array_length(p_sale_ids, 1), 0) = 0 then
    raise exception 'ما في حساب للتسديد';
  end if;
  if coalesce(p_cash, 0) < 0 or coalesce(p_card, 0) < 0 or v_disc < 0 then
    raise exception 'مبلغ غير صالح';
  end if;
  if v_role = 'staff' and (p_entry_date is null or p_entry_date < current_date - 2 or p_entry_date > current_date + 1) then
    raise exception 'تاريخ البيع خارج المسموح للكاشير';
  end if;
  select count(*) into v_n from (
  select id from public.sales_entries
    where id = any(p_sale_ids) and tab_open and status = 'completed' order by id for update
  ) x;
  if v_n <> (select count(distinct u) from unnest(p_sale_ids) u) then
    raise exception 'الحساب انسدّد أو انلغى قبل، حدّث الصفحة';
  end if;
  select id into v_target from public.sales_entries
    where id = any(p_sale_ids) order by created_at limit 1;
  if v_n > 1 then
    perform public.merge_sales(v_target, array(select u from unnest(p_sale_ids) u where u <> v_target));
  end if;
  select coalesce(sum((unit_price + coalesce(addons_total, 0)) * qty), 0) into v_total
    from public.sale_items where sale_id = v_target and status = 'completed';
  if v_total <= 0 then
    raise exception 'الحساب فاضي — ما في أصناف للتسديد';
  end if;
  if v_disc > v_total then
    raise exception 'الخصم أكبر من الحساب';
  end if;
  if v_disc > 0 and v_role = 'staff' and not public._consume_approval('discount') then
    v_max_pct := public.app_setting_num('staff_max_discount_percent', 10);
    if v_disc > round(v_total * v_max_pct / 100, 2) + 0.01 then
      raise exception 'الخصم يتعدى الحد المسموح للكاشير (% %%) — يحتاج موافقة مدير', v_max_pct;
    end if;
  end if;
  if abs(coalesce(p_cash, 0) + coalesce(p_card, 0) - (v_total - v_disc)) > 0.011 then
    raise exception 'الكاش + الشبكة (%) لازم يساوي المطلوب (%)',
    round(coalesce(p_cash, 0) + coalesce(p_card, 0), 2), round(v_total - v_disc, 2);
  end if;
  update public.sales_entries
    set cash_amount = coalesce(p_cash, 0), card_amount = coalesce(p_card, 0), delivery_amount = 0,
  discount_amount = v_disc, tab_open = false, entry_date = coalesce(p_entry_date, current_date),
  cash_received = case when coalesce(p_cash, 0) > 0 then p_cash_received else null end,
  change_due = case when coalesce(p_cash, 0) > 0 and p_cash_received is not null
  then greatest(p_cash_received - p_cash, 0) else null end
    where id = v_target
    returning btrim(table_number) into v_table;
  insert into public.print_jobs (sale_id, job_type) values (v_target, 'receipt');
  -- الطاولة بتصير «بدها ترتيب»
  if v_table is not null and v_table <> '' then
    insert into public.table_occupancy (table_number, is_occupied, freed_at)
      values (v_table, false, now())
      on conflict (table_number) do update set is_occupied = false, freed_at = now();
  end if;
  return v_target;
end;
$function$;
revoke execute on function public.settle_table_tab(p_sale_ids uuid[], p_cash numeric, p_card numeric, p_discount numeric, p_entry_date date, p_cash_received numeric) from public;
revoke execute on function public.settle_table_tab(p_sale_ids uuid[], p_cash numeric, p_card numeric, p_discount numeric, p_entry_date date, p_cash_received numeric) from anon;
CREATE OR REPLACE FUNCTION public.settle_table_tab_by_ref(p_sale_ids uuid[], p_client_refs uuid[], p_cash numeric, p_card numeric, p_discount numeric DEFAULT 0, p_entry_date date DEFAULT CURRENT_DATE, p_cash_received numeric DEFAULT NULL::numeric)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
  SET search_path TO 'public'
AS $function$
declare
v_ids uuid[];
v_open int;
begin
  if public.auth_role() is null then
    raise exception 'غير مصرّح — سجّل دخول بحساب فعّال';
  end if;
  if coalesce(array_length(p_sale_ids, 1), 0) + coalesce(array_length(p_client_refs, 1), 0) = 0 then
    raise exception 'ما في حساب للتسديد';
  end if;
  select array_agg(distinct x.id) into v_ids from (
  select u as id from unnest(coalesce(p_sale_ids, '{}'::uuid[])) u
    union
  select s.id from public.sales_entries s where s.client_ref = any(coalesce(p_client_refs, '{}'::uuid[]))
    union
  select a.sale_id from public.sale_additions a where a.client_ref = any(coalesce(p_client_refs, '{}'::uuid[]))
  ) x;
  if v_ids is null then
    raise exception 'الطلب لسا ما وصل للسحابة';
  end if;
  select count(*) into v_open from public.sales_entries
    where id = any(v_ids) and tab_open and status = 'completed';
  if v_open = 0 and exists (select 1 from public.sales_entries where id = any(v_ids) and not tab_open and status = 'completed') then
    return v_ids[1];
  end if;
  return public.settle_table_tab(v_ids, p_cash, p_card, p_discount, p_entry_date, p_cash_received);
end;
$function$;
revoke execute on function public.settle_table_tab_by_ref(p_sale_ids uuid[], p_client_refs uuid[], p_cash numeric, p_card numeric, p_discount numeric, p_entry_date date, p_cash_received numeric) from public;
revoke execute on function public.settle_table_tab_by_ref(p_sale_ids uuid[], p_client_refs uuid[], p_cash numeric, p_card numeric, p_discount numeric, p_entry_date date, p_cash_received numeric) from anon;
CREATE OR REPLACE FUNCTION public.split_table_tab(p_sale_id uuid, p_items jsonb)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
  SET search_path TO 'public'
AS $function$
declare
v_sale public.sales_entries%rowtype;
v_new uuid;
v_el jsonb;
v_item public.sale_items%rowtype;
v_qty numeric;
v_left numeric;
begin
  if public.auth_role() is null then
    raise exception 'غير مصرّح — سجّل دخول بحساب فعّال';
  end if;
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'اختار الأصناف اللي بدك تفصلها';
  end if;
  select * into v_sale from public.sales_entries
    where id = p_sale_id and tab_open and status = 'completed' for update;
  if v_sale.id is null then
    raise exception 'الحساب انسدّد أو انلغى قبل، حدّث الصفحة';
  end if;
  -- الحساب الجديد: نسخة من الأساسي بدون دفع، والأرقام بتتعيّن لحالها
  insert into public.sales_entries
  select (jsonb_populate_record(null::public.sales_entries,
  to_jsonb(v_sale) - 'id' - 'doc_no' - 'order_no' - 'client_ref'
  || jsonb_build_object('id', gen_random_uuid(), 'cash_amount', 0, 'card_amount', 0, 'delivery_amount', 0, 'discount_amount', 0,
  'cash_received', null, 'change_due', null, 'tab_open', true))).*
    returning id into v_new;
  for v_el in select * from jsonb_array_elements(p_items)
  loop
    v_qty := (v_el->>'qty')::numeric;
    select * into v_item from public.sale_items
      where id = (v_el->>'id')::uuid and sale_id = p_sale_id and status <> 'voided' for update;
    if v_item.id is null then
      raise exception 'في صنف مش من هالحساب أو انشطب، حدّث الصفحة';
    end if;
    if v_qty is null or v_qty <= 0 or v_qty > v_item.qty then
      raise exception 'كميّة غير صالحة لـ %', v_item.product_name;
    end if;
    if v_qty = v_item.qty then
      update public.sale_items set sale_id = v_new where id = v_item.id;
    else
      update public.sale_items set qty = qty - v_qty where id = v_item.id;
      perform set_config('olv.tab_split', '1', true);
      insert into public.sale_items
      select (jsonb_populate_record(null::public.sale_items,
      to_jsonb(v_item) || jsonb_build_object('id', gen_random_uuid(), 'sale_id', v_new, 'qty', v_qty))).*;
      perform set_config('olv.tab_split', '0', true);
    end if;
  end loop;
  select coalesce(sum(qty), 0) into v_left from public.sale_items where sale_id = p_sale_id and status <> 'voided';
  if v_left <= 0 then
    raise exception 'اخترت كل الحساب — استخدم «حاسب الطاولة» عادي';
  end if;
  return v_new;
end;
$function$;
revoke execute on function public.split_table_tab(p_sale_id uuid, p_items jsonb) from public;
revoke execute on function public.split_table_tab(p_sale_id uuid, p_items jsonb) from anon;
CREATE OR REPLACE FUNCTION public.void_purchase_invoice(p_invoice_id uuid, p_reason text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
  SET search_path TO 'public'
AS $function$
declare
v_inv record;
v_p record;
begin
  if not public.is_owner() then
    raise exception 'إلغاء فاتورة مشتريات لصاحب المطعم فقط';
  end if;
  if length(trim(coalesce(p_reason, ''))) < 3 then
    raise exception 'سبب الإلغاء مطلوب (3 أحرف على الأقل)';
  end if;
  -- قفل الفاتورة حتى ضغطتين متزامنتين ما يرجّعوا المخزون مرتين
  select * into v_inv from public.purchase_invoices where id = p_invoice_id for update;
  if v_inv.id is null then raise exception 'الفاتورة غير موجودة'; end if;
  if v_inv.status = 'voided' then raise exception 'هذه الفاتورة ملغاة أصلًا'; end if;
  update public.purchase_invoices
    set status = 'voided', void_reason = left(trim(p_reason), 300), voided_by = auth.uid(), voided_at = now(), expense_id = null
    where id = p_invoice_id;
  for v_p in select * from public.purchases where invoice_id = p_invoice_id loop
    -- التكلفة بترجع لآخر شراء فعّال لنفس الصنف (أو بتضل زي ما هي لو ما في غيره)
    if v_p.ingredient_id is not null then
      update public.ingredients i
        set current_stock = i.current_stock - v_p.quantity,
      unit_price = coalesce((
      select p.unit_price from public.purchases p
        left join public.purchase_invoices pi on pi.id = p.invoice_id
        where p.ingredient_id = v_p.ingredient_id and p.invoice_id is distinct from p_invoice_id
        and (p.invoice_id is null or pi.status = 'active')
        order by p.purchase_date desc, p.created_at desc limit 1
      ), i.unit_price)
        where i.id = v_p.ingredient_id;
    elsif v_p.supply_id is not null then
      update public.supplies s
        set current_stock = s.current_stock - v_p.quantity,
      unit_price = coalesce((
      select p.unit_price from public.purchases p
        left join public.purchase_invoices pi on pi.id = p.invoice_id
        where p.supply_id = v_p.supply_id and p.invoice_id is distinct from p_invoice_id
        and (p.invoice_id is null or pi.status = 'active')
        order by p.purchase_date desc, p.created_at desc limit 1
      ), s.unit_price)
        where s.id = v_p.supply_id;
    end if;
  end loop;
  delete from public.supplier_transactions where invoice_id = p_invoice_id;
  if v_inv.expense_id is not null then
    delete from public.expenses where id = v_inv.expense_id;
  end if;
end;
$function$;
revoke execute on function public.void_purchase_invoice(p_invoice_id uuid, p_reason text) from public;
revoke execute on function public.void_purchase_invoice(p_invoice_id uuid, p_reason text) from anon;
CREATE OR REPLACE FUNCTION public.void_sale(p_sale_id uuid, p_reason text DEFAULT NULL::text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
  SET search_path TO 'public'
AS $function$
declare
v_role text := public.auth_role();
v_item record;
v_sale record;
v_minutes numeric;
begin
  if v_role is null then
    raise exception 'غير مصرّح — سجّل دخول بحساب فعّال';
  end if;
  if length(trim(coalesce(p_reason, ''))) < 3 then
    raise exception 'سبب الإلغاء مطلوب (3 أحرف على الأقل)';
  end if;
  select * into v_sale from public.sales_entries where id = p_sale_id for update;
  if v_sale.id is null then
    raise exception 'عملية البيع غير موجودة';
  end if;
  if v_sale.status = 'voided' then
    raise exception 'هذه العملية ملغاة أصلًا';
  end if;
  if v_role = 'staff' and not public._consume_approval('void') then
    v_minutes := public.app_setting_num('staff_void_minutes', 10);
    if v_sale.created_by is distinct from auth.uid() and not coalesce(v_sale.tab_open, false) then
      raise exception 'الكاشير يقدر يلغي طلباته هو بس — بلّغ المدير';
    end if;
    if not coalesce(v_sale.tab_open, false) and now() - v_sale.created_at > v_minutes * interval '1 minute' then
      raise exception 'انتهت مدة الإلغاء المسموحة للكاشير (% دقيقة) — بلّغ المدير', v_minutes;
    end if;
  end if;
  for v_item in
  select id, product_id, qty, addon_ids from public.sale_items
    where sale_id = p_sale_id and status = 'completed'
  for update
  loop
    perform public._restore_sale_item_stock(v_item.product_id, v_item.qty, v_item.addon_ids);
  end loop;
  update public.print_jobs set status = 'skipped' where sale_id = p_sale_id and status = 'pending';
  update public.sales_entries
    set status = 'voided', void_reason = left(trim(p_reason), 300), voided_at = now(), voided_by = auth.uid()
    where id = p_sale_id;
  perform public._loyalty_apply(
  v_sale.customer_phone, null, -1,
  -(coalesce(v_sale.cash_amount, 0) + coalesce(v_sale.card_amount, 0) + coalesce(v_sale.delivery_amount, 0)),
  -floor(coalesce(v_sale.cash_amount, 0) + coalesce(v_sale.card_amount, 0) + coalesce(v_sale.delivery_amount, 0))::integer
  );
end;
$function$;
revoke execute on function public.void_sale(p_sale_id uuid, p_reason text) from public;
revoke execute on function public.void_sale(p_sale_id uuid, p_reason text) from anon;
CREATE OR REPLACE FUNCTION public.void_sale_item(p_sale_item_id uuid, p_reason text DEFAULT NULL::text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
  SET search_path TO 'public'
AS $function$
declare
v_role text := public.auth_role();
v_item record;
v_sale record;
v_line_total numeric;
v_remaining_count int;
v_minutes numeric;
v_sale_id uuid;
begin
  if v_role is null then
    raise exception 'غير مصرّح — سجّل دخول بحساب فعّال';
  end if;
  if length(trim(coalesce(p_reason, ''))) < 3 then
    raise exception 'سبب الإلغاء مطلوب (3 أحرف على الأقل)';
  end if;
  select sale_id into v_sale_id from public.sale_items where id = p_sale_item_id;
  if v_sale_id is null then
    raise exception 'صنف البيع غير موجود';
  end if;
  select * into v_sale from public.sales_entries where id = v_sale_id for update;
  select * into v_item from public.sale_items where id = p_sale_item_id for update;
  if v_item.status = 'voided' then
    raise exception 'هذا الصنف ملغى أصلًا';
  end if;
  if v_sale.status = 'voided' then
    raise exception 'الطلب بالكامل ملغى أصلًا';
  end if;
  if v_role = 'staff' and not public._consume_approval('void') then
    v_minutes := public.app_setting_num('staff_void_minutes', 10);
    if v_sale.created_by is distinct from auth.uid() and not coalesce(v_sale.tab_open, false) then
      raise exception 'الكاشير يقدر يلغي أصناف طلباته هو بس — بلّغ المدير';
    end if;
    if not coalesce(v_sale.tab_open, false) and now() - v_sale.created_at > v_minutes * interval '1 minute' then
      raise exception 'انتهت مدة الإلغاء المسموحة للكاشير (% دقيقة) — بلّغ المدير', v_minutes;
    end if;
  end if;
  perform public._restore_sale_item_stock(v_item.product_id, v_item.qty, v_item.addon_ids);
  v_line_total := (v_item.unit_price + coalesce(v_item.addons_total, 0)) * v_item.qty;
  -- olv_void_split_v1
  declare
  paid numeric := v_sale.cash_amount + v_sale.card_amount + v_sale.delivery_amount;
  disc numeric := coalesce(v_sale.discount_amount, 0);
  gross numeric := paid + disc;
  line numeric := least(gross, greatest(0, round(v_line_total, 2)));
  refund numeric;
  cash_part numeric;
  cash_card_part numeric;
  begin
    -- الحساب المفتوح ما عليه دفعة نردّها. سعر الصنف شامل الإضافات والكميّة.
    if not coalesce(v_sale.tab_open, false) and gross > 0 then
      -- حصة الصنف من الخصم بتنقص مع الصنف. آخر إلغاء بياخد الباقي بالضبط.
      refund := round(line * paid / gross, 2);
      if paid > 0 then
        -- منقرّب المجاميع التراكمية حتى ما يضيع قرش أو ينخصم مرتين.
        cash_part := round(refund * v_sale.cash_amount / paid, 2);
        cash_card_part := round(refund * (v_sale.cash_amount + v_sale.card_amount) / paid, 2);
        v_sale.cash_amount := v_sale.cash_amount - cash_part;
        v_sale.card_amount := v_sale.card_amount - (cash_card_part - cash_part);
        v_sale.delivery_amount := v_sale.delivery_amount - (refund - cash_card_part);
      end if;
      v_sale.discount_amount := disc - (line - refund);
      v_line_total := refund;
    end if;
  end;
  -- olv_void_split_end
  update public.sales_entries
    set cash_amount = v_sale.cash_amount,
  card_amount = v_sale.card_amount,
  delivery_amount = v_sale.delivery_amount,
  discount_amount = v_sale.discount_amount
    where id = v_item.sale_id;
  update public.sale_items
    set status = 'voided', void_reason = left(trim(p_reason), 300), voided_at = now(), voided_by = auth.uid()
    where id = p_sale_item_id;
  perform public._loyalty_apply(v_sale.customer_phone, null, 0, -v_line_total, -floor(v_line_total)::integer);
  select count(*) into v_remaining_count from public.sale_items where sale_id = v_item.sale_id and status = 'completed';
  if v_remaining_count = 0 then
    update public.print_jobs set status = 'skipped' where sale_id = v_item.sale_id and status = 'pending';
    update public.sales_entries
      set status = 'voided', void_reason = coalesce(void_reason, 'كل أصناف الطلب أُلغيت فرادى'), voided_at = now(), voided_by = auth.uid()
      where id = v_item.sale_id;
    perform public._loyalty_apply(v_sale.customer_phone, null, -1, 0, 0);
  end if;
end;
$function$;
revoke execute on function public.void_sale_item(p_sale_item_id uuid, p_reason text) from public;
revoke execute on function public.void_sale_item(p_sale_item_id uuid, p_reason text) from anon;
CREATE OR REPLACE FUNCTION public.waiter_void_item(p_item_id uuid, p_reason text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
  SET search_path TO 'public'
AS $function$
declare
v_open boolean;
begin
  if not public._waiter_ok() then raise exception 'غير مصرّح — سجّل دخول بحساب فعّال'; end if;
  if length(trim(coalesce(p_reason, ''))) < 3 then raise exception 'سبب الشطب مطلوب'; end if;
  select (s.tab_open and s.status = 'completed') into v_open
    from public.sale_items si join public.sales_entries s on s.id = si.sale_id
    where si.id = p_item_id;
  if v_open is not true then raise exception 'الويتر بيشطب من حساب طاولة مفتوح بس'; end if;
  perform set_config('olv.waiter_rpc', '2', true);
  perform public.void_sale_item(p_item_id, p_reason);
  perform set_config('olv.waiter_rpc', '', true);
end;
$function$;
revoke execute on function public.waiter_void_item(p_item_id uuid, p_reason text) from public;
revoke execute on function public.waiter_void_item(p_item_id uuid, p_reason text) from anon;
create view public.purchases_active as  SELECT p.id,
    p.ingredient_id,
    p.supply_id,
    p.item_name,
    p.unit,
    p.quantity,
    p.unit_price,
    p.supplier_id,
    p.purchase_date,
    p.notes,
    p.expense_id,
    p.created_by,
    p.created_at,
    p.invoice_id,
    p.list_price,
    p.total_amount,
    p.line_tax_rate
   FROM (purchases p
     LEFT JOIN purchase_invoices i ON ((i.id = p.invoice_id)))
  WHERE ((p.invoice_id IS NULL) OR (i.status = 'active'::text));
CREATE TRIGGER profiles_audit AFTER UPDATE ON public.profiles FOR EACH ROW EXECUTE FUNCTION log_audit('');
CREATE TRIGGER protect_profile_privileges_trigger BEFORE UPDATE ON public.profiles FOR EACH ROW EXECUTE FUNCTION protect_profile_privileges();
CREATE TRIGGER sales_entries_assign_doc_no BEFORE INSERT ON public.sales_entries FOR EACH ROW EXECUTE FUNCTION assign_sale_doc_no();
CREATE TRIGGER sales_entries_assign_order_no BEFORE INSERT ON public.sales_entries FOR EACH ROW EXECUTE FUNCTION assign_order_no();
CREATE TRIGGER sales_entries_audit AFTER DELETE OR UPDATE ON public.sales_entries FOR EACH ROW EXECUTE FUNCTION log_audit('kitchen_status,kitchen_ready_at');
CREATE TRIGGER sales_entries_cancel_print AFTER UPDATE OF status ON public.sales_entries FOR EACH ROW EXECUTE FUNCTION cancel_sale_print();
CREATE TRIGGER sales_normalize_phone BEFORE INSERT ON public.sales_entries FOR EACH ROW EXECUTE FUNCTION _sales_normalize_phone();
CREATE TRIGGER sales_set_settled_at_trg BEFORE UPDATE ON public.sales_entries FOR EACH ROW EXECUTE FUNCTION sales_set_settled_at();
CREATE TRIGGER trg_void_staff_charge AFTER UPDATE OF status ON public.sales_entries FOR EACH ROW EXECUTE FUNCTION _tg_void_staff_charge();
CREATE TRIGGER sale_items_audit AFTER DELETE OR UPDATE ON public.sale_items FOR EACH ROW EXECUTE FUNCTION log_audit('kitchen_done_at');
CREATE TRIGGER sale_items_cancel_print AFTER UPDATE OF status ON public.sale_items FOR EACH ROW EXECUTE FUNCTION cancel_item_print();
CREATE TRIGGER sale_items_cup_deduct AFTER INSERT ON public.sale_items FOR EACH ROW EXECUTE FUNCTION _tg_sale_item_cup();
CREATE TRIGGER sale_items_stock_movement AFTER INSERT ON public.sale_items FOR EACH ROW EXECUTE FUNCTION _tg_sale_item_movement();
CREATE TRIGGER trg_void_item_staff_charge AFTER UPDATE OF status ON public.sale_items FOR EACH ROW EXECUTE FUNCTION _tg_void_item_staff_charge();
CREATE TRIGGER products_audit AFTER DELETE OR UPDATE ON public.products FOR EACH ROW EXECUTE FUNCTION log_audit('sort_order,image_url,description,external_id');
CREATE TRIGGER addons_audit AFTER DELETE OR UPDATE ON public.addons FOR EACH ROW EXECUTE FUNCTION log_audit('');
CREATE TRIGGER ingredients_audit AFTER DELETE OR UPDATE ON public.ingredients FOR EACH ROW EXECUTE FUNCTION log_audit('current_stock,menu_price,menu_hidden');
CREATE TRIGGER ingredients_reprice AFTER UPDATE OF unit_price, menu_price_auto, menu_enabled, menu_group ON public.ingredients FOR EACH STATEMENT EXECUTE FUNCTION _tg_reprice_menu_stock();
CREATE TRIGGER supplies_audit AFTER DELETE OR UPDATE ON public.supplies FOR EACH ROW EXECUTE FUNCTION log_audit('current_stock');
CREATE TRIGGER suppliers_assign_supplier_no BEFORE INSERT ON public.suppliers FOR EACH ROW EXECUTE FUNCTION assign_supplier_no();
CREATE TRIGGER suppliers_audit AFTER INSERT OR DELETE OR UPDATE ON public.suppliers FOR EACH ROW EXECUTE FUNCTION log_audit('');
CREATE TRIGGER suppliers_guard_delete BEFORE DELETE ON public.suppliers FOR EACH ROW EXECUTE FUNCTION guard_supplier_delete();
CREATE TRIGGER purchases_audit AFTER DELETE OR UPDATE ON public.purchases FOR EACH ROW EXECUTE FUNCTION log_audit('');
CREATE TRIGGER purchases_stock_movement AFTER INSERT ON public.purchases FOR EACH ROW EXECUTE FUNCTION _tg_purchase_line_movement();
CREATE TRIGGER purchase_invoices_assign_doc_no BEFORE INSERT ON public.purchase_invoices FOR EACH ROW EXECUTE FUNCTION assign_purchase_doc_no();
CREATE TRIGGER purchase_invoices_audit AFTER INSERT OR DELETE OR UPDATE ON public.purchase_invoices FOR EACH ROW EXECUTE FUNCTION log_audit('');
CREATE TRIGGER purchase_invoices_void_movement AFTER UPDATE OF status ON public.purchase_invoices FOR EACH ROW EXECUTE FUNCTION _tg_purchase_void_movement();
CREATE TRIGGER expenses_audit AFTER INSERT OR DELETE OR UPDATE ON public.expenses FOR EACH ROW EXECUTE FUNCTION log_audit('');
CREATE TRIGGER expenses_force_actor BEFORE INSERT ON public.expenses FOR EACH ROW EXECUTE FUNCTION force_actor();
CREATE TRIGGER supplier_transactions_audit AFTER INSERT OR DELETE OR UPDATE ON public.supplier_transactions FOR EACH ROW EXECUTE FUNCTION log_audit('');
CREATE TRIGGER print_jobs_fan_out AFTER INSERT ON public.print_jobs FOR EACH ROW EXECUTE FUNCTION fan_out_print_job();
CREATE TRIGGER printers_audit AFTER INSERT OR DELETE OR UPDATE ON public.printers FOR EACH ROW EXECUTE FUNCTION log_audit('');
CREATE TRIGGER customers_audit AFTER DELETE ON public.customers FOR EACH ROW EXECUTE FUNCTION log_audit('');
CREATE TRIGGER customers_before_write BEFORE INSERT OR UPDATE ON public.customers FOR EACH ROW EXECUTE FUNCTION _customers_before_write();
CREATE TRIGGER app_settings_audit AFTER INSERT OR DELETE OR UPDATE ON public.app_settings FOR EACH ROW EXECUTE FUNCTION log_audit('');
CREATE TRIGGER salary_advances_audit AFTER INSERT OR DELETE OR UPDATE ON public.salary_advances FOR EACH ROW EXECUTE FUNCTION log_audit('');
CREATE TRIGGER purchase_orders_audit AFTER INSERT OR DELETE OR UPDATE ON public.purchase_orders FOR EACH ROW EXECUTE FUNCTION log_audit('');
CREATE TRIGGER supplier_items_audit AFTER INSERT OR DELETE ON public.supplier_items FOR EACH ROW EXECUTE FUNCTION log_audit('');
CREATE TRIGGER employee_punches_audit AFTER INSERT OR DELETE OR UPDATE ON public.employee_punches FOR EACH ROW EXECUTE FUNCTION log_audit('');
reset check_function_bodies;

-- مرتجعات المشتريات (نفس القاعدة الحية، هيكل ودوال فقط)
create table public.purchase_returns (
  id uuid default gen_random_uuid() primary key, supplier_id uuid not null, return_date date not null default current_date,
  reason text not null, total_amount numeric(14,2) not null, lines jsonb not null default '[]'::jsonb,
  status text not null default 'active', void_reason text, created_by uuid default auth.uid(), created_at timestamptz not null default now()
);
CREATE OR REPLACE FUNCTION public.record_purchase_return(p_supplier_id uuid, p_date date, p_reason text, p_lines jsonb, p_amount numeric DEFAULT NULL::numeric)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_line jsonb; v_ing uuid; v_sup uuid; v_qty numeric; v_price numeric;
  v_total numeric := 0; v_ret uuid; v_name text; v_unit text; v_after numeric;
  v_out jsonb := '[]'::jsonb; v_has boolean;
begin
  if not public.is_admin() then raise exception 'المرتجعات للمالك والمدير فقط'; end if;
  if p_supplier_id is null or not exists (select 1 from public.suppliers where id = p_supplier_id) then raise exception 'اختر المورّد'; end if;
  if length(trim(coalesce(p_reason, ''))) < 3 then raise exception 'سبب المرتجع مطلوب (3 أحرف على الأقل)'; end if;
  if p_date is null or p_date > current_date + 1 or p_date < current_date - 400 then raise exception 'تاريخ غير منطقي'; end if;
  v_has := jsonb_typeof(p_lines) = 'array' and jsonb_array_length(p_lines) > 0;
  if v_has and jsonb_array_length(p_lines) > 100 then raise exception 'عدد الأصناف كبير'; end if;

  if v_has then
    for v_line in select * from jsonb_array_elements(p_lines) loop
      v_ing := nullif(v_line->>'ingredient_id', '')::uuid; v_sup := nullif(v_line->>'supply_id', '')::uuid;
      v_qty := (v_line->>'qty')::numeric; v_price := (v_line->>'unit_price')::numeric;
      if (v_ing is null) = (v_sup is null) then raise exception 'كل سطر لازم يكون مادة خام أو مستلزم (واحد بس)'; end if;
      if v_qty is null or v_qty <= 0 or v_qty > 1000000 then raise exception 'كمية غير صالحة'; end if;
      if v_price is null or v_price < 0 or v_price > 1000000 then raise exception 'سعر غير صالح'; end if;
      v_total := v_total + round(v_qty * v_price, 2);
    end loop;
  else
    v_total := round(coalesce(p_amount, 0), 2);
  end if;
  if v_total <= 0 then raise exception 'مبلغ المرتجع لازم يكون أكبر من صفر'; end if;
  if v_total > 1000000 then raise exception 'مبلغ غير منطقي'; end if;

  insert into public.purchase_returns (supplier_id, return_date, reason, total_amount, lines)
  values (p_supplier_id, p_date, left(trim(p_reason), 300), v_total, '[]'::jsonb) returning id into v_ret;

  if v_has then
    for v_line in select * from jsonb_array_elements(p_lines) loop
      v_ing := nullif(v_line->>'ingredient_id', '')::uuid; v_sup := nullif(v_line->>'supply_id', '')::uuid;
      v_qty := (v_line->>'qty')::numeric; v_price := (v_line->>'unit_price')::numeric;
      if v_ing is not null then
        update public.ingredients set current_stock = coalesce(current_stock, 0) - v_qty where id = v_ing
          returning name, unit, current_stock into v_name, v_unit, v_after;
      else
        update public.supplies set current_stock = coalesce(current_stock, 0) - v_qty where id = v_sup
          returning name, unit, current_stock into v_name, v_unit, v_after;
      end if;
      if v_name is null then raise exception 'مادة غير موجودة بالمخزون'; end if;
      insert into public.stock_movements (item_kind, item_id, item_name, delta, stock_after, reason, note)
      values (case when v_ing is not null then 'ingredient' else 'supply' end, coalesce(v_ing, v_sup), v_name, -v_qty, v_after, 'adjust', 'مرتجع للمورّد: ' || left(trim(p_reason), 120));
      v_out := v_out || jsonb_build_object('item_id', coalesce(v_ing, v_sup), 'kind', case when v_ing is not null then 'ingredient' else 'supply' end, 'name', v_name, 'unit', v_unit, 'qty', v_qty, 'unit_price', v_price);
      v_name := null;
    end loop;
    update public.purchase_returns set lines = v_out where id = v_ret;
  end if;

  insert into public.supplier_transactions (supplier_id, type, amount, description, transaction_date, created_by, return_id)
  values (p_supplier_id, 'credit', v_total, case when v_has then 'مرتجع بضاعة' else 'إشعار دائن / خصم' end || ' — ' || left(trim(p_reason), 120), p_date, auth.uid(), v_ret);
  return v_ret;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.void_purchase_return(p_return_id uuid, p_reason text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_r record; v_l jsonb; v_after numeric;
begin
  if not public.is_owner() then raise exception 'إلغاء المرتجع لصاحب المطعم فقط'; end if;
  if length(trim(coalesce(p_reason, ''))) < 3 then raise exception 'سبب الإلغاء مطلوب'; end if;
  select * into v_r from public.purchase_returns where id = p_return_id;
  if v_r.id is null then raise exception 'المرتجع غير موجود'; end if;
  if v_r.status = 'voided' then raise exception 'المرتجع ملغي أصلًا'; end if;
  for v_l in select * from jsonb_array_elements(v_r.lines) loop
    if v_l->>'kind' = 'ingredient' then
      update public.ingredients set current_stock = coalesce(current_stock, 0) + (v_l->>'qty')::numeric where id = (v_l->>'item_id')::uuid returning current_stock into v_after;
    else
      update public.supplies set current_stock = coalesce(current_stock, 0) + (v_l->>'qty')::numeric where id = (v_l->>'item_id')::uuid returning current_stock into v_after;
    end if;
    insert into public.stock_movements (item_kind, item_id, item_name, delta, stock_after, reason, note)
    values (v_l->>'kind', (v_l->>'item_id')::uuid, v_l->>'name', (v_l->>'qty')::numeric, v_after, 'adjust', 'إلغاء مرتجع: ' || left(trim(p_reason), 120));
  end loop;
  delete from public.supplier_transactions where return_id = p_return_id;
  update public.purchase_returns set status = 'voided', void_reason = left(trim(p_reason), 300) where id = p_return_id;
end;
$function$
;

