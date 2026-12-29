-- After schema-packaging-waiter.sql and save_meal_price, before deploying item-cards.html.
begin;
set local lock_timeout='5s';
create function public.save_item_card_checked(p_id uuid,p_expected jsonb,p_card jsonb,
 p_before jsonb,p_lines jsonb,p_pack jsonb,p_options jsonb)
returns uuid language plpgsql security invoker set search_path=pg_catalog,public,pg_temp as $$
declare
 prev public.products%rowtype;
 c public.products%rowtype;
 current_lines jsonb;
 opt text;
 total numeric;
 aid uuid;
 seen_price numeric;
 stock boolean;
 n int;
begin
 if public.is_admin() is not true then raise exception 'غير مصرّح'; end if;
 if p_id is null or nullif(trim(p_card->>'name'),'') is null or jsonb_typeof(p_lines) is distinct from 'array'
    or jsonb_typeof(p_options) is distinct from 'object' then raise exception 'بيانات البطاقة ناقصة'; end if;
 if p_expected is not null then
   select * into prev from public.products where id=p_id for update;
   if not found or not (p_expected ?& array['id','name','price','external_id','cost_manual','cost_source'])
      or not (to_jsonb(prev) @> p_expected) then raise exception 'تغيّرت البطاقة، حدّث الصفحة'; end if;
 end if;
 stock:=coalesce(left(prev.external_id,4)='stk-',false);
 c:=jsonb_populate_record(prev,p_card);
 if c.price is null or not(c.price>=0 and c.price<10000000000) or c.hall_price<c.price then raise exception 'سعر غير صالح'; end if;
 if p_expected is null then
   if c.external_id is distinct from 'card-'||p_id::text then raise exception 'معرّف غير صالح'; end if;
   insert into public.products(id,external_id,sort_order,name,price,category)
     values(p_id,c.external_id,c.sort_order,c.name,c.price,c.category);
 elsif stock and c.price is distinct from prev.price then raise exception 'سعر المخزون مرتبط بالمادة'; end if;
 perform 1 from public.product_ingredients where product_id=p_id for update;
 select coalesce(jsonb_agg(jsonb_build_object('ingredient_id',ingredient_id,'quantity',quantity) order by ingredient_id),'[]')
   into current_lines from public.product_ingredients where product_id=p_id;
 if current_lines is distinct from p_before then raise exception 'تغيّرت الوصفة، حدّث الصفحة'; end if;
 update public.products set name=c.name,name_en=c.name_en,description=c.description,description_en=c.description_en,
   category=c.category,menu_cat=c.menu_cat,subcat_ar=c.subcat_ar,subcat_en=c.subcat_en,image_url=c.image_url,
   is_active=c.is_active,popular=c.popular,hall_price=c.hall_price,flavors=c.flavors,price=c.price,
   cost_manual=c.cost_manual,cost_source=c.cost_source,cost_manual_has_pack=c.cost_manual_has_pack
   where id=p_id;
 if not found then raise exception 'تعذّر تعديل البطاقة'; end if;
 if p_pack is not null then
   perform public.save_product_packaging_checked(p_id,prev.cup_supply_id,coalesce(prev.supply_qty,1),
     (p_pack->>'supply')::uuid,(p_pack->>'qty')::numeric,p_pack->>'unit');
 end if;
 if stock then
   if c.hall_price is distinct from prev.hall_price then
     update public.ingredients set menu_hall_price=c.hall_price where menu_item_id=prev.external_id;
     if not found then raise exception 'مادة المخزون غير موجودة'; end if;
   end if;
 else
   if (p_options->>'medium')::numeric >= (p_options->>'large')::numeric or
      (p_options->>'meal')::numeric >= (p_options->>'double')::numeric then raise exception 'راجع ترتيب الأسعار'; end if;
   foreach opt in array array['medium','large','meal','double'] loop
     total:=(p_options->>opt)::numeric;
     if total is not null and not(total>c.price and total<10000000000 and round(total,2)=total) then raise exception 'راجع سعر الخيار'; end if;
     if opt in ('meal','double') then
       if total is distinct from (case when opt='meal' then prev.meal_price else prev.double_meal_price end)
         or (total is not null and (c.price is distinct from prev.price or c.name is distinct from prev.name)) then
         perform public.save_meal_price(p_id,opt,coalesce(total,0));
       end if;
       continue;
     end if;
     aid:=case when opt='large' then prev.large_addon_id else prev.medium_addon_id end;
     if aid is not null then
       select case when is_active then round(price+prev.price,2) end into seen_price
         from public.addons where id=aid for update;
       if not found or seen_price is distinct from (p_options->>(case when opt='large' then 'previousLarge' else 'previousMedium' end))::numeric
         then raise exception 'تغيّر سعر الحجم، حدّث البطاقة'; end if;
     end if;
     if total is not null then
       insert into public.addons(external_id,name,price,is_active,is_size)
         values((case when opt='large' then 'size:' else 'sizem:' end)||coalesce(prev.external_id,c.external_id,p_id::text),
           case when opt='large' then 'كبير' else 'وسط' end,total-c.price,true,true)
         on conflict(external_id) do update set price=excluded.price,name=excluded.name,is_active=true,is_size=true returning id into aid;
     elsif aid is not null then
       update public.addons set is_active=false where id=aid;
       if not found then raise exception 'تعذّر إلغاء الحجم'; end if;
       aid:=null;
     else continue;
     end if;
     if opt='large' then update public.products set large_addon_id=aid where id=p_id;
     else update public.products set medium_addon_id=aid where id=p_id; end if;
     if not found then raise exception 'تعذّر حفظ الحجم'; end if;
   end loop;
 end if;
 -- Validate quantities and the units the editor actually saw, holding ingredient locks until commit.
 perform 1 from public.ingredients i join jsonb_to_recordset(p_lines) as l(ingredient_id uuid,quantity numeric,unit text)
   on i.id=l.ingredient_id and i.unit is not distinct from l.unit
   where l.quantity>0 and l.quantity<100000000000 and round(l.quantity,3)=l.quantity order by i.id for share of i;
 get diagnostics n=row_count;
 if n<>jsonb_array_length(p_lines) or n<>(select count(distinct (v->>'ingredient_id')::uuid) from jsonb_array_elements(p_lines) v)
   then raise exception 'راجع المكوّنات والكميات ووحدات المواد'; end if;
 select coalesce(jsonb_agg(v-'unit' order by (v->>'ingredient_id')::uuid),'[]') into current_lines from jsonb_array_elements(p_lines) v;
 if current_lines<>p_before then
   delete from public.product_ingredients pi where product_id=p_id and not exists
     (select from jsonb_array_elements(p_lines) v where (v->>'ingredient_id')::uuid=pi.ingredient_id);
   insert into public.product_ingredients(product_id,ingredient_id,quantity)
     select p_id,l.ingredient_id,l.quantity from jsonb_to_recordset(p_lines) as l(ingredient_id uuid,quantity numeric)
     on conflict(product_id,ingredient_id) do update set quantity=excluded.quantity
     where product_ingredients.quantity is distinct from excluded.quantity;
   if current_lines is distinct from (select coalesce(jsonb_agg(jsonb_build_object('ingredient_id',ingredient_id,'quantity',quantity) order by ingredient_id),'[]')
      from public.product_ingredients where product_id=p_id) then raise exception 'لم يكتمل حفظ الوصفة'; end if;
 end if;
 return p_id;
end $$;
revoke all on function public.save_item_card_checked(uuid,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb) from public,anon;
grant execute on function public.save_item_card_checked(uuid,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb) to authenticated;
commit;
