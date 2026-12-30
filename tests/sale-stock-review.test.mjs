import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {BIN,startPg} from './db/pg.mjs';
const read=n=>readFileSync(new URL('../accounting/'+n,import.meta.url),'utf8');
const id=n=>'00000000-0000-4000-8000-000000000'+n;
test('تصنيف الأسطر القديمة بدون تعديل المخزون',{skip:!BIN},async t=>{
 const pg=startPg();
 try{
  const d=pg.db(2);
  d.admin(read('schema-sale-stock-review.sql'));
  const sale=(items)=>d.run(`select place_table_order(current_date,3,null,'${JSON.stringify(items)}','${randomUUID()}','1')`);
  const one=[{product_id:id(302),qty:1,addon_ids:[]}];
  const A=sale(one);                                   // مطابقة فريدة
  const B=sale([...one,...one]);                       // نفس الاسم والتوقيت لسطرين = ملتبس
  const C=sale([{product_id:id(301),qty:1,addon_ids:[]}]); // اتغيّرت بعد البيع
  const D=sale([{product_id:id(303),qty:1,addon_ids:[]}]); // بدون حركة مطابقة
  const E=sale(one);                                   // قبل أول حركة
  const all=d.admin(`select id from sale_items order by created_at,id`).split('\n');
  const idx={A:0,B:[1,2],C:3,D:4,E:5};
  const line=k=>all[idx[k]===undefined?0:(Array.isArray(idx[k])?idx[k][0]:idx[k])];
  // حوّلهم كلهم لأسطر قديمة: بدون سجل خصم أصلي، والحركات بدون ربط بالسطر
  d.admin(`delete from sale_item_stock;update sale_items set stock_v=null;update stock_movements set sale_item_id=null,note=replace(note,'sale:','بيع:')`);
  d.admin(`update stock_movements set note='بيع: '||split_part(note,': ',2) where reason='sale'`);
  d.admin(`delete from stock_movements where sale_item_id is null and note like '%${d.admin(`select product_name from sale_items where product_id='${id(303)}' limit 1`)}'`); // D بدون حركة
  d.admin(`insert into audit_log(table_name,op,row_id,old_data,new_data) values('sale_items','UPDATE','${line('C')}','{"qty":"1"}','{"qty":"2"}')`);
  d.admin(`update sale_items set created_at='2020-01-01' where id='${line('E')}'`);
  const before=d.admin(`select (select jsonb_agg(current_stock order by id) from ingredients),(select count(*) from stock_movements),(select count(*) from sale_items where stock_v is not null)`);
  assert.equal(d.run('select refresh_sale_item_stock_review()'),'6');
  const cls=k=>d.admin(`select string_agg(class,',') from sale_item_stock_review where sale_item_id in (${(Array.isArray(idx[k])?idx[k]:[idx[k]]).map(i=>`'${all[i]}'`).join(',')})`);
  assert.equal(cls('A'),'unique_match');
  assert.match(cls('B'),/ambiguous_duplicate,ambiguous_duplicate/);
  assert.equal(cls('C'),'changed_after_sale');
  assert.equal(cls('D'),'no_direct_match');
  assert.equal(cls('E'),'before_logging');
  assert.equal(d.admin(`select (select jsonb_agg(current_stock order by id) from ingredients),(select count(*) from stock_movements),(select count(*) from sale_items where stock_v is not null)`),before);
  const snapshot=()=>d.admin(['sale_items','stock_movements','ingredients','supplies','sales_entries'].map(x=>'select jsonb_agg(to_jsonb(t) order by id) from '+x+' t').join(';'));
  const original=snapshot();
  const staff=id('00b'),manager=randomUUID();
  d.admin(`insert into profiles(id,role,full_name) values ('${manager}','manager','fixture')`);
  const act=(k='A',v=1,a='link_movements',reason='verified',ok=true)=>`select decide_sale_review('${line(k)}',${v},'${a}','${reason}',${ok})`;
  const count=table=>d.admin('select count(*) from '+table);
  await t.test('manager reads only, staff cannot read, direct writes denied',()=>{
   assert.equal(d.run('select count(*) from sale_item_stock_review',manager),'6');
   assert.equal(d.run('select count(*) from sale_item_stock_review',staff),'0');
   for(const user of [manager,staff]){
    assert.throws(()=>d.run('select refresh_sale_item_stock_review()',user),/للمالك فقط/);
    assert.throws(()=>d.run(act(),user),/للمالك فقط/);
   }
   assert.throws(()=>d.run("update sale_item_stock_review set class='before_logging'"),/permission denied/);
  });
  await t.test('ambiguous, altered, unmatched and unverified evidence cannot link',()=>{
   for(const k of ['B','C','D','E'])assert.throws(()=>d.run(act(k)),/الربط/);
   assert.throws(()=>d.run(act('A',1,'link_movements','reason',false)),/الربط/);
   assert.throws(()=>d.run(act('A',1,'manual_adjust',' ')),/السبب/);
  });
  await t.test('one decision wins and repeated refresh preserves it',async()=>{
   const r=await Promise.all([d.async(act()),d.async(act())]);
   assert.equal(r.filter(x=>x.ok).length,1,JSON.stringify(r));
   d.run('select refresh_sale_item_stock_review()');
   assert.equal(count('sale_review_events'),'1');
   assert.equal(count('sale_review_links'),'2');
   assert.throws(()=>d.admin(`insert into sale_review_links select movement_id,'${line('B')}' from sale_review_links limit 1`),/duplicate key/);
   assert.throws(()=>d.admin(`delete from sale_items where id='${line('A')}'`),/foreign key/);
   assert.throws(()=>d.admin(read('rollback-sale-stock-review.sql')),/قرارات/);
   assert.equal(d.run(act('A',2,'manual_adjust')),'3');
   assert.equal(count('sale_review_links'),'0');
   assert.equal(count('sale_review_events'),'2');
   assert.equal(snapshot(),original);
  });
  await t.test('stale evidence, merge, addons and cancellation retire prior classification',()=>{
   d.admin(`update stock_movements set merge_rate=2 where created_at=(select created_at from sale_items where id='${line('A')}')`);
   assert.throws(()=>d.run(act('A',3)),/الأدلة/);
   d.run('select refresh_sale_item_stock_review()');
   assert.throws(()=>d.run(act('A',4)),/الربط/);
   d.admin(`update stock_movements set merge_rate=null;update sale_items set addon_ids=array['${id(401)}'::uuid] where id='${line('A')}'`);
   d.run('select refresh_sale_item_stock_review()');
   assert.throws(()=>d.run(act('A',5)),/الربط/);
   d.admin(`update sales_entries set status='voided' where id='${A}'`);
   assert.equal(d.run('select refresh_sale_item_stock_review()'),'0');
   assert.equal(count('sale_review_events'),'2');
  });
  await t.test('unused rollback preserves operational data',()=>{
   const empty=pg.db(2);empty.admin(read('schema-sale-stock-review.sql'));
   empty.admin(read('rollback-sale-stock-review.sql'));
   assert.equal(empty.admin("select to_regclass('public.sale_item_stock_review') is null"),'t');
  });
 }finally{pg.stop()}
});

import vm from 'node:vm';
for(const role of ['owner','manager','staff'])test('review UI controls for '+role,async()=>{
 const nodes=[];
 class Element{
  constructor(tag){this.tag=tag;this.value='';nodes.push(this)}
  append(){} add(){} prepend(){} replaceChildren(){} remove(){}
 }
 const ids={};
 const document={getElementById:k=>ids[k]??=new Element(k),createElement:k=>new Element(k)};
 let request;
 const row={sale_item_id:'line',revision:1,product_name:'fixture',class:'unique_match',sold_at:new Date().toISOString(),evidence:{qty:1,blocked:false,moves:[{name:'x',amount:3}]}};
 const db={rpc:async(n,a)=>{request={n,a};return {data:2}},from:()=>new Proxy({},{get:(_,key)=>key==='then'?resolve=>resolve({count:1,data:[row]}):()=>db.from()})};
 await vm.runInNewContext(read('sale-stock-review.html').split('<script>')[1].split('</script>')[0],{window:{olvRole:role,supabaseClient:db},document,Option:Element,olvRequireAuth:async()=>true});
 const find=tag=>nodes.find(x=>x.tag===tag);
 assert.equal(!!find('article'),role!=='staff');
 assert.equal(!!find('form'),role==='owner');
 if(role==='owner'){
  find('select').value='link_movements';find('select').onchange();
  assert.equal(find('input').required,true);
  find('input').checked=true;find('textarea').value='verified';
  find('form').onsubmit({preventDefault(){}});
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(request.n,'decide_sale_review');assert.equal(request.a.p_revision,1);
  assert.equal(request.a.p_verified,true);assert.match(ids.msg.textContent,/توثيق/);
 }
});
