import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const read=f=>readFileSync(new URL('../accounting/'+f,import.meta.url),'utf8');
const src=read('assets/purchase-invoices-main.js');
const slice=(from,to)=>src.slice(src.indexOf(from),src.indexOf(to,src.indexOf(from)));
function edit(inv, stored) {
  const calls=[];
  const ctx=vm.createContext({invRows:[{id:'one',...inv}],items:[{kind:'supply',id:'s',unit:'قطعة'}],
    draftIsEmpty:()=>true,endEdit:()=>calls.push('end'),resetForm:()=>{calls.push('reset');throw Error('validated')},
    window:{supabaseClient:{from:()=>({select:()=>({eq:async()=>({data:stored})})})}}});
  vm.runInContext(slice('const round2 =','const invoiceTotal =')+slice('function verifyOriginal','// استلام طلبية (purchase-orders.html)'),ctx);
  return {calls,run:()=>ctx.startEdit('one')};
}
const row={item_name:'ورق',supply_id:'s',unit:'قطعة',quantity:2,list_price:1};
test('mismatched purchase unit cannot clear an open draft',async()=>{
  const e=edit({total_amount:2},[{...row,unit:'طقم'}]);
  await assert.rejects(e.run(),/وحدة/);
  assert.deepEqual(e.calls,[]);
});
test('tax already included in legacy cost cannot be added twice on reload',async()=>{
  const e=edit({tax_rate:16,total_amount:2.32},[{...row,list_price:null,unit_price:1.16}]);
  await assert.rejects(e.run(),/الأصلية/);
  assert.deepEqual(e.calls,[]);
});
test('verified conversion, discount and tax pass before form reset',async()=>{
  const e=edit({subtotal_amount:2,discount_pct:10,tax_rate:16,tax_amount:0.29,total_amount:2.09},
    [{...row,unit:'طقم',stock_factor:2,stock_unit:'قطعة'}]);
  await assert.rejects(e.run(),/validated/);
  assert.deepEqual(e.calls,['end','reset']);
});
test('base-only price change updates both meal addon differences',async()=>{
  const html=read('item-cards.html');
  const code=html.slice(html.indexOf('const same = (k, v)'),html.indexOf('if (stock && (num(p.hall_price')).trim().replace(/\}\s*$/,'');
  const totals=[];
  const db={rpc:async(name,p)=>{assert.equal(name,'save_meal_price');totals.push([p.p_kind,p.p_total]);return {}}};
  await vm.runInNewContext('(async()=>{'+code+'})()',{db,id:'p',p:{id:'p',price:2,meal_price:3,double_meal_price:4},meal:3,dbl:4,price:2.5,num:Number});
  assert.deepEqual(totals,[['meal',3],['double',4]]);
});
