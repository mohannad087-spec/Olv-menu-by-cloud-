-- إصلاح: تقسيم حساب الطاولة كان يخصم المستلزم (الكاسة، الورق) مرة ثانية ويسجّل حركة بيع مكررة للمواد.
-- السبب: فصل جزء من كمية صنف بيضيف سطر جديد بـ sale_items، والتريجرات كانت تعتبره بيع جديد.
-- الحل: split_table_tab بتعلّم السطر المنقول (olv.tab_split، بنفس العملية بس) والتريجرات بتتجاهله.
-- شغّله بعد schema-product-cup.sql و schema-sale-movements.sql و schema-table-split.sql
-- (لو أعدت تشغيل واحد منهم، شغّل هالملف بعده). آمن لإعادة التشغيل. ما بيعدّل أرصدة قديمة.

create or replace function public._tg_sale_item_cup() returns trigger
language plpgsql security definer set search_path to 'public' as $$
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

create or replace function public._tg_sale_item_movement() returns trigger
language plpgsql security definer set search_path to 'public' as $$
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

revoke execute on function public.split_table_tab(uuid, jsonb) from public, anon;
grant execute on function public.split_table_tab(uuid, jsonb) to authenticated;
