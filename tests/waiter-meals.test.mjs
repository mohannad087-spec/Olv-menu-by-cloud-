import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {BIN,startPg,STAFF} from './db/pg.mjs';
const patch=name=>readFileSync(new URL('../accounting/'+name+'-waiter-meals.sql',import.meta.url),'utf8');
test('waiter menu hides retired meal links without changing products',{skip:!BIN},()=>{
  const pg=startPg();
  try {
    const d=pg.db(2);
    const product='00000000-0000-4000-8000-000000000302';
    const addon='00000000-0000-4000-8000-000000000402';
    d.admin(`CREATE OR REPLACE FUNCTION public.waiter_menu()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if not public._waiter_ok() then raise exception 'غير مصرّح — سجّل دخول بحساب فعّال'; end if;
  return jsonb_build_object(
    'products', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', p.id, 'name', p.name, 'category', p.category, 'price', p.price, 'hall_price', p.hall_price,
        'meal_addon_id', p.meal_addon_id, 'double_addon_id', p.double_addon_id,
        'large_addon_id', p.large_addon_id, 'medium_addon_id', p.medium_addon_id
      ) order by p.category, p.sort_order)
      from public.products p where p.is_active), '[]'::jsonb),
    'addons', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', a.id, 'name', a.name, 'price', a.price, 'is_meal', a.is_meal, 'is_size', a.is_size
      ) order by a.name)
      from public.addons a where a.is_active), '[]'::jsonb)
  );
end;
$function$
;
      insert into addons(id,name,price,is_meal) values ('${addon}','إضافة تجريبية',0.05,true);
      update products set meal_price=null,meal_addon_id='${addon}',double_meal_price=3,double_addon_id='${addon}' where id='${product}';`);
    const menu=()=>JSON.parse(d.run('select public.waiter_menu()',STAFF));
    const before=menu();
    const find=m=>m.products.find(p=>p.id===product);
    assert.equal(find(before).meal_addon_id,addon);
    d.admin(patch('schema'));
    const expected=structuredClone(before);
    find(expected).meal_addon_id=null;
    assert.deepEqual(menu(),expected);
    assert.throws(()=>d.admin(patch('schema')),/Unexpected/);
    assert.throws(()=>d.run("select public.waiter_menu()","00000000-0000-4000-8000-000000000099"),/غير مصرّح/);
    d.admin(`update products set meal_price=2,double_meal_price=0 where id='${product}'`);
    assert.equal(find(menu()).meal_addon_id,addon);
    assert.equal(find(menu()).double_addon_id,null);
    d.admin(patch('rollback'));
    assert.deepEqual(menu(),before);
  } finally {pg.stop();}
});
