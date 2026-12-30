-- ============================================================================
-- سلامة المخزون — المرحلة الثانية
-- ----------------------------------------------------------------------------
-- غير مطبّق على القاعدة الحية لحد موافقة المالك. الرجوع: rollback-stock-integrity-phase2.sql
-- شغّله بعد schema-stock-integrity.sql، وقبل دمج صفحات الواجهة.
--
-- 1) تقسيم الحساب: مرجع ثابت للعملية، ونتيجتها محفوظة، وعدة حسابات بعملية وحدة.
-- 2) تعديل صنف البيع: رقم إصدار للسطر، والتعديل بيغيّر الحقول المقصودة بس.
-- 3) كمية استهلاك المستلزم لكل صنف (supply_qty)، وبتتحوّل مع الدمج.
-- 4) المشتريات بتحفظ معامل التحويل (stock_factor) حتى الإلغاء بعد الدمج يعكس الكمية الصح.
-- 5) هل التكلفة اليدوية شاملة التغليف (cost_manual_has_pack).
-- ما بيغيّر أي رصيد ولا مبلغ ولا فاتورة قديمة. آمن لإعادة التشغيل.
-- ============================================================================
begin;
set local lock_timeout = '5s';

alter table public.products add column if not exists supply_qty numeric(14,3) not null default 1;
alter table public.products drop constraint if exists products_supply_qty_check;
alter table public.products add constraint products_supply_qty_check check (supply_qty > 0);
-- الافتراضي true = نفس الحساب الحالي (اليدوية هي التكلفة الكاملة)
alter table public.products add column if not exists cost_manual_has_pack boolean not null default true;

-- تغيير المستلزم بيرجّع الكمية لـ1 (كمية المستلزم القديم ما إلها معنى على الجديد). الدمج مستثنى
create or replace function public._tg_product_supply_qty() returns trigger
language plpgsql set search_path to 'public' as $$
begin
  if new.cup_supply_id is distinct from old.cup_supply_id and new.supply_qty = old.supply_qty
     and coalesce(current_setting('olv.supply_merge', true), '') <> '1' then
    new.supply_qty := 1;
  end if;
  return new;
end $$;
drop trigger if exists trg_product_supply_qty on public.products;
create trigger trg_product_supply_qty before update of cup_supply_id on public.products
  for each row execute function public._tg_product_supply_qty();

alter table public.sale_items add column if not exists version integer not null default 1;
create or replace function public._tg_sale_item_version() returns trigger
language plpgsql set search_path to 'public' as $$
begin
  if (new.qty, new.unit_price, new.addons_total, new.addon_ids, new.status, new.sale_id)
     is distinct from (old.qty, old.unit_price, old.addons_total, old.addon_ids, old.status, old.sale_id) then
    new.version := old.version + 1;
  end if;
  return new;
end $$;
drop trigger if exists trg_sale_item_version on public.sale_items;
create trigger trg_sale_item_version before update on public.sale_items
  for each row execute function public._tg_sale_item_version();

create table if not exists public.split_log (
  client_ref uuid primary key,
  request jsonb not null,
  result uuid[] not null,
  actor uuid,
  at timestamptz not null default now()
);
alter table public.split_log enable row level security;
drop policy if exists split_log_admin_select on public.split_log;
create policy split_log_admin_select on public.split_log for select using ((select public.is_admin()));
revoke all on public.split_log from anon, authenticated;
grant select on public.split_log to authenticated;

-- معامل تحويل كمية الشراء الأصلية لوحدة المخزون الحالية. unit بتضل وحدة الشراء وقت التسجيل
alter table public.purchases add column if not exists stock_factor numeric not null default 1;
alter table public.purchases add column if not exists stock_unit text;
alter table public.purchases drop constraint if exists purchases_stock_factor_check;
alter table public.purchases add constraint purchases_stock_factor_check check (stock_factor > 0);
alter table public.stock_movements add column if not exists merge_rate numeric;

-- التقارير بتقرأ من هون: الكمية والسعر بوحدة المخزون الحالية. total_amount ما بيتغيّر
create or replace view public.purchases_active with (security_invoker = true) as
select p.id, p.ingredient_id, p.supply_id, p.item_name,
       coalesce(p.stock_unit, p.unit) as unit,
       round(p.quantity * p.stock_factor, 3)::numeric(14,3) as quantity,
       (p.unit_price / p.stock_factor)::numeric(14,5) as unit_price,
       p.supplier_id, p.purchase_date, p.notes, p.expense_id, p.created_by, p.created_at, p.invoice_id,
       (p.list_price / p.stock_factor)::numeric(14,5) as list_price,
       p.total_amount, p.line_tax_rate
  from public.purchases p
  left join public.purchase_invoices i on i.id = p.invoice_id
 where p.invoice_id is null or i.status = 'active';


-- سعر البطاقة قبل أول شراء. NULL تكلفة غير معروفة، والصفر قيمة مستقلة.
-- ما منعبّي أي بيانات تاريخية وقت الترحيل.
alter table public.supplies add column if not exists price_before_buy numeric(14,5);
alter table public.supplies add column if not exists price_before_buy_unit text;
alter table public.ingredients add column if not exists price_before_buy numeric(14,5);
alter table public.ingredients add column if not exists price_before_buy_unit text;

-- record_purchase_invoice بيحدّث الرصيد والسعر قبل إدخال سطر الشراء.
-- التعديل اليدوي للسعر بدون حركة مخزون بيصير هو المرجع الجديد.
create or replace function public._remember_card_price() returns trigger
language plpgsql security definer set search_path to 'public' as $$
begin
  if current_setting('olv.moving_card_price', true) = '1' then return new; end if;
  if new.unit is distinct from old.unit then
    new.price_before_buy := null;
    new.price_before_buy_unit := null;
  elsif new.current_stock is not distinct from old.current_stock then
    if new.unit_price is distinct from old.unit_price then
      new.price_before_buy := new.unit_price;
      new.price_before_buy_unit := new.unit;
    end if;
  elsif new.current_stock > old.current_stock and old.price_before_buy_unit is null then
    -- سعر شراء قديم ما بصير نعتبره سعر بطاقة يدوي.
    if not exists (
      select 1 from public.purchases_active a
      where (case when tg_table_name = 'supplies' then a.supply_id else a.ingredient_id end) = old.id
        and a.unit = old.unit and a.unit_price > 0
    ) then
      new.price_before_buy := old.unit_price;
      new.price_before_buy_unit := old.unit;
    end if;
  end if;
  return new;
end $$;
revoke all on function public._remember_card_price() from public, anon, authenticated;
drop trigger if exists trg_card_price on public.supplies;
create trigger trg_card_price before update of unit_price, unit on public.supplies
  for each row execute function public._remember_card_price();
drop trigger if exists trg_card_price on public.ingredients;
create trigger trg_card_price before update of unit_price, unit on public.ingredients
  for each row execute function public._remember_card_price();

create or replace function public._tg_sale_item_cup() returns trigger
language plpgsql security definer set search_path to 'public' as $$
begin
  -- تقسيم حساب الطاولة: نفس الصنف بس انتقل لحساب ثاني، مش بيع جديد
  if current_setting('olv.tab_split', true) = '1' then return new; end if;
  begin
    with s as (
      update public.supplies s
         set current_stock = s.current_stock - new.qty * p.supply_qty
        from public.products p
       where p.id = new.product_id and p.cup_supply_id = s.id
      returning s.*, p.supply_qty as per_unit
    ), l as (
      insert into public.sale_item_stock (sale_item_id, item_kind, item_id, item_name, unit, qty_per_unit, net_qty, unit_cost, purchase_unit, purchase_unit_factor)
      select new.id, 'supply', s.id, s.name, s.unit, s.per_unit, new.qty * s.per_unit, s.unit_price, s.purchase_unit, s.purchase_unit_factor from s
      returning item_id
    )
    insert into public.stock_movements (item_kind, item_id, item_name, delta, stock_after, reason, note, sale_item_id)
    select 'supply', s.id, s.name, -new.qty * s.per_unit, s.current_stock, 'sale', 'بيع: ' || coalesce(new.product_name, ''), new.id
    from s join l on l.item_id = s.id;
  exception when others then
    perform public._stock_error(new.id, 'sale_supply', new.product_name, sqlerrm); -- البيع ما بيوقف، والخطأ بيبين
  end;
  return new;
end $$;

create or replace function public._restore_sale_item_stock(p_product_id uuid, p_qty numeric, p_addon_ids uuid[])
returns void language plpgsql security definer set search_path to 'public' as $$
declare v_name text;
begin
  select name into v_name from public.products where id = p_product_id;
  with d as (
    select x.ingredient_id, sum(x.q) * p_qty q from (
      select pi.ingredient_id, pi.quantity q from public.product_ingredients pi where pi.product_id = p_product_id
      union all
      -- كل إضافة مرة وحدة، زي ما انخصمت بالبيع
      select ai.ingredient_id, ai.quantity from public.addon_ingredients ai
       where ai.addon_id in (select distinct unnest(coalesce(p_addon_ids, '{}'::uuid[])))
    ) x group by x.ingredient_id
  ), u as (
    update public.ingredients i set current_stock = i.current_stock + d.q
      from d where i.id = d.ingredient_id and d.q <> 0
    returning i.id, i.name, d.q, i.current_stock
  )
  insert into public.stock_movements (item_kind, item_id, item_name, delta, stock_after, reason, note)
  select 'ingredient', id, name, q, current_stock, 'sale', 'إلغاء بيع: ' || coalesce(v_name, '') from u;
  with u as (
    update public.supplies s set current_stock = s.current_stock + p_qty * p.supply_qty
      from public.products p where p.id = p_product_id and p.cup_supply_id = s.id
    returning s.id, s.name, s.current_stock, p_qty * p.supply_qty as q
  )
  insert into public.stock_movements (item_kind, item_id, item_name, delta, stock_after, reason, note)
  select 'supply', id, name, q, current_stock, 'sale', 'إلغاء بيع: ' || coalesce(v_name, '') from u;
end $$;

create or replace function public._split_one(p_sale_id uuid, p_items jsonb)
returns uuid
language plpgsql
security definer set search_path = public
as $$
declare
  v_sale public.sales_entries%rowtype;
  v_new uuid;
  v_el jsonb;
  v_item public.sale_items%rowtype;
  v_qty numeric;
  v_left numeric;
  v_nid uuid;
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
    if v_el ? 'version' and (v_el->>'version')::integer is distinct from v_item.version then
      raise exception 'الصنف تعدّل من جهاز ثاني، حدّث الصفحة وراجع السعر والكمية قبل التقسيم';
    end if;
    if v_el ? 'have' and (v_el->>'have')::numeric is distinct from v_item.qty then
      raise exception 'الكمية تغيّرت من جهاز ثاني (% صارت %)، حدّث الصفحة', v_item.product_name, trim_scale(v_item.qty);
    end if;
    if v_qty is null or v_qty <= 0 or v_qty > v_item.qty or round(v_qty, 3) <> v_qty then
      raise exception 'كميّة غير صالحة لـ %', v_item.product_name;
    end if;
    if v_qty = v_item.qty then
      update public.sale_items set sale_id = v_new where id = v_item.id;
    else
      update public.sale_items set qty = qty - v_qty where id = v_item.id;
      v_nid := gen_random_uuid();
      perform set_config('olv.tab_split', '1', true);
      insert into public.sale_items
      select (jsonb_populate_record(null::public.sale_items,
                to_jsonb(v_item) || jsonb_build_object('id', v_nid, 'sale_id', v_new, 'qty', v_qty))).*;
      perform set_config('olv.tab_split', '0', true);
      -- المخصوم ما بيتغيّر: حصة الكمية المنقولة من السجل بتروح مع السطر الجديد
      insert into public.sale_item_stock (sale_item_id, item_kind, item_id, item_name, unit, qty_per_unit, net_qty, unit_cost, purchase_unit, purchase_unit_factor)
      select v_nid, item_kind, item_id, item_name, unit, qty_per_unit, qty_per_unit * v_qty, unit_cost, purchase_unit, purchase_unit_factor
        from public.sale_item_stock where sale_item_id = v_item.id;
      update public.sale_item_stock set net_qty = net_qty - qty_per_unit * v_qty where sale_item_id = v_item.id;
      insert into public.stock_errors (sale_item_id, context, item_name, detail)
      select v_nid, context, item_name, 'منسوخ مع تقسيم الحساب: ' || detail
        from public.stock_errors where sale_item_id = v_item.id and context = 'sale_ingredients' limit 1;
    end if;
  end loop;

  select coalesce(sum(qty), 0) into v_left from public.sale_items where sale_id = p_sale_id and status <> 'voided';
  if v_left <= 0 then
    raise exception 'اخترت كل الحساب — استخدم «حاسب الطاولة» عادي';
  end if;

  return v_new;
end;
$$;

revoke all on function public._split_one(uuid, jsonb) from public, anon, authenticated;

-- عدة حسابات بعملية وحدة (كلها أو ولا واحد). p_splits: [{sale_id, items:[{id, qty, have, version}]}]
-- نفس المرجع ونفس البيانات = نفس النتيجة بدون تقسيم جديد. نفس المرجع ببيانات ثانية = رفض
create or replace function public.split_table_tabs(p_splits jsonb, p_client_ref uuid default null)
returns uuid[] language plpgsql security definer set search_path to 'public' as $$
declare
  v_log record;
  v_el jsonb;
  v_ids uuid[] := '{}';
begin
  if public.auth_role() is null then raise exception 'غير مصرّح — سجّل دخول بحساب فعّال'; end if;
  if jsonb_typeof(p_splits) is distinct from 'array' or jsonb_array_length(p_splits) = 0 then
    raise exception 'اختار الأصناف اللي بدك تفصلها';
  end if;
  -- صفحة قديمة (أو عملية قديمة بالطابور) بتبعت بلا مرجع: إعادتها بتقسّم مرتين، فبنرفضها
  if p_client_ref is null then raise exception 'نسخة الصفحة قديمة: حدّث الصفحة وأعد التقسيم'; end if;
  if p_client_ref is not null then
    perform pg_advisory_xact_lock(hashtextextended(p_client_ref::text, 0));
    select request, result into v_log from public.split_log where client_ref = p_client_ref;
    if found then
      if v_log.request is distinct from p_splits then raise exception 'مرجع العملية مستعمل ببيانات مختلفة'; end if;
      return v_log.result;
    end if;
  end if;
  -- قفل كل الحسابات بترتيب ثابت قبل أي تغيير
  perform 1 from public.sales_entries
   where id in (select (e->>'sale_id')::uuid from jsonb_array_elements(p_splits) e) order by id for update;
  for v_el in select * from jsonb_array_elements(p_splits) loop
    v_ids := v_ids || public._split_one((v_el->>'sale_id')::uuid, v_el->'items');
  end loop;
  if p_client_ref is not null then
    insert into public.split_log (client_ref, request, result, actor) values (p_client_ref, p_splits, v_ids, auth.uid());
  end if;
  return v_ids;
end $$;
revoke all on function public.split_table_tabs(jsonb, uuid) from public, anon;
grant execute on function public.split_table_tabs(jsonb, uuid) to authenticated;

drop function if exists public.split_table_tab(uuid, jsonb);
create or replace function public.split_table_tab(p_sale_id uuid, p_items jsonb, p_client_ref uuid default null)
returns uuid language sql security definer set search_path to 'public' as $$
  select (public.split_table_tabs(jsonb_build_array(jsonb_build_object('sale_id', p_sale_id, 'items', p_items)), p_client_ref))[1]
$$;
revoke all on function public.split_table_tab(uuid, jsonb, uuid) from public, anon;
grant execute on function public.split_table_tab(uuid, jsonb, uuid) to authenticated;


drop function if exists public.tab_reduce_item(uuid, numeric, text, numeric, uuid);

create or replace function public.tab_reduce_item(
  p_sale_item_id uuid, p_new_qty numeric, p_reason text,
  p_expected_qty numeric default null, p_client_ref uuid default null, p_expected_version integer default null
) returns jsonb
language plpgsql security definer set search_path to 'public' as $$
declare
  v_sale_id uuid;
  v_sale public.sales_entries%rowtype;
  v_item public.sale_items%rowtype;
  v_unit numeric;
  v_log record;
begin
  if public.auth_role() is null then raise exception 'غير مصرّح — سجّل دخول بحساب فعّال'; end if;
  if p_client_ref is not null then
    perform pg_advisory_xact_lock(hashtextextended(p_client_ref::text, 0));
    select sale_item_id, new_qty into v_log from public.sale_edit_log where client_ref = p_client_ref;
    if found then
      if v_log.sale_item_id is distinct from p_sale_item_id then raise exception 'مرجع العملية مستعمل لصنف ثاني'; end if;
      if v_log.new_qty is distinct from p_new_qty then raise exception 'مرجع العملية مستعمل ببيانات مختلفة'; end if;
      return jsonb_build_object('qty', v_log.new_qty, 'repeated', true);
    end if;
  end if;
  if length(trim(coalesce(p_reason, ''))) < 3 then raise exception 'سبب التعديل مطلوب (3 أحرف على الأقل)'; end if;
  -- القفل بنفس ترتيب الإلغاء والتقسيم والتسديد: الطلب أول، بعدين الصنف
  select sale_id into v_sale_id from public.sale_items where id = p_sale_item_id;
  if v_sale_id is null then raise exception 'صنف البيع غير موجود'; end if;
  select * into v_sale from public.sales_entries where id = v_sale_id for update;
  select * into v_item from public.sale_items where id = p_sale_item_id for update;
  if v_sale.id is null or v_item.id is null or v_item.sale_id is distinct from v_sale_id then
    raise exception 'الصنف انتقل لحساب ثاني، حدّث الصفحة';
  end if;
  if v_sale.status is distinct from 'completed' then raise exception 'الطلب ملغى — ما بينعدّل'; end if;
  if not coalesce(v_sale.tab_open, false) then raise exception 'الحساب انسدّد — التعديل لحساب الطاولة المفتوح بس'; end if;
  if v_item.status = 'voided' then raise exception 'الصنف ملغى — ما بينعدّل'; end if;
  -- بلا رقم نسخة ما في طريقة نعرف إذا الشاشة قديمة، وممكن ترجّع سعر أو كمية قديمة
  if p_expected_version is null then raise exception 'نسخة الصفحة قديمة: حدّث الصفحة وأعد التعديل'; end if;
  if p_expected_version is not null and p_expected_version <> v_item.version then
    raise exception 'الصنف تعدّل من جهاز ثاني (الكمية % والسعر %)، حدّث الصفحة وأعد التعديل', trim_scale(v_item.qty), v_item.unit_price;
  end if;
  if p_expected_qty is not null and p_expected_qty <> v_item.qty then
    raise exception 'الكمية تغيّرت من جهاز ثاني (صارت %)، حدّث الصفحة', trim_scale(v_item.qty);
  end if;
  if p_new_qty is null or p_new_qty <= 0 or p_new_qty >= v_item.qty then
    raise exception 'الكمية الجديدة لازم تكون أقل من الحالية (%) وأكبر من صفر. للإلغاء استخدم «شطب»، وللزيادة «زيد طلب»', trim_scale(v_item.qty);
  end if;

  perform public._sale_item_stock_change(p_sale_item_id, p_new_qty - v_item.qty, 'تقليل كمية');
  update public.sale_items set qty = p_new_qty where id = p_sale_item_id;

  v_unit := v_item.unit_price + coalesce(v_item.addons_total, 0);
  insert into public.sale_edit_log (actor, actor_name, sale_id, sale_item_id, product_name, old_qty, new_qty,
                                    old_unit_price, new_unit_price, old_total, new_total, reason, client_ref)
  values (auth.uid(), (select full_name from public.profiles where id = auth.uid()), v_sale_id, p_sale_item_id,
          v_item.product_name, v_item.qty, p_new_qty, v_item.unit_price, v_item.unit_price,
          v_unit * v_item.qty, v_unit * p_new_qty, left(trim(p_reason), 300), p_client_ref);
  return jsonb_build_object('qty', p_new_qty, 'repeated', false);
end $$;

revoke all on function public.tab_reduce_item(uuid, numeric, text, numeric, uuid, integer) from public, anon;
grant execute on function public.tab_reduce_item(uuid, numeric, text, numeric, uuid, integer) to authenticated;

drop function if exists public.edit_sale_item(uuid, numeric, numeric, text, numeric, uuid);

create or replace function public.edit_sale_item(
  p_sale_item_id uuid, p_new_qty numeric, p_new_unit_price numeric default null, p_reason text default null,
  p_expected_qty numeric default null, p_client_ref uuid default null, p_expected_version integer default null
) returns jsonb
language plpgsql security definer set search_path to 'public' as $$
declare
  v_sale_id uuid;
  v_sale public.sales_entries%rowtype;
  v_item public.sale_items%rowtype;
  v_new_price numeric;
  v_old_line numeric;
  v_new_line numeric;
  v_delta numeric;
  v_paid numeric;
  v_gross numeric;
  v_line numeric;
  v_change numeric := 0; -- التغيير الفعلي بالمدفوع
  v_cash numeric;
  v_cash_card numeric;
  v_log record;
begin
  if not public.is_admin() then raise exception 'تعديل الفاتورة بعد البيع للمالك والمدير فقط'; end if;
  if p_client_ref is not null then
    perform pg_advisory_xact_lock(hashtextextended(p_client_ref::text, 0));
    select sale_item_id, new_qty, new_unit_price into v_log from public.sale_edit_log where client_ref = p_client_ref;
    if found then
      if v_log.sale_item_id is distinct from p_sale_item_id then raise exception 'مرجع العملية مستعمل لصنف ثاني'; end if;
      if (p_new_qty is not null and v_log.new_qty <> p_new_qty) or (p_new_unit_price is not null and v_log.new_unit_price <> p_new_unit_price) then
        raise exception 'مرجع العملية مستعمل ببيانات مختلفة';
      end if;
      return jsonb_build_object('ok', true, 'repeated', true);
    end if;
  end if;
  if length(trim(coalesce(p_reason, ''))) < 3 then raise exception 'سبب التعديل مطلوب (3 أحرف على الأقل)'; end if;
  if p_new_qty is not null and (p_new_qty <= 0 or p_new_qty > 1000) then
    raise exception 'الكمية لازم تكون أكبر من صفر (لحذف الصنف استخدم إلغاء الصنف)';
  end if;
  if p_new_unit_price is not null and (p_new_unit_price < 0 or p_new_unit_price > 100000) then raise exception 'سعر غير صالح'; end if;

  select sale_id into v_sale_id from public.sale_items where id = p_sale_item_id;
  if v_sale_id is null then raise exception 'صنف البيع غير موجود'; end if;
  select * into v_sale from public.sales_entries where id = v_sale_id for update;
  select * into v_item from public.sale_items where id = p_sale_item_id for update;
  if v_sale.id is null or v_item.id is null or v_item.sale_id is distinct from v_sale_id then
    raise exception 'الصنف انتقل لحساب ثاني، حدّث الصفحة';
  end if;
  if v_sale.status = 'voided' then raise exception 'الطلب ملغى — ما بينعدّل'; end if;
  if v_item.status = 'voided' then raise exception 'الصنف ملغى — ما بينعدّل'; end if;
  -- بلا رقم نسخة ما في طريقة نعرف إذا الشاشة قديمة، وممكن ترجّع سعر أو كمية قديمة
  if p_expected_version is null then raise exception 'نسخة الصفحة قديمة: حدّث الصفحة وأعد التعديل'; end if;
  if p_expected_version is not null and p_expected_version <> v_item.version then
    raise exception 'الصنف تعدّل من جهاز ثاني (الكمية % والسعر %)، حدّث الصفحة وأعد التعديل', trim_scale(v_item.qty), v_item.unit_price;
  end if;
  if p_expected_qty is not null and p_expected_qty <> v_item.qty then
    raise exception 'الكمية تغيّرت من جهاز ثاني (صارت %)، حدّث الصفحة', trim_scale(v_item.qty);
  end if;
  p_new_qty := coalesce(p_new_qty, v_item.qty); -- فاضي = ما بدّو يغيّرها
  v_new_price := coalesce(p_new_unit_price, v_item.unit_price);
  if p_new_qty = v_item.qty and v_new_price = v_item.unit_price then raise exception 'ما في أي تغيير'; end if;

  v_old_line := (v_item.unit_price + coalesce(v_item.addons_total, 0)) * v_item.qty;
  v_new_line := (v_new_price + coalesce(v_item.addons_total, 0)) * p_new_qty;
  v_delta := round(v_new_line, 2) - round(v_old_line, 2);

  perform public._sale_item_stock_change(p_sale_item_id, p_new_qty - v_item.qty, 'تعديل كمية');

  if not coalesce(v_sale.tab_open, false) and v_delta <> 0 then
    v_paid := v_sale.cash_amount + v_sale.card_amount + v_sale.delivery_amount;
    v_gross := v_paid + coalesce(v_sale.discount_amount, 0);
    if v_delta < 0 then
      v_line := least(v_gross, -v_delta);
      if v_gross > 0 then
        v_change := -round(v_line * v_paid / v_gross, 2);
        if v_paid > 0 then
          -- الدفع المختلط بيتوزّع بالتناسب، والتقريب تراكمي حتى ما يضيع قرش
          v_cash := round(-v_change * v_sale.cash_amount / v_paid, 2);
          v_cash_card := round(-v_change * (v_sale.cash_amount + v_sale.card_amount) / v_paid, 2);
          v_sale.cash_amount := v_sale.cash_amount - v_cash;
          v_sale.card_amount := v_sale.card_amount - (v_cash_card - v_cash);
          v_sale.delivery_amount := v_sale.delivery_amount - (-v_change - v_cash_card);
        end if;
        v_sale.discount_amount := coalesce(v_sale.discount_amount, 0) - (v_line + v_change);
      end if;
    else
      -- الزيادة بنفس نسبة الخصم، وعلى قناة الدفع الأكبر
      v_change := case when v_gross > 0 then round(v_delta * v_paid / v_gross, 2) else v_delta end;
      v_sale.discount_amount := coalesce(v_sale.discount_amount, 0) + (v_delta - v_change);
      if v_sale.cash_amount >= v_sale.card_amount and v_sale.cash_amount >= v_sale.delivery_amount then
        v_sale.cash_amount := v_sale.cash_amount + v_change;
      elsif v_sale.card_amount >= v_sale.delivery_amount then
        v_sale.card_amount := v_sale.card_amount + v_change;
      else
        v_sale.delivery_amount := v_sale.delivery_amount + v_change;
      end if;
    end if;
    update public.sales_entries
       set cash_amount = v_sale.cash_amount, card_amount = v_sale.card_amount,
           delivery_amount = v_sale.delivery_amount, discount_amount = v_sale.discount_amount
     where id = v_sale_id;
    perform public._loyalty_apply(v_sale.customer_phone, null, 0, v_change, trunc(v_change)::integer);
  end if;

  update public.sale_items set qty = p_new_qty, unit_price = v_new_price where id = p_sale_item_id;

  insert into public.sale_edit_log (actor, actor_name, sale_id, sale_item_id, product_name, old_qty, new_qty,
                                    old_unit_price, new_unit_price, old_total, new_total, reason, client_ref)
  values (auth.uid(), (select full_name from public.profiles where id = auth.uid()), v_sale_id, p_sale_item_id,
          v_item.product_name, v_item.qty, p_new_qty, v_item.unit_price, v_new_price, v_old_line, v_new_line,
          left(trim(p_reason), 300), p_client_ref);
  return jsonb_build_object('ok', true, 'repeated', false);
end $$;

revoke all on function public.edit_sale_item(uuid, numeric, numeric, text, numeric, uuid, integer) from public, anon;
grant execute on function public.edit_sale_item(uuid, numeric, numeric, text, numeric, uuid, integer) to authenticated;

-- مستندات الصنف المدموج: المشتريات والطلبيات والمرتجعات بتتحوّل للوحدة الجديدة
create or replace function public._merge_stock_documents(p_kind text, p_from uuid, p_into uuid, p_rate numeric, p_from_unit text, p_name text, p_unit text)
returns void language plpgsql security definer set search_path to 'public' as $$
begin
  -- وحدة الشراء مختلفة عن وحدة المادة قبل الدمج = المعامل مجهول، وبتتعلّم للمراجعة اليدوية
  update public.purchases
     set stock_unit = case when coalesce(stock_unit, unit) = p_from_unit then p_unit else 'غير معروفة' end,
         stock_factor = stock_factor * p_rate,
         supply_id = case when p_kind = 'supply' then p_into end,
         ingredient_id = case when p_kind = 'ingredient' then p_into end
   where case when p_kind = 'supply' then supply_id else ingredient_id end = p_from;
  update public.purchase_order_lines
     set supply_id = case when p_kind = 'supply' then p_into end,
         ingredient_id = case when p_kind = 'ingredient' then p_into end,
         factor = factor * p_rate, stock_unit = p_unit
   where case when p_kind = 'supply' then supply_id else ingredient_id end = p_from;
  update public.purchase_returns r
     set lines = (select jsonb_agg(case when l->>'item_id' = p_from::text and l->>'kind' = p_kind
                    then l || jsonb_build_object('item_id', p_into, 'name', p_name, 'unit', p_unit,
                           'qty', (l->>'qty')::numeric * p_rate, 'unit_price', (l->>'unit_price')::numeric / p_rate)
                    else l end order by n)
                  from jsonb_array_elements(r.lines) with ordinality x(l, n))
   where r.lines @> jsonb_build_array(jsonb_build_object('item_id', p_from));
end $$;
revoke all on function public._merge_stock_documents(text, uuid, uuid, numeric, text, text, text) from public, anon, authenticated;


-- الدمج بمعامل بيطلّع أكثر من 3 منازل بيخلي الإلغاء بعده يطلع غلط (150.0005 بدل 150)، فبنرفضه قبل ما نلمس إشي
create or replace function public._merge_check_precision(p_kind text, p_from uuid, p_rate numeric)
returns void language plpgsql security definer set search_path to 'public' as $$
begin
  if p_rate = 1 then return; end if;
  if exists (
    select 1 from (
      select current_stock q from public.supplies where p_kind = 'supply' and id = p_from
      union all select current_stock from public.ingredients where p_kind = 'ingredient' and id = p_from
      union all select quantity * stock_factor from public.purchases where case when p_kind = 'supply' then supply_id else ingredient_id end = p_from
      union all select delta from public.stock_movements where item_kind = p_kind and item_id = p_from
      union all select net_qty from public.sale_item_stock where item_kind = p_kind and item_id = p_from
      union all select qty_per_unit from public.sale_item_stock where item_kind = p_kind and item_id = p_from
      union all select (l->>'qty')::numeric from public.purchase_returns r, jsonb_array_elements(r.lines) l
                 where l->>'kind' = p_kind and l->>'item_id' = p_from::text
    ) x where round(q * p_rate, 3) <> q * p_rate
  ) then
    raise exception 'ما بقدر أدمج بمعامل %: في كمية بتضيع بالتقريب (أكثر من 3 منازل). ما تغيّر إشي', trim_scale(p_rate);
  end if;
end $$;
revoke all on function public._merge_check_precision(text, uuid, numeric) from public, anon, authenticated;

CREATE OR REPLACE FUNCTION public.merge_supplies(p_from uuid, p_into uuid, p_rate numeric DEFAULT 1)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
  SET search_path TO 'public'
AS $$
declare
f record; t record; v_moved numeric; v_hist numeric; n_prod int := 0; n_pur int := 0;
begin
  if not public.is_owner() then raise exception 'دمج المستلزمات لصاحب المطعم فقط'; end if;
  if p_from is null or p_into is null or p_from = p_into then raise exception 'اختر مستلزمين مختلفين'; end if;
  if p_rate is null or p_rate <= 0 or p_rate > 100000 then raise exception 'معامل التحويل غير صالح'; end if;
  select * into f from public.supplies where id = p_from for update;
  select * into t from public.supplies where id = p_into for update;
  if f.id is null or t.id is null then raise exception 'مستلزم غير موجود'; end if;
  -- معامل ما بيعطي كمية استهلاك دقيقة (3 منازل) = ما منقدر نضمن التحويل
  if exists (select 1 from public.products where cup_supply_id = p_from and round(supply_qty * p_rate, 3) <> supply_qty * p_rate) then
    raise exception 'ما بقدر أدمج بمعامل %: كمية استهلاك أحد الأصناف بتطلع كسر غير دقيق', trim_scale(p_rate);
  end if;
  perform public._merge_check_precision('supply', p_from, p_rate);
  -- احفظ مرجع الوجهة قبل نقل المشتريات، حتى لو كان معامل التحويل مختلفًا.
  if t.price_before_buy_unit is null and not exists (
    select 1 from public.purchases_active where supply_id = p_into and unit = t.unit and unit_price > 0
  ) then
    update public.supplies set price_before_buy = t.unit_price, price_before_buy_unit = t.unit where id = p_into;
  end if;
  v_moved := round(coalesce(f.current_stock, 0) * p_rate, 3);
  perform set_config('olv.supply_merge', '1', true);
  update public.products set cup_supply_id = p_into, supply_qty = supply_qty * p_rate where cup_supply_id = p_from;
  get diagnostics n_prod = row_count;
  perform set_config('olv.supply_merge', '0', true);
  select count(*) into n_pur from public.purchases where supply_id = p_from;
      delete from public.supplier_items s where s.supply_id = p_from
    and exists (select 1 from public.supplier_items x where x.supplier_id = s.supplier_id and x.supply_id = p_into);
  update public.supplier_items set supply_id = p_into where supply_id = p_from;
  update public.item_barcodes set item_id = p_into where item_kind = 'supply' and item_id = p_from;
  -- سجل الحركات بينتقل ومعه التحويل (merge_rate بيبيّن المعامل المطبّق)، حتى مجموع الحركات يضل يطابق الرصيد
  select coalesce(sum(delta), 0) * p_rate into v_hist from public.stock_movements where item_kind = 'supply' and item_id = p_from;
  update public.stock_movements
     set item_id = p_into, item_name = t.name, delta = delta * p_rate, stock_after = stock_after * p_rate,
         merge_rate = coalesce(merge_rate, 1) * p_rate
   where item_kind = 'supply' and item_id = p_from;
  perform public._merge_stock_documents('supply', p_from, p_into, p_rate, f.unit, t.name, t.unit);
  perform public._merge_sale_item_stock('supply', p_from, p_into, p_rate, t.name, t.unit);
  perform set_config('olv.moving_card_price', '1', true);
  update public.supplies set
  current_stock = coalesce(current_stock, 0) + v_moved,
  unit_price = case when coalesce(unit_price, 0) > 0 then unit_price when coalesce(f.unit_price, 0) > 0 then f.unit_price / p_rate else unit_price end,
  low_stock_threshold = greatest(coalesce(low_stock_threshold, 0), round(coalesce(f.low_stock_threshold, 0) * p_rate, 3))
    where id = p_into;
  perform set_config('olv.moving_card_price', '0', true);
  insert into public.stock_movements (item_kind, item_id, item_name, delta, stock_after, reason, note)
  select 'supply', p_into, t.name, v_moved - v_hist, current_stock, 'adjust', left('دمج «' || f.name || '» بهالمستلزم', 300)
    from public.supplies where id = p_into;
  delete from public.supplies where id = p_from;
  return jsonb_build_object('from', f.name, 'into', t.name, 'stock_moved', v_moved, 'recipes', n_prod, 'purchases', n_pur);
end $$;

CREATE OR REPLACE FUNCTION public.merge_ingredients(p_from uuid, p_into uuid, p_rate numeric DEFAULT 1)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
  SET search_path TO 'public'
AS $$
declare
f record; t record; r record; v_moved numeric; v_hist numeric;
n_prod int := 0; n_add int := 0; n_pur int := 0;
begin
  if not public.is_owner() then raise exception 'دمج المواد لصاحب المطعم فقط'; end if;
  if p_from is null or p_into is null or p_from = p_into then raise exception 'اختر مادتين مختلفتين'; end if;
  if p_rate is null or p_rate <= 0 or p_rate > 100000 then raise exception 'معامل التحويل غير صالح'; end if;
  select * into f from public.ingredients where id = p_from for update;
  select * into t from public.ingredients where id = p_into for update;
  if f.id is null or t.id is null then raise exception 'مادة غير موجودة'; end if;
  if coalesce(f.menu_enabled, false) then raise exception 'المادة «%» عليها بطاقة منيو، فك الربط أول', f.name; end if;
  if exists (select 1 from (select quantity q from public.product_ingredients where ingredient_id = p_from
                             union all select quantity from public.addon_ingredients where ingredient_id = p_from) x
             where round(q * p_rate, 3) <> q * p_rate or (q > 0 and q * p_rate = 0)) then
    raise exception 'ما بقدر أدمج بمعامل %: كمية مادة بإحدى الوصفات بتضيع بالتقريب (3 منازل)', trim_scale(p_rate);
  end if;
  perform public._merge_check_precision('ingredient', p_from, p_rate);
  -- احفظ مرجع الوجهة قبل نقل المشتريات، حتى لو كان معامل التحويل مختلفًا.
  if t.price_before_buy_unit is null and not exists (
    select 1 from public.purchases_active where ingredient_id = p_into and unit = t.unit and unit_price > 0
  ) then
    update public.ingredients set price_before_buy = t.unit_price, price_before_buy_unit = t.unit where id = p_into;
  end if;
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
  select count(*) into n_pur from public.purchases where ingredient_id = p_from;
      delete from public.supplier_items s where s.ingredient_id = p_from
    and exists (select 1 from public.supplier_items x where x.supplier_id = s.supplier_id and x.ingredient_id = p_into);
  update public.supplier_items set ingredient_id = p_into where ingredient_id = p_from;
  update public.item_barcodes set item_id = p_into where item_kind = 'ingredient' and item_id = p_from;
  -- سجل الحركات بينتقل ومعه التحويل (merge_rate بيبيّن المعامل المطبّق)، حتى مجموع الحركات يضل يطابق الرصيد
  select coalesce(sum(delta), 0) * p_rate into v_hist from public.stock_movements where item_kind = 'ingredient' and item_id = p_from;
  update public.stock_movements
     set item_id = p_into, item_name = t.name, delta = delta * p_rate, stock_after = stock_after * p_rate,
         merge_rate = coalesce(merge_rate, 1) * p_rate
   where item_kind = 'ingredient' and item_id = p_from;
  perform public._merge_stock_documents('ingredient', p_from, p_into, p_rate, f.unit, t.name, t.unit);
  perform public._merge_sale_item_stock('ingredient', p_from, p_into, p_rate, t.name, t.unit);
  perform set_config('olv.moving_card_price', '1', true);
  update public.ingredients set
  current_stock = coalesce(current_stock, 0) + v_moved,
  unit_price = case when coalesce(unit_price, 0) > 0 then unit_price when coalesce(f.unit_price, 0) > 0 then f.unit_price / p_rate else unit_price end,
  low_stock_threshold = greatest(coalesce(low_stock_threshold, 0), round(coalesce(f.low_stock_threshold, 0) * p_rate, 3))
    where id = p_into;
  perform set_config('olv.moving_card_price', '0', true);
  insert into public.stock_movements (item_kind, item_id, item_name, delta, stock_after, reason, note)
  select 'ingredient', p_into, t.name, v_moved - v_hist, current_stock, 'adjust', left('دمج «' || f.name || '» بهالمادة', 300)
    from public.ingredients where id = p_into;
  delete from public.ingredients where id = p_from;
  return jsonb_build_object('from', f.name, 'into', t.name, 'stock_moved', v_moved, 'recipes', n_prod + n_add, 'purchases', n_pur);
end $$;

CREATE OR REPLACE FUNCTION public.void_purchase_invoice(p_invoice_id uuid, p_reason text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
  SET search_path TO 'public'
AS $$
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
  -- وحدة المادة تغيّرت بعد الشراء بدون معامل تحويل معروف: ما منخمّن
  select * into v_p from (
    select p.item_name, p.unit, coalesce(s.unit, i.unit) now_unit
      from public.purchases p
      left join public.supplies s on s.id = p.supply_id
      left join public.ingredients i on i.id = p.ingredient_id
     where p.invoice_id = p_invoice_id and coalesce(s.id, i.id) is not null
       and coalesce(p.stock_unit, p.unit) is distinct from coalesce(s.unit, i.unit)
     limit 1) x;
  if found then
    raise exception 'بدها مراجعة يدوية: «%» انشرت بوحدة «%» وهلأ وحدتها «%» وما في معامل تحويل محفوظ. ما انلغى ولا تعدّل شي — صحّح الرصيد بالجرد',
      v_p.item_name, v_p.unit, v_p.now_unit;
  end if;
  update public.purchase_invoices
    set status = 'voided', void_reason = left(trim(p_reason), 300), voided_by = auth.uid(), voided_at = now(), expense_id = null
    where id = p_invoice_id;
  for v_p in select * from public.purchases where invoice_id = p_invoice_id loop
    -- التكلفة بترجع لآخر شراء فعّال لنفس الصنف (أو لسعر البطاقة المحفوظ بنفس الوحدة)
    if v_p.ingredient_id is not null then
      update public.ingredients i
        set current_stock = i.current_stock - v_p.quantity * v_p.stock_factor,
      unit_price = coalesce((
      select p.unit_price / p.stock_factor from public.purchases p
        left join public.purchase_invoices pi on pi.id = p.invoice_id
        where p.ingredient_id = v_p.ingredient_id and coalesce(p.stock_unit, p.unit) = i.unit and p.invoice_id is distinct from p_invoice_id
        and (p.invoice_id is null or pi.status = 'active') and p.unit_price > 0
        order by p.purchase_date desc, p.created_at desc limit 1
      ), case
        when i.price_before_buy_unit = i.unit then i.price_before_buy
        -- فاتورة أقدم من الترحيل: لا نعيد استعمال سعر السطر الملغى.
        when not exists (
          select 1 from public.purchases x where x.invoice_id = p_invoice_id
            and x.ingredient_id = i.id and x.unit_price > 0
            and round(x.unit_price / x.stock_factor, 5) = i.unit_price
        ) then i.unit_price
      end)
        where i.id = v_p.ingredient_id;
    elsif v_p.supply_id is not null then
      update public.supplies s
        set current_stock = s.current_stock - v_p.quantity * v_p.stock_factor,
      unit_price = coalesce((
      select p.unit_price / p.stock_factor from public.purchases p
        left join public.purchase_invoices pi on pi.id = p.invoice_id
        where p.supply_id = v_p.supply_id and coalesce(p.stock_unit, p.unit) = s.unit and p.invoice_id is distinct from p_invoice_id
        and (p.invoice_id is null or pi.status = 'active') and p.unit_price > 0
        order by p.purchase_date desc, p.created_at desc limit 1
      ), case
        when s.price_before_buy_unit = s.unit then s.price_before_buy
        -- فاتورة أقدم من الترحيل: لا نعيد استعمال سعر السطر الملغى.
        when not exists (
          select 1 from public.purchases x where x.invoice_id = p_invoice_id
            and x.supply_id = s.id and x.unit_price > 0
            and round(x.unit_price / x.stock_factor, 5) = s.unit_price
        ) then s.unit_price
      end)
        where s.id = v_p.supply_id;
    end if;
  end loop;
  delete from public.supplier_transactions where invoice_id = p_invoice_id;
  if v_inv.expense_id is not null then
    delete from public.expenses where id = v_inv.expense_id;
  end if;
end;
$$;

CREATE OR REPLACE FUNCTION public._tg_purchase_void_movement()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare r record; v_name text; v_after numeric; v_kind text; v_id uuid;
begin
  if new.status = 'voided' and old.status is distinct from 'voided' then
    for r in select ingredient_id, supply_id, quantity * stock_factor as q,
                    sum(quantity * stock_factor) over (partition by ingredient_id, supply_id order by id) as cum
               from public.purchases where invoice_id = new.id order by id loop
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
      values (v_kind, v_id, v_name, -r.q, v_after - r.cum, 'purchase', 'إلغاء فاتورة شراء #' || coalesce(new.doc_no::text, ''));
    end loop;
  end if;
  return new;
end $function$;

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

  -- سطر اتحوّلت وحدته بعد دمج: لازم الشاشة تبعت الكمية بالوحدة الجديدة (converted)، وإلا بتنكتب بالقديمة
  if exists (select 1 from public.purchases p where p.invoice_id = p_invoice_id and p.stock_factor <> 1
             and not exists (select 1 from jsonb_array_elements(p_lines) l
                  where coalesce(nullif(l->>'supply_id', ''), nullif(l->>'ingredient_id', ''))::uuid = coalesce(p.supply_id, p.ingredient_id)
                    and coalesce((l->>'converted')::boolean, false))) then
    raise exception 'هالفاتورة فيها أصناف تحوّلت وحدتها بعد دمج: حدّث الصفحة وافتح التعديل من جديد';
  end if;

  perform public.void_purchase_invoice(p_invoice_id, 'تعديل الفاتورة');

  v_new := public.record_purchase_invoice(
    p_supplier_id, p_invoice_no, p_invoice_date, p_paid, p_notes, p_attachment, p_lines,
    p_discount_amount, p_discount_pct, p_tax_rate, p_tax_inclusive, p_tax_recoverable
  );
  update public.purchase_invoices set replaced_by = v_new where id = p_invoice_id;
  return v_new;
end;
$function$;

notify pgrst, 'reload schema';
commit;
