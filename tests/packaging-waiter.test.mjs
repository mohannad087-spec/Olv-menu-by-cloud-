import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {BIN,startPg,STAFF} from './db/pg.mjs';
const read=f=>readFileSync(new URL('../accounting/'+f,import.meta.url),'utf8');
const part=(f,a,b)=>{const s=read(f);return s.slice(s.indexOf(a),s.indexOf(b,s.indexOf(a)))};
const id=n=>'00000000-0000-4000-8000-000000000'+n;
const product=id(301),paper=id(101),bag=id(103);
const waiter=`CREATE OR REPLACE FUNCTION public.waiter_place_order(p_entry_date date, p_total numeric, p_items jsonb, p_client_ref uuid, p_table_number text)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
declare
v_id uuid;
begin
if not public._waiter_ok() then raise exception 'غير مصرّح — سجّل دخول بحساب فعّال'; end if;
perform set_config('olv.waiter_rpc', '1', true);
v_id := public.place_table_order(p_entry_date, p_total, null, p_items, p_client_ref, p_table_number, null, null);
perform set_config('olv.waiter_rpc', '', true);
return v_id;
end;
$function$
;`;
test('waiter order and packaging integrity',{skip:!BIN},async t=>{
 const pg=startPg();
 try{
  const d=pg.db(2);
  d.admin("create policy packaging_fixture on products for all to authenticated using(public.is_admin()) with check(public.is_admin()); create policy supply_fixture on supplies for all to authenticated using(public.is_admin()) with check(public.is_admin());");
  d.admin(waiter+read('schema-packaging-waiter.sql'));
  const change=(from,qty,to,next,unit)=>`select save_product_packaging_checked('${product}','${from}',${qty},'${to}',${next},'${unit}')`;
  const state=()=>d.admin(`select cup_supply_id,trim_scale(supply_qty) from products where id='${product}'`);
  await t.test('quantity and packaging change together even for the same numeric quantity',()=>{
    const first=change(paper,1,paper,0.5,'طقم');
    assert.throws(()=>d.run(first,STAFF),/مصرّح/);
    assert.equal(d.run(first),product);
    const next=change(paper,0.5,bag,0.5,'قطعة');
    assert.equal(d.run(next),product);
    assert.equal(d.run(next),product);
    assert.equal(state(),bag+'|0.5');
    assert.throws(()=>d.run(change(paper,1,paper,1,'طقم')),/جهاز آخر/);
    assert.throws(()=>d.run(change(bag,0.5,paper,1,'قطعة')),/وحدة التغليف/);
    assert.throws(()=>d.run(change(bag,0.5,paper,0.0001,'طقم')),/غير صالحة/);
    assert.equal(state(),bag+'|0.5');
  });
  const addon=randomUUID();
  d.admin(`insert into addons(id,name,price,is_meal) values ('${addon}','test',0.5,true);
    update products set meal_addon_id='${addon}',meal_price=null where id='${product}'`);
  const ref=randomUUID();
  const order=(key,table=1)=>`select waiter_place_order(current_date,2.5,'[{"product_id":"${product}","qty":1,"addon_ids":["${addon}"]}]','${key}','${table}')`;
  const stock=()=>d.admin(`select trim_scale(current_stock) from supplies where id='${bag}'`);
  await t.test('disabled meal from stale waiter menu leaves stock and tickets unchanged',()=>{
    assert.throws(()=>d.run(order(ref),STAFF),/خيار الوجبة/);
    assert.equal(stock(),'100');
    assert.equal(d.admin('select count(*) from sale_items'),'0');
  });
  await t.test('valid waiter retry deducts once and new stale additions are rejected',()=>{
    d.admin(`update products set meal_price=2.5 where id='${product}'`);
    const sale=d.run(order(ref),STAFF);
    assert.equal(stock(),'99.5');
    d.admin(`update products set meal_price=null where id='${product}'`);
    assert.equal(d.run(order(ref),STAFF),sale);
    assert.throws(()=>d.run(order(randomUUID()),STAFF),/خيار الوجبة/);
    assert.equal(stock(),'99.5');
    assert.equal(d.admin('select count(*) from sale_items'),'1');
    d.run(`select void_sale_item('${d.admin("select id from sale_items")}','test')`);
    assert.equal(stock(),'100');
  });
  await t.test('rollback preserves card settings',()=>{
    d.admin(read('rollback-packaging-waiter.sql'));
    assert.equal(state(),bag+'|0.5');
    assert.throws(()=>d.run(change(bag,0.5,paper,1,'طقم')),/does not exist/);
  });
 }finally{pg.stop()}
});
test('zero-cost invoice confirmation uses stock units and supports cancel',()=>{
 const src=part('assets/purchase-invoices-main.js','function confirmFreeLines','function verifyOriginal');
 let prompt='';
 const confirmFree=vm.runInNewContext(src+';confirmFreeLines',{itemOf:l=>l,factorOf:l=>l.factor,confirm:s=>{prompt=s;return false}});
 assert.ok(confirmFree([{price:'0.002',qty:1}]));
 assert.equal(prompt,'');
 assert.equal(confirmFree([{name:'test',factor:6,qty:3,price:'0',unit:'kg'}]),false);
 assert.match(prompt,/18 kg/);
});
test('card rejects unconfirmed saves and submits both fields in one request',async()=>{
 let calls=0;
 const db={rpc:async(fn,args)=>{calls++;assert.equal(fn,'save_item_card_checked');assert.equal(args.p_pack.qty,0.5);assert.equal(args.p_pack.supply,bag);return {data:null}}};
 const save=vm.runInNewContext(part('item-cards.html','function packagingInput','// نشر ال')+';c=>commitCard({p_id:"test",p_pack:packagingInput(c)})',{db,supplyById:()=>({unit:'قطعة'})});
 assert.throws(()=>save({cup:bag,cupQty:0.0001}),/منازل/);
 await assert.rejects(save({cup:bag,cupQty:0.5}),/تأكيد/);
 assert.equal(calls,1);
});
test('offline packaging edits fail visibly and are not replayed later',async()=>{
 const window={OLV_LOCAL_OFFLINE:true,dispatchEvent(){},addEventListener(){}};
 vm.runInNewContext(read('assets/offline-queue.js'),{window,navigator:{},localStorage:{getItem:()=>null},CustomEvent,Headers,Response});
 await assert.rejects(window.olvOfflineFetch('/rest/v1/rpc/save_product_packaging_checked',{method:'POST',body:'{}'}),/Failed to fetch/);
 await assert.rejects(window.olvOfflineFetch('/rest/v1/rpc/save_item_card_checked',{method:'POST',body:'{}'}),/Failed to fetch/);
 assert.equal(window.olvGetOfflineQueueCount(),0);
});
