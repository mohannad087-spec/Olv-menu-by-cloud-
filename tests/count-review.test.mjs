import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const read=f=>readFileSync(new URL('../accounting/'+f,import.meta.url),'utf8');
const mod={exports:{}};
vm.runInNewContext(read('assets/count-review.js'),{module:mod});
const {reviewRows,sheet,recent}=mod.exports;
test('count list distinguishes missing cost and negative stock without edits',()=>{
 const input=[{id:'a',name:'A',unit_price:2,current_stock:-3},{id:'b',name:'=B',unit_price:null,current_stock:1},{id:'c',name:'C',unit_price:3,current_stock:1}];
 const before=JSON.stringify(input),rows=reviewRows(input,new Set(['b']));
 assert.equal(rows.length,2);
 assert.equal(rows[0].id,'b');
 assert.equal(rows[1].missing,false);
 assert.ok(sheet(rows).includes("'=B"));
 assert.ok(sheet(rows).includes(',-3,'));
 assert.equal(JSON.stringify(input),before);
});
test('sale usage paginates and fails explicitly on missing access',async()=>{
 const pages=[{data:[{item_id:'a'}]},{data:[{item_id:'b'}]},{data:[]},{error:Error('offline')}];
 const db={range(){return pages.shift()}};
 for(const k of ['from','select','eq','lt','gte','lte','order'])db[k]=()=>db;
 assert.equal((await recent(db,'ingredient')).size,2);
 await assert.rejects(recent(db,'supply'),/offline/);
});
test('no profit for missing ingredient or packaging cost in card editor',()=>{
 const src=read('item-cards.html');
 const code=src.slice(src.indexOf('const calc = computed'),src.indexOf('const res = costBox.querySelector(".ic-cres")'));
 for(const [complete,expected] of [[false,null],[true,3]]){
  const ctx={computed:{complete,cost:2},man:null,curPrice:()=>5,r2:Number,cost:{}};
  assert.equal(vm.runInNewContext(code+';profit',ctx),expected);
 }
});
