-- دمج مادتين خام مكررتين بمادة وحدة (للمالك فقط)
-- merge_ingredients(p_from, p_into, p_rate):
--   • رصيد «p_from» بينضاف لـ«p_into» (× p_rate لو وحداتهم مختلفة، مثال: لتر → قطعة)
--   • الوصفات (الأصناف والإضافات) بتنتقل، وإذا الصنف أصلًا بيستخدم المادتين بتنجمع كمياتهم
--   • المشتريات والباركود وطلبات الموردين وسجل الحركات بينتقلوا للمادة الباقية
--   • سطر «تعديل» بسجل الحركات بيوثّق الدمج، وبعدها بتنحذف المادة المدموجة
-- بترفض إذا المادة المدموجة فيها بطاقة منيو (menu_enabled)، فك الربط أول.
create or replace function public.merge_ingredients(p_from uuid, p_into uuid, p_rate numeric default 1)
returns jsonb
language plpgsql security definer set search_path to 'public' as $$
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

  -- وصفات الأصناف
  for r in select * from public.product_ingredients where ingredient_id = p_from loop
    if exists (select 1 from public.product_ingredients where product_id = r.product_id and ingredient_id = p_into) then
      update public.product_ingredients set quantity = quantity + r.quantity * p_rate where product_id = r.product_id and ingredient_id = p_into;
      delete from public.product_ingredients where id = r.id;
    else
      update public.product_ingredients set ingredient_id = p_into, quantity = r.quantity * p_rate where id = r.id;
    end if;
    n_prod := n_prod + 1;
  end loop;
  -- وصفات الإضافات
  for r in select * from public.addon_ingredients where ingredient_id = p_from loop
    if exists (select 1 from public.addon_ingredients where addon_id = r.addon_id and ingredient_id = p_into) then
      update public.addon_ingredients set quantity = quantity + r.quantity * p_rate where addon_id = r.addon_id and ingredient_id = p_into;
      delete from public.addon_ingredients where id = r.id;
    else
      update public.addon_ingredients set ingredient_id = p_into, quantity = r.quantity * p_rate where id = r.id;
    end if;
    n_add := n_add + 1;
  end loop;

  -- التاريخ والمراجع
  update public.purchases set ingredient_id = p_into where ingredient_id = p_from;
  get diagnostics n_pur = row_count;
  update public.purchase_order_lines set ingredient_id = p_into where ingredient_id = p_from;
  delete from public.supplier_items s where s.ingredient_id = p_from
    and exists (select 1 from public.supplier_items x where x.supplier_id = s.supplier_id and x.ingredient_id = p_into);
  update public.supplier_items set ingredient_id = p_into where ingredient_id = p_from;
  update public.item_barcodes set item_id = p_into where item_kind = 'ingredient' and item_id = p_from;
  update public.stock_movements set item_id = p_into, item_name = t.name where item_kind = 'ingredient' and item_id = p_from;

  -- الرصيد + السعر (بنحتفظ بسعر الباقية إذا موجود)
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
revoke all on function public.merge_ingredients(uuid, uuid, numeric) from public, anon;
grant execute on function public.merge_ingredients(uuid, uuid, numeric) to authenticated;
