-- Apply after stock integrity phase 2. No backfill or changes to recorded balances.
-- Rollback restores the previous behavior, including its current-recipe fallback.
begin;
set local lock_timeout='5s';
do $guard$
begin
 if (select prosrc from pg_proc where oid='public._sale_item_stock_change(uuid,numeric,text)'::regprocedure)
    is distinct from $prior$
declare
  v_item public.sale_items%rowtype;
  r record;
  v_q numeric;
  v_after numeric;
  v_note text;
begin
  if coalesce(p_qty, 0) = 0 then return; end if;
  select * into v_item from public.sale_items where id = p_item_id;
  if v_item.id is null then raise exception 'صنف البيع غير موجود'; end if;
  v_note := left(p_note || ': ' || coalesce(v_item.product_name, ''), 300);

  if v_item.stock_v is null then
    perform public._restore_sale_item_stock(v_item.product_id, -p_qty, v_item.addon_ids);
    return;
  end if;

  for r in select * from public.sale_item_stock where sale_item_id = p_item_id order by item_kind, item_id for update loop
    v_q := r.qty_per_unit * p_qty;
    if r.net_qty + v_q < 0 then
      raise exception 'المخزون: محاولة إرجاع «%» أكثر من المخصوم', r.item_name;
    end if;
    if r.item_kind = 'ingredient' then
      update public.ingredients set current_stock = current_stock - v_q
       where id = r.item_id and unit is not distinct from r.unit returning current_stock into v_after;
    else
      update public.supplies set current_stock = current_stock - v_q
       where id = r.item_id and unit is not distinct from r.unit returning current_stock into v_after;
    end if;
    if not found then
      -- المادة انحذفت أو تغيّرت وحدتها بعد البيع: ما منخمّن تحويل. بينكتب للمراجعة والجرد
      perform public._stock_error(p_item_id, 'unit_changed', r.item_name,
        format('الكمية %s %s ما انحسبت على الرصيد: المادة انحذفت أو وحدتها تغيّرت بعد البيع. راجعها بالجرد', -v_q, coalesce(r.unit, '')));
    else
      insert into public.stock_movements (item_kind, item_id, item_name, delta, stock_after, reason, note, sale_item_id)
      values (r.item_kind, r.item_id, r.item_name, -v_q, v_after, 'sale', v_note, p_item_id);
    end if;
    update public.sale_item_stock set net_qty = net_qty + v_q where id = r.id;
  end loop;

  -- سجل المواد فشل وقت البيع بس الخصم صار: منرجع للوصفة الحالية حتى ما تضيع المواد
  if exists (select 1 from public.stock_errors where sale_item_id = p_item_id and context = 'sale_ingredients')
     and not exists (select 1 from public.sale_item_stock where sale_item_id = p_item_id and item_kind = 'ingredient') then
    with d as (
      select x.ingredient_id, sum(x.q) * p_qty q from (
        select pi.ingredient_id, pi.quantity q from public.product_ingredients pi where pi.product_id = v_item.product_id
        union all
        select ai.ingredient_id, ai.quantity from public.addon_ingredients ai
         where ai.addon_id in (select distinct unnest(coalesce(v_item.addon_ids, '{}'::uuid[])))
      ) x group by x.ingredient_id
    ), u as (
      update public.ingredients i set current_stock = i.current_stock - d.q from d where i.id = d.ingredient_id
      returning i.id, i.name, d.q, i.current_stock
    )
    insert into public.stock_movements (item_kind, item_id, item_name, delta, stock_after, reason, note, sale_item_id)
    select 'ingredient', id, name, -q, current_stock, 'sale', v_note, p_item_id from u;
  end if;
end $prior$ then raise exception 'Unexpected stock function revision. Review before applying.'; end if;
end $guard$;
create or replace function public._sale_item_stock_change(p_item_id uuid, p_qty numeric, p_note text)
returns void language plpgsql security definer set search_path to 'public' as $$
declare
  v_item public.sale_items%rowtype;
  r record;
  v_q numeric;
  v_after numeric;
  v_note text;
begin
  if coalesce(p_qty, 0) = 0 then return; end if;
  select * into v_item from public.sale_items where id = p_item_id for update;
  if v_item.id is null then raise exception 'صنف البيع غير موجود'; end if;
  v_note := left(p_note || ': ' || coalesce(v_item.product_name, ''), 300);

  -- Never substitute today's recipe for a missing sale snapshot.
  if v_item.stock_v is distinct from 2 or exists (
    select from public.stock_errors where sale_item_id=p_item_id and context='sale_ingredients'
  ) then
    raise exception 'سجل الخصم الأصلي غير متوفر للصنف «%». راجع المخزون قبل الإلغاء أو تغيير الكمية', v_item.product_name;
  end if;
  if v_item.status <> 'completed' or p_qty < -v_item.qty then
    raise exception 'الصنف ملغى أو الكمية تتجاوز المبيع';
  end if;
  -- A valid product can have no recipe. A recorded deduction without its ledger cannot be ignored.
  if exists (
    select from public.stock_movements m where m.sale_item_id=p_item_id and m.reason='sale' and m.delta<0
    and not exists (select from public.sale_item_stock l where l.sale_item_id=p_item_id and l.item_kind=m.item_kind and l.item_id=m.item_id)
  ) then raise exception 'سجل الخصم غير مكتمل، راجع حركة المخزون'; end if;

  for r in select * from public.sale_item_stock where sale_item_id = p_item_id order by item_kind, item_id for update loop
    v_q := r.qty_per_unit * p_qty;
    if r.net_qty <> r.qty_per_unit * v_item.qty or r.net_qty + v_q < 0 then
      raise exception 'رصيد الخصم لا يطابق كمية البيع للمادة «%»، راجع المخزون', r.item_name;
    end if;
    if r.item_kind = 'ingredient' then
      update public.ingredients set current_stock = current_stock - v_q
       where id = r.item_id and unit is not distinct from r.unit returning current_stock into v_after;
    else
      update public.supplies set current_stock = current_stock - v_q
       where id = r.item_id and unit is not distinct from r.unit returning current_stock into v_after;
    end if;
    if not found then
      raise exception 'المادة «%» محذوفة أو وحدتها تغيّرت، راجع المخزون قبل تعديل البيع', r.item_name;
    else
      insert into public.stock_movements (item_kind, item_id, item_name, delta, stock_after, reason, note, sale_item_id)
      values (r.item_kind, r.item_id, r.item_name, -v_q, v_after, 'sale', v_note, p_item_id);
    end if;
    update public.sale_item_stock set net_qty = net_qty + v_q where id = r.id;
  end loop;
end $$;
revoke all on function public._sale_item_stock_change(uuid,numeric,text) from public,anon,authenticated;
commit;
