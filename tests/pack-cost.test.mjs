import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {randomUUID} from 'node:crypto';
import {BIN,startPg} from './db/pg.mjs';
const read=path=>fs.readFileSync(new URL('../accounting/'+path,import.meta.url),'utf8');

test('switching packs and pieces preserves sub-cent prices',()=>{
  const source=read('assets/purchase-invoices-main.js');
  const ctx={};
  vm.runInNewContext(source.slice(source.indexOf('const roundUnit ='),source.indexOf('function newLine(over)'))+';this.round=roundUnit',ctx);
  const item={unit:'قطعة',purchase_unit:'عبوة',purchase_unit_factor:1000};
  assert.equal(ctx.stockListPrice({unit:'عبوة',list_price:2},item),0.002);
  assert.equal(ctx.stockListPrice({unit:'قطعة',list_price:0.002},item),0.002);
  assert.equal(ctx.stockListPrice({unit:'other',list_price:2},item),null);
  assert.equal(ctx.round(ctx.round(2/1000)*1000),2);
  assert.doesNotMatch(source,/round2\(Number\(line.price\) \/ before/);
});

test('reconciled historical packs: correct cost without creating stock',{skip:!BIN},()=>{
  const pg=startPg();
  try {
    const d=pg.db(2);
    const item=randomUUID(),inv=randomUUID(),line=randomUUID();
    d.admin(`insert into supplies(id,name,unit,unit_price,current_stock) values ('${item}','test supply','قطعة',2,-7);
      insert into purchase_invoices(id,doc_no,payment_type,total_amount) values ('${inv}',777,'cash',6);
      insert into purchases(id,supply_id,item_name,unit,quantity,unit_price,invoice_id)
        values ('${line}','${item}','test supply','قطعة',3,2,'${inv}');`);
    const change=(name,units=1000)=>d.admin(`begin;
      set local olv.pack_supply='${item}'; set local olv.pack_line='${line}';
      set local olv.pack_name='test supply'; set local olv.pack_doc='777';
      set local olv.pack_qty='3'; set local olv.pack_total='6';
      set local olv.pack_price='2'; set local olv.pack_units='${units}';
      select set_config('olv.pack_day',current_date::text,true);
      ${read(name+'-pack-cost.sql')} commit;`);
    const state=()=>d.admin(`select trim_scale(current_stock),trim_scale(s.unit_price),trim_scale(s.purchase_unit_factor),
      a.unit,trim_scale(a.quantity),trim_scale(a.total_amount) from supplies s join purchases_active a on a.supply_id=s.id where s.id='${item}'`);
    const before=state();
    assert.throws(()=>change('review',0),/عبوة/);
    change('review');
    assert.equal(state(),'-7|0.002|1000|عبوة|3|6');
    assert.throws(()=>change('review'),/تغيّرت/);
    assert.throws(()=>d.run(`select void_purchase_invoice('${inv}','اختبار')`),/مراجعة يدوية/);
    assert.equal(state(),'-7|0.002|1000|عبوة|3|6');
    change('rollback');
    assert.equal(state(),before);
  } finally {pg.stop();}
});
