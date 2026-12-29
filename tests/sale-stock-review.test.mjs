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
  // قرار المالك ما ينكتب فوقه
  d.admin(`update sale_item_stock_review set owner_decision='no_stock_return' where sale_item_id='${line('A')}';update sale_item_stock_review set class='before_logging' where sale_item_id='${line('A')}'`);
  d.run('select refresh_sale_item_stock_review()');
  assert.equal(d.admin(`select class from sale_item_stock_review where sale_item_id='${line('A')}'`),'before_logging');
  // غير المالك مرفوض
  assert.throws(()=>d.run('select refresh_sale_item_stock_review()','00000000-0000-4000-8000-00000000000b'),/للمالك فقط/);
  // التراجع بيحذف الجدول فقط
  d.admin(read('rollback-sale-stock-review.sql'));
  assert.equal(d.admin(`select to_regclass('public.sale_item_stock_review') is null`),'t');
  assert.equal(d.admin('select count(*) from stock_movements'),before.split('|')[1]);
 }finally{pg.stop()}
});
