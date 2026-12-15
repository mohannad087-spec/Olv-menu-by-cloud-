-- دمج مستلزمين مكررين (مثل merge_ingredients لكن لجدول supplies): صاحب المطعم فقط.
-- بينقل الرصيد (× معامل التحويل) والمشتريات والموردين والباركودات والحركات والأصناف المربوطة بالمستلزم، وبيحذف المدموج.
create or replace function public.merge_supplies(p_from uuid, p_into uuid, p_rate numeric default 1)
returns jsonb language plpgsql security definer set search_path to 'public' as $$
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
