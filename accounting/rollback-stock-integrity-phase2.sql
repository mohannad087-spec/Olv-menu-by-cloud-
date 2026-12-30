-- رجوع عن schema-stock-integrity-phase2.sql: بيرجّع دوال المرحلة الأولى بالضبط.
-- الأعمدة والجداول الجديدة بتضل (ما بتضر)، وما بينلمس أي رصيد أو مبلغ.
-- ارجع أول لصفحات الواجهة القديمة (revert)، وبعدين شغّل هالملف.
begin;
set local lock_timeout = '5s';
-- لو صار دمج بمعامل بعد التفعيل، الدوال القديمة بتحسب غلط: الرجوع بينرفض بدل ما يخرّب
do $$ begin
  if exists (select 1 from public.products where supply_qty <> 1) or exists (select 1 from public.purchases where stock_factor <> 1) then
    raise exception 'في أصناف أو مشتريات تحوّلت وحدتها بعد التفعيل؛ الرجوع لهالنقطة غير آمن';
  end if;
end $$;
drop trigger if exists trg_card_price on public.supplies;
drop trigger if exists trg_card_price on public.ingredients;
drop function if exists public._remember_card_price();
drop trigger if exists trg_product_supply_qty on public.products;
drop trigger if exists trg_sale_item_version on public.sale_items;
drop function if exists public._tg_product_supply_qty();
drop function if exists public._tg_sale_item_version();


create or replace function public._tg_sale_item_cup() returns trigger
language plpgsql security definer set search_path to 'public' as $$
begin
  -- تقسيم حساب الطاولة: نفس الصنف بس انتقل لحساب ثاني، مش بيع جديد
  if current_setting('olv.tab_split', true) = '1' then return new; end if;
  begin
    with s as (
      update public.supplies s
         set current_stock = s.current_stock - new.qty
        from public.products p
       where p.id = new.product_id and p.cup_supply_id = s.id
      returning s.*
    ), l as (
      insert into public.sale_item_stock (sale_item_id, item_kind, item_id, item_name, unit, qty_per_unit, net_qty, unit_cost, purchase_unit, purchase_unit_factor)
      select new.id, 'supply', s.id, s.name, s.unit, 1, new.qty, s.unit_price, s.purchase_unit, s.purchase_unit_factor from s
      returning item_id
    )
    insert into public.stock_movements (item_kind, item_id, item_name, delta, stock_after, reason, note, sale_item_id)
    select 'supply', s.id, s.name, -new.qty, s.current_stock, 'sale', 'بيع: ' || coalesce(new.product_name, ''), new.id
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
    update public.supplies s set current_stock = s.current_stock + p_qty
      from public.products p where p.id = p_product_id and p.cup_supply_id = s.id
    returning s.id, s.name, s.current_stock
  )
  insert into public.stock_movements (item_kind, item_id, item_name, delta, stock_after, reason, note)
  select 'supply', id, name, p_qty, current_stock, 'sale', 'إلغاء بيع: ' || coalesce(v_name, '') from u;
end $$;

drop function if exists public.split_table_tabs(jsonb, uuid);
drop function if exists public.split_table_tab(uuid, jsonb, uuid);

create or replace function public.split_table_tab(p_sale_id uuid, p_items jsonb)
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
    if v_qty is null or v_qty <= 0 or v_qty > v_item.qty then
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

drop function if exists public._split_one(uuid, jsonb);

drop function if exists public.tab_reduce_item(uuid, numeric, text, numeric, uuid, integer);

create or replace function public.tab_reduce_item(
  p_sale_item_id uuid, p_new_qty numeric, p_reason text,
  p_expected_qty numeric default null, p_client_ref uuid default null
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

revoke all on function public.tab_reduce_item(uuid, numeric, text, numeric, uuid) from public, anon;
grant execute on function public.tab_reduce_item(uuid, numeric, text, numeric, uuid) to authenticated;

drop function if exists public.edit_sale_item(uuid, numeric, numeric, text, numeric, uuid, integer);

create or replace function public.edit_sale_item(
  p_sale_item_id uuid, p_new_qty numeric, p_new_unit_price numeric default null, p_reason text default null,
  p_expected_qty numeric default null, p_client_ref uuid default null
) returns void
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
    select sale_item_id into v_log from public.sale_edit_log where client_ref = p_client_ref;
    if found then
      if v_log.sale_item_id is distinct from p_sale_item_id then raise exception 'مرجع العملية مستعمل لصنف ثاني'; end if;
      return;
    end if;
  end if;
  if length(trim(coalesce(p_reason, ''))) < 3 then raise exception 'سبب التعديل مطلوب (3 أحرف على الأقل)'; end if;
  if p_new_qty is null or p_new_qty <= 0 or p_new_qty > 1000 then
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
  if p_expected_qty is not null and p_expected_qty <> v_item.qty then
    raise exception 'الكمية تغيّرت من جهاز ثاني (صارت %)، حدّث الصفحة', trim_scale(v_item.qty);
  end if;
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
end $$;

revoke all on function public.edit_sale_item(uuid, numeric, numeric, text, numeric, uuid) from public, anon;
grant execute on function public.edit_sale_item(uuid, numeric, numeric, text, numeric, uuid) to authenticated;

CREATE OR REPLACE FUNCTION public.merge_supplies(p_from uuid, p_into uuid, p_rate numeric DEFAULT 1)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
  SET search_path TO 'public'
AS $$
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
  perform public._merge_sale_item_stock('supply', p_from, p_into, p_rate, t.name, t.unit);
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
end $$;

CREATE OR REPLACE FUNCTION public.merge_ingredients(p_from uuid, p_into uuid, p_rate numeric DEFAULT 1)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
  SET search_path TO 'public'
AS $$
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
  perform public._merge_sale_item_stock('ingredient', p_from, p_into, p_rate, t.name, t.unit);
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
        and (p.invoice_id is null or pi.status = 'active') and p.unit_price > 0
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
        and (p.invoice_id is null or pi.status = 'active') and p.unit_price > 0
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

drop function if exists public._merge_stock_documents(text, uuid, uuid, numeric, text, text, text);
drop function if exists public._merge_check_precision(text, uuid, numeric);

notify pgrst, 'reload schema';
commit;
