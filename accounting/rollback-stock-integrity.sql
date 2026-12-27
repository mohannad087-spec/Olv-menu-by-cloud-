-- ============================================================================
-- الرجوع عن schema-stock-integrity.sql: بيرجّع الدوال زي ما كانت بالقاعدة الحية 2026-12-27 بالضبط.
-- * ما بيمس الأرصدة ولا المبالغ. جداول السجل (sale_item_stock, stock_errors) والأعمدة بتضل: فيها تاريخ، ووجودها ما بيأثر.
-- * بعد الرجوع: الإلغاء بيرجع يحسب من الوصفة الحالية، وtab_reduce_item بتختفي (ما كانت موجودة).
-- * السطور اللي بتنباع بعد الرجوع بتنكتب stock_v فاضي، فلو رجعت شغّلت الإصلاح بعدها بتنعامل صح.
-- ============================================================================
begin;
set local lock_timeout = '5s';
alter table public.sale_items alter column stock_v drop default;
drop function if exists public.tab_reduce_item(uuid, numeric, text, numeric, uuid);
drop function if exists public.edit_sale_item(uuid, numeric, numeric, text, numeric, uuid);

CREATE OR REPLACE FUNCTION public._tg_sale_item_cup()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
  SET search_path TO 'public'
AS $$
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
end $$;

CREATE OR REPLACE FUNCTION public._tg_sale_item_movement()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
  SET search_path TO 'public'
AS $$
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
end $$;

CREATE OR REPLACE FUNCTION public._restore_sale_item_stock(p_product_id uuid, p_qty numeric, p_addon_ids uuid[])
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
  SET search_path TO 'public'
AS $$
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
end $$;

CREATE OR REPLACE FUNCTION public.void_sale(p_sale_id uuid, p_reason text DEFAULT NULL::text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
  SET search_path TO 'public'
AS $$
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
$$;

CREATE OR REPLACE FUNCTION public.void_sale_item(p_sale_item_id uuid, p_reason text DEFAULT NULL::text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
  SET search_path TO 'public'
AS $$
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
$$;

CREATE OR REPLACE FUNCTION public.edit_sale_item(p_sale_item_id uuid, p_new_qty numeric, p_new_unit_price numeric DEFAULT NULL::numeric, p_reason text DEFAULT NULL::text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
  SET search_path TO 'public'
AS $$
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
$$;

CREATE OR REPLACE FUNCTION public.split_table_tab(p_sale_id uuid, p_items jsonb)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
  SET search_path TO 'public'
AS $$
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
$$;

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
$$;

revoke all on function public.edit_sale_item(uuid, numeric, numeric, text) from public, anon;
grant execute on function public.edit_sale_item(uuid, numeric, numeric, text) to authenticated;
drop function if exists public._sale_item_stock_change(uuid, numeric, text);
drop function if exists public._merge_sale_item_stock(text, uuid, uuid, numeric, text, text);
drop function if exists public._stock_error(uuid, text, text, text);
notify pgrst, 'reload schema';
commit;
