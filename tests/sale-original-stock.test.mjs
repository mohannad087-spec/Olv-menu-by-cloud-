import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {BIN,startPg} from './db/pg.mjs';
const read=p=>readFileSync(new URL('../accounting/'+p+'-sale-original-stock.sql',import.meta.url),'utf8');
const id=n=>'00000000-0000-4000-8000-000000000'+n;
test('restore only original sale deductions',{skip:!BIN},async t=>{
 const pg=startPg();
 try{
  const setup=(apply=true,product=301)=>{
   const d=pg.db(2);
   if(apply)d.admin(read('schema'));
   const balances=()=>JSON.parse(d.admin("select (select jsonb_agg(current_stock order by id) from ingredients)||(select jsonb_agg(current_stock order by id) from supplies)"));
   const start=balances();
   const items=[{product_id:id(product),qty:3,addon_ids:product===301?[id(401)]:[]}];
   const sale=d.run(`select place_table_order(current_date,${product===301?7.5:3},null,'${JSON.stringify(items)}','${randomUUID()}','1')`);
   const item=d.admin(`select id from sale_items where sale_id='${sale}'`);
   const change=()=>d.admin(`delete from product_ingredients where product_id='${id(product)}';
    insert into product_ingredients(product_id,ingredient_id,quantity) values('${id(product)}','${id(204)}',1);
    delete from addon_ingredients;update products set cup_supply_id='${id(102)}' where id='${id(product)}'`);
   return {d,balances,start,sale,item,change,voidSql:`select void_sale('${sale}','test')`};
  };
  await t.test('old fallback credits an unrelated new ingredient before the migration',()=>{
   const {d,balances,start,item,change,voidSql}=setup(false);
   d.admin(`update sale_items set stock_v=null where id='${item}';delete from sale_item_stock where sale_item_id='${item}'`);
   change();d.run(voidSql);assert.equal(balances()[3],start[3]+3);
  });
  await t.test('partial return and two simultaneous voids restore recipe, extras and packaging exactly once',async()=>{
   const {d,balances,start,item,change,voidSql}=setup();
   change();
   const reduce=`select tab_reduce_item('${item}',2,'test',3,'${randomUUID()}',1)`;
   d.run(reduce);d.run(reduce);
   assert.deepEqual(balances().slice(0,5),[99.76,998,496,50,98]);
   const results=await Promise.all([d.async(voidSql),d.async(voidSql)]);
   assert.equal(results.filter(r=>r.ok).length,1,JSON.stringify(results));
   assert.deepEqual(balances(),start);
   assert.equal(d.admin(`select count(*) from sale_item_stock where sale_item_id='${item}' and net_qty<>0`),'0');
  });
  await t.test('a split transfers its share of original consumption',()=>{
   const {d,balances,start,sale,item,change,voidSql}=setup();change();
   d.run(`select split_table_tab('${sale}','[{"id":"${item}","qty":1}]','${randomUUID()}')`);
   const moved=d.admin(`select id from sale_items where id<>'${item}' and product_id='${id(301)}'`);
   d.run(`select void_sale_item('${moved}','test')`);
   assert.deepEqual(balances().slice(0,5),[99.76,998,496,50,98]);
   d.run(voidSql);assert.deepEqual(balances(),start);
  });
  for(const [label,stmt,expected] of [
    ['legacy','update sale_items set stock_v=null',/غير متوفر/],
    ['failed ingredient snapshot',"delete from sale_item_stock where item_kind='ingredient';insert into stock_errors(sale_item_id,context,detail) select id,'sale_ingredients','fixture' from sale_items",/غير متوفر/],
    ['missing ledger',"delete from sale_item_stock where item_kind='ingredient'",/غير مكتمل/],
    ['one missing component',"delete from sale_item_stock where item_id='00000000-0000-4000-8000-000000000201'",/غير مكتمل/],
    ['stale unit',"update sale_item_stock set unit='other' where item_kind='supply'",/وحدتها/],
    ['inconsistent balance',"update sale_item_stock set net_qty=net_qty+1 where item_kind='supply'",/لا يطابق/]
  ])await t.test(label+' leaves sale and inventory intact',()=>{
   const {d,balances,item,change,voidSql}=setup();change();d.admin(stmt);
   const before=balances();assert.throws(()=>d.run(voidSql),expected);
   assert.deepEqual(balances(),before);
   assert.equal(d.admin(`select status from sale_items where id='${item}'`),'completed');
   assert.equal(d.admin('select count(*) from stock_movements where delta>0'),'0');
  });
  await t.test('empty original recipe stays empty even if one is added later',()=>{
   const {d,balances,start,change,voidSql}=setup(true,303);change();d.run(voidSql);assert.deepEqual(balances(),start);
  });
  await t.test('rollback restores the original function without rewriting inventory',()=>{
   const {d,balances}=setup(false);
   const fn=()=>d.admin("select pg_get_functiondef('public._sale_item_stock_change(uuid,numeric,text)'::regprocedure)");
   const before=fn(),stock=balances();d.admin(read('schema'));assert.notEqual(fn(),before);
   assert.throws(()=>d.admin(read('schema')),/Unexpected/);
   d.admin(read('rollback'));assert.equal(fn(),before);assert.deepEqual(balances(),stock);
  });
 }finally{pg.stop()}
});
