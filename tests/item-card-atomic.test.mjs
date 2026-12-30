import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {BIN,startPg,STAFF} from './db/pg.mjs';
const read=f=>readFileSync(new URL('../accounting/'+f,import.meta.url),'utf8');
const id=n=>'00000000-0000-4000-8000-000000000'+n;
const product=id(301);
const q=x=>x===null?'NULL':"'"+JSON.stringify(x).replaceAll("'","''")+"'::jsonb";
const sql=a=>'select save_item_card_checked(\''+a.p_id+'\','+[a.p_expected,a.p_card,a.p_before,a.p_lines,a.p_pack,a.p_options].map(q).join(',')+')';
const src=read('item-cards.html');
const editor=src.slice(src.indexOf('async function saveCard'),src.indexOf('// نشر البطاقات'));
const line={ingredient_id:id(203),quantity:2,unit:'قطعة'};
function ui(rpc){
 const ctx={window:{},navigator:{onLine:true},db:{rpc},errBox:{style:{}},crypto:{randomUUID},
  num:x=>Number(x)||null,isStock:()=>false,products:[],menuCats:[],parseFlavors:()=>[],flavList:()=>[],
  ingById:()=>line,supplyById:()=>line,pushCards:async()=>true,load:async()=>{},olvToast(){}};
 return vm.runInNewContext(editor+';saveCard',ctx);
}
const form=()=>({name:'اختبار',price:3,hall:'',active:true,pop:false,large:5,
 cost:{before:[],lines:[line],hasPack:true,cup:id(102),cupQty:2,cupDirty:true}});
test('editor waits for a matching receipt, preserving the same insert ID on retry',async()=>{
 const f=form(),seen=[];let confirmed=0;
 const save=ui(async(name,args)=>{assert.equal(name,'save_item_card_checked');seen.push(args.p_id);return {data:seen.length===1?null:args.p_id}});
 await assert.rejects(save(null,f,()=>confirmed++),/تأكيد/);
 assert.equal(confirmed,0);await save(null,f,()=>confirmed++);assert.equal(confirmed,1);
 assert.equal(seen.length,2);assert.equal(seen[0],seen[1]);
});
test('item card transaction',{skip:!BIN},async t=>{
 const pg=startPg();
 try{
  const d=pg.db(2);
  for(const table of ['products','ingredients','addons','supplies','product_ingredients'])
   d.admin('create policy card_fixture on '+table+' for all to authenticated using(public.is_admin()) with check(public.is_admin())');
  d.admin(read('schema-packaging-waiter.sql').split('-- Check new waiter')[0]+'commit;');
  d.admin(read('schema-item-card-atomic.sql'));
  const card=()=>JSON.parse(d.admin("select to_jsonb(p) from products p where id='"+product+"'"));
  const before=[{ingredient_id:id(201),quantity:0.12},{ingredient_id:id(202),quantity:1}];
  const snap=()=>d.admin("select jsonb_agg(to_jsonb(p) order by id) from products p;select jsonb_agg(to_jsonb(i) order by id) from product_ingredients i;select jsonb_agg(to_jsonb(a) order by id) from addons a");
  let args;
  const save=ui(async(_,a)=>{args=a;return {data:a.p_id}});
  const f=form();f.cost.before=before;await save(card(),f);
  await t.test('cashier, stale recipe, changed units, duplicates and rounded quantities rejected',()=>{
   const old=snap();
   assert.throws(()=>d.run(sql(args),STAFF),/مصرّح/);
   assert.throws(()=>d.run(sql({...args,p_before:[]})),/الوصفة/);
   for(const lines of [[line,line],[{...line,quantity:0.0001}],[{...line,unit:'غرام'}]])
     assert.throws(()=>d.run(sql({...args,p_lines:lines})),/المكوّنات/);
   assert.equal(snap(),old);
  });
  await t.test('failure after removal of old ingredients restores price, sizes, packaging and recipe, including new cards',async()=>{
   d.admin("create function reject_line() returns trigger language plpgsql as $$ begin raise exception 'forced failure'; end $$;create trigger reject_line before insert on product_ingredients for each row execute function reject_line()");
   const old=snap(),edit=args;
   try{
    assert.throws(()=>d.run(sql(args)),/forced failure/);
    await save(null,form());assert.throws(()=>d.run(sql(args)),/forced failure/);
    assert.equal(snap(),old);
   }finally{args=edit;d.admin('drop trigger reject_line on product_ingredients')}
  });
  await t.test('two terminals using one snapshot cannot overwrite each other',async()=>{
   const results=await Promise.all([d.async(sql(args)),d.async(sql({...args,p_card:{...args.p_card,name:'آخر'}}))]);
   assert.equal(results.filter(r=>r.ok).length,1,JSON.stringify(results));
   assert.equal(card().price,3);assert.equal(card().supply_qty,2);assert.equal(card().cup_supply_id,id(102));
   assert.equal(d.admin("select ingredient_id from product_ingredients where product_id='"+product+"'"),line.ingredient_id);
  });
  await t.test('a price change on the size alone invalidates the old editor',async()=>{
   const f=form();f.cost.before=[{ingredient_id:line.ingredient_id,quantity:2}];f.cost.previousLarge=5;
   await save(card(),f);
   d.admin("update addons set price=3 where id=(select large_addon_id from products where id='"+product+"')");
   assert.throws(()=>d.run(sql(args)),/سعر الحجم/);
   f.cost.previousLarge=6;await save(card(),f);assert.equal(d.run(sql(args)),product);
  });
  await t.test('one new product and recipe even on repeated request',async()=>{
   await save(null,form());assert.equal(d.run(sql(args)),args.p_id);
   assert.throws(()=>d.run(sql(args)));assert.equal(d.admin("select count(*) from product_ingredients where product_id='"+args.p_id+"'"),'1');
  });
  await t.test('base-only price change updates both meal addon differences',async()=>{
   // Spy for the existing meal RPC which is not included in the stock fixture.
   d.admin(`create table meal_calls(kind text,total numeric,base numeric);
     grant insert on meal_calls to authenticated;
     create function public.save_meal_price(uuid,text,numeric) returns jsonb language plpgsql as $$
     begin insert into meal_calls select $2,$3,price from products where id=$1;return '{}'::jsonb;end $$;
     update products set meal_price=4,double_meal_price=5 where id='${product}'`);
   const p=card(),f=form();f.name=p.name;f.price=3.5;f.meal=4;f.dbl=5;f.large=5;
   f.cost.previousLarge=5;f.cost.before=[{ingredient_id:line.ingredient_id,quantity:2}];
   await save(p,f);d.run(sql(args));
   assert.deepEqual(JSON.parse(d.admin("select jsonb_object_agg(kind,jsonb_build_array(total,total-base)) from meal_calls")),{meal:[4,0.5],double:[5,1.5]});
  });
  await t.test('rollback leaves committed data untouched',()=>{
   const old=snap();d.admin(read('rollback-item-card-atomic.sql'));assert.equal(snap(),old);
  });
 }finally{pg.stop()}
});
