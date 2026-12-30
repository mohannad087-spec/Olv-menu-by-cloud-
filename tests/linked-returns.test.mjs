import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {BIN,startPg,STAFF} from './db/pg.mjs';
const read=f=>readFileSync(new URL('../accounting/'+f,import.meta.url),'utf8');
test('supplier returns',{skip:!BIN},async t=>{
 const pg=startPg();
 try{
 const d=pg.db(2),vendor='00000000-0000-4000-8000-0000000000f1',invoice=randomUUID(),item='00000000-0000-4000-8000-000000000201';
 d.admin(read('schema-linked-returns.sql'));
 d.admin(`insert into purchase_invoices(id,supplier_id,total_amount,payment_type,tax_rate) values('${invoice}','${vendor}',11.60,'credit',16);
 insert into purchases(invoice_id,supplier_id,item_name,ingredient_id,unit,quantity,unit_price,list_price,stock_factor,stock_unit)
 values('${invoice}','${vendor}','fixture','${item}','box',2,5,5,2,'كيلوغرام')`);
 const option=()=>JSON.parse(d.run(`select to_jsonb(o) from vendor_return_options('${vendor}') o`));
 const submit=(lines,amt='null',ref=randomUUID())=>`select record_linked_return('${ref}','${vendor}',current_date,'test','${JSON.stringify(lines)}',${amt})`;
 const stock=()=>Number(d.admin(`select current_stock from ingredients where id='${item}'`));
 const initial=stock(),o=option(),line={...o,qty:1};
 await t.test('reject wrong units, duplicate, staff, stale price and excess before inventory changes',()=>{
  assert.equal(o.remaining,4);assert.equal(o.credit_left,11.6);
  assert.throws(()=>d.run(submit([line]),STAFF),/مصرح/);
  for(const rows of [[line,line],[{...line,unit:'other'}],[{...line,qty:5}],[{...line,credit_left:1}],[{...line,qty:0.0001}]])assert.throws(()=>d.run(submit(rows)));
  assert.equal(stock(),initial);
 });
 const request=submit([line]),rid=d.run(request);
 await t.test('retry posts once and blocks invoice void',()=>{
  assert.equal(d.run(request),rid);assert.equal(stock(),initial-1);
  assert.equal(option().credit_left,8.7);
  assert.throws(()=>d.admin(`update purchase_invoices set status='voided' where id='${invoice}'`),/المرتجع/);
 });
 await t.test('only one terminal can return the remainder',async()=>{
  const rows=[{...option(),qty:3}];
  const r=await Promise.all([d.async(submit(rows)),d.async(submit(rows))]);
  assert.equal(r.filter(x=>x.ok).length,1,JSON.stringify(r));assert.equal(stock(),initial-4);
  assert.equal(Number(d.admin("select sum(amount) from supplier_transactions where type='credit'")),11.6);
 });
 await t.test('concurrent cancellation restores once, credit note moves no stock',async()=>{
  const cancel=`select cancel_linked_return('${rid}','test')`;
  assert.ok((await Promise.all([d.async(cancel),d.async(cancel)])).every(x=>x.ok));
  assert.equal(stock(),initial-3);assert.equal(option().remaining,1);
  assert.throws(()=>d.run(request),/ملغى/);
  const c=submit([],2);assert.equal(d.run(c),d.run(c));assert.equal(stock(),initial-3);
 });
 await t.test('legacy goods block automatic attribution, cash-only credits do not',()=>{
  assert.equal(option().remaining,1);
  d.admin(`insert into purchase_returns(supplier_id,reason,total_amount,lines) values('${vendor}','legacy',1,'[{"kind":"ingredient","item_id":"${item}","qty":1}]')`);
  assert.equal(d.run(`select count(*) from vendor_return_options('${vendor}')`),'0');
  assert.throws(()=>d.run(`select record_purchase_return('${vendor}',current_date,'test','[]',1)`),/permission denied/);
 });
 await t.test('rollback refuses recorded history, unused schema reverses',()=>{
  assert.throws(()=>d.admin(read('rollback-linked-returns.sql')),/موثقة/);
  const x=pg.db(2);x.admin(read('schema-linked-returns.sql'));x.admin(read('rollback-linked-returns.sql'));
 });
 }finally{pg.stop()}
});
import vm from 'node:vm';
test('offline return, cancellation and options never queue',async()=>{
 const window={OLV_LOCAL_OFFLINE:true,dispatchEvent(){},addEventListener(){}};
 vm.runInNewContext(read('assets/offline-queue.js'),{window,navigator:{},localStorage:{getItem:()=>null},CustomEvent,Headers,Response});
 for(const name of ['vendor_return_options','record_linked_return','cancel_linked_return','record_purchase_return','void_purchase_return'])
  await assert.rejects(window.olvOfflineFetch('/rest/v1/rpc/'+name,{method:'POST',body:'{}'}),/Failed to fetch/);
 assert.equal(window.olvGetOfflineQueueCount(),0);
});
test('discounted mixed-tax invoice credits exact final cent across partial returns',{skip:!BIN},()=>{
 const pg=startPg();
 try{
  const d=pg.db(2),invoice=randomUUID(),vendor='00000000-0000-4000-8000-0000000000f1';
  d.admin(read('schema-linked-returns.sql'));
  d.admin(`insert into purchase_invoices(id,supplier_id,total_amount,payment_type,discount_amount,subtotal_amount,tax_amount)
    values('${invoice}','${vendor}',12.10,'credit',1.2,12,1.30);
    insert into purchases(invoice_id,supplier_id,item_name,ingredient_id,unit,quantity,unit_price,list_price,line_tax_rate)
    values('${invoice}','${vendor}','A','00000000-0000-4000-8000-000000000201','كيلوغرام',3,2.7,3,16),
    ('${invoice}','${vendor}','B','00000000-0000-4000-8000-000000000202','قطعة',3,0.9,1,0)`);
  const options=()=>JSON.parse(d.run(`select coalesce(jsonb_agg(o order by label),'null'::jsonb) from vendor_return_options('${vendor}') o`));
  const post=rows=>d.run(`select record_linked_return('${randomUUID()}','${vendor}',current_date,'test','${JSON.stringify(rows)}',null)`);
  const [a,b]=options();
  assert.throws(()=>post([{...a,qty:1},{...b,qty:4}]));
  assert.deepEqual(options(),[a,b]);
  post([{...a,qty:0.333}]);
  post(options().map(o=>({...o,qty:o.remaining})));
  assert.equal(options(),null);
  assert.equal(Number(d.admin("select sum(amount) from supplier_transactions where type='credit'")),12.10);
 }finally{pg.stop()}
});
import {execFileSync} from 'node:child_process';
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
test('Chrome submits original line and shows remaining quantity',{skip:!process.env.GITHUB_ACTIONS&&!process.env.CHROME_BIN},()=>{
 const dir=mkdtempSync(join(tmpdir(),'return-ui-'));
 try{
 const html=read('suppliers.html'),src=html.slice(html.indexOf('$("return-btn").addEventListener'),html.indexOf('$("invoice-form").addEventListener'));
 const file=join(dir,'test.html');
 writeFileSync(file,`<!doctype html><meta charset=utf-8><button id="return-btn">open</button><script>
 const $=id=>document.getElementById(id),selectedSupplier='vendor',olvToday=()=>'2026-01-01',olvEsc=String,olvFormatMoney=String;
 let sent;
 const chain={order(){return this},range(){return {data:[{line_id:'original-line',doc:'100',label:'sample',day:'2026-01-01',remaining:2,unit:'box',credit_left:6,item:'item'}]}}};
 const sb=()=>({rpc(name,args){if(name==='vendor_return_options')return chain;sent=args;return {data:'receipt'}}});
 const olvToast=()=>{},loadTransactions=async()=>{},loadSuppliers=async()=>{};
 ${src}
 $('return-btn').click();
 setTimeout(()=>{
 const qty=document.querySelector('.rt-q');
 if(qty.max!=='2')return;
 $('rt-reason').value='fixture';qty.value='3';$('rt-save').click();
 if(sent||!$('rt-err').textContent)return;
 qty.value='1';$('rt-save').click();
 if(sent.p_lines[0].line_id==='original-line'&&sent.p_lines[0].qty===1&&sent.p_amount===null)
 document.body.textContent='PASS-RETURNS';
 },50);</script>`);
 const result=execFileSync(process.env.CHROME_BIN||'google-chrome',['--headless','--disable-gpu','--disable-background-networking','--user-data-dir='+join(dir,'profile'),'--virtual-time-budget=1500','--dump-dom',pathToFileURL(file).href],{encoding:'utf8',timeout:30000,stdio:['ignore','pipe','pipe']});
 assert.ok(result.includes('<body>PASS-RETURNS</body>'),result.slice(-350));
 }finally{rmSync(dir,{recursive:true,force:true})}
});
