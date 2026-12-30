import test,{before,after} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import vm from 'node:vm';
import {BIN,startPg,STAFF} from './db/pg.mjs';
const read = f => readFileSync(new URL('../accounting/'+f,import.meta.url),'utf8');
const sql = name => read('schema-'+name+'.sql');
let pg;
before(()=>{if(BIN)pg=startPg();else if(process.env.CI)throw Error('PostgreSQL required')});
after(()=>pg?.stop());
const dbtest = (name,fn)=>test(name,{skip:!BIN},fn);
function fixture(){
  const d=pg.db();
  d.admin(`grant usage on schema auth to authenticated; create table payroll_payments(id uuid primary key,profile_id uuid,period_start date,period_end date,hours_worked numeric,
    hourly_wage numeric,gross_amount numeric,advances_deducted numeric,net_amount numeric,note text,paid_by uuid,paid_at timestamptz default now());
    create table payroll_adjustments(amount numeric,id uuid primary key,profile_id uuid,settled_payroll_id uuid);
    create policy test_adv on salary_advances for all to authenticated using(true) with check(true);
    create policy test_exp on expenses for all to authenticated using(true) with check(true);
    insert into expense_categories(name) values ('رواتب وأجور');`);
  for(const name of ['payroll-hardening','payroll-expense','payroll-bonus-separate','payroll-pay-date','advance-installments','payroll-atomic']) d.admin(sql(name));
  return d;
}
const pay=(id,adv='{}',amount=0,date='null',snapshot="null,0,null,0")=>{
  const [last,count,prev,carry]=snapshot.split(',');
  return `select post_payroll_checked('${id}','${STAFF}',current_date,current_date,8,2,16,${amount},10,null,'{}','${adv}',${last},'drawer',0,${date},${count},${prev},${carry},0)`;
};
const advance=d=>d.admin(`insert into salary_advances(profile_id,amount,installment) values ('${STAFF}',20,5) returning id`);
dbtest('failure after split rolls back installment, expense and payroll',()=>{
  const d=fixture(),id=advance(d);
  assert.throws(()=>d.run(pay(randomUUID(),'{'+id+'}',5,'current_date+5')),/تاريخ غير صالح/);
  assert.equal(d.admin('select count(*),sum(amount),count(settled_payroll_id) from salary_advances'),'1|20.00|0');
  assert.equal(d.admin('select count(*) from payroll_payments'),'0');
  assert.equal(d.admin('select count(*) from expenses'),'0');
});
dbtest('successful installment is settled exactly once',()=>{
  const d=fixture(),id=advance(d),key=randomUUID(),q=pay(key,'{'+id+'}',5);
  assert.equal(d.run(q),key);
  assert.throws(()=>d.run(q),/مسبق/);
  assert.equal(d.admin('select sum(amount) filter(where settled_payroll_id is null),sum(amount) filter(where settled_payroll_id is not null) from salary_advances'),'15.00|5.00');
  assert.equal(d.admin('select count(*) from expenses'),'1');
});
dbtest('same period partial payments require a fresh balance, including simultaneous attempts',async()=>{
  const d=fixture(),id=randomUUID(); d.run(pay(id));
  const next=()=>pay(randomUUID(),'{}',0,'null',`current_date,1,'${id}',6`);
  const results=await Promise.all([d.async(next()),d.async(next())]);
  assert.equal(results.filter(x=>x.ok).length,1,JSON.stringify(results));
  assert.match(results.find(x=>!x.ok).err,/stale_ledger/);
  assert.equal(d.admin('select count(*) from payroll_payments'),'2');
});
dbtest('staff role cannot post payroll and paid advances cannot be deducted',()=>{
  const d=fixture(),id=advance(d);
  assert.throws(()=>d.run(pay(randomUUID()),STAFF),/مصرح/);
  d.admin("update salary_advances set paid_at=now()");
  assert.throws(()=>d.run(pay(randomUUID(),'{'+id+'}',5)),/السلف/);
  d.admin(read('rollback-payroll-atomic.sql')); d.admin(sql('payroll-atomic'));
});
function sale(d,paid=false) {
  d.admin(sql('staff-void-net'));
  const id=d.admin("insert into sales_entries(cash_amount,card_amount,delivery_amount,discount_amount) values (1,1,1.20,0.8) returning id");
  d.admin(`insert into salary_advances(profile_id,sale_id,kind,amount,paid_at) values ('${STAFF}','${id}','purchase',3.20,${paid?'now()':'null'})`);
  const lines=d.admin(`insert into sale_items(sale_id,product_name,qty,unit_price) values ('${id}','A',1,2),('${id}','B',1,2) returning id`).split('\n');
  return lines.map(k=>()=>d.run(`select void_sale_item('${k}','اختبار')`));
}
dbtest('mixed refund and employee charge share the discount once',()=>{
  const d=pg.db(),[first,last]=sale(d);
  first();
  assert.equal(d.admin('select cash_amount,card_amount,delivery_amount,discount_amount from sales_entries'),'0.50|0.50|0.60|0.40');
  assert.equal(d.admin('select amount from salary_advances'),'1.60');
  last();
  assert.equal(d.admin('select count(*) from salary_advances'),'0');
  assert.equal(d.admin('select cash_amount+card_amount+delivery_amount+discount_amount from sales_entries'),'0.00');
});
dbtest('directly paid employee purchase survives both cancellation triggers',()=>{
  const d=pg.db(),lines=sale(d,true);lines.forEach(f=>f());
  assert.equal(d.admin('select amount from salary_advances'),'3.20');
});
const page=read('payroll.html');
test('preview has no auto-close, payroll uses one RPC and no insert fallback',()=>{
  for(const [,body] of page.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g))new vm.Script(body);
  assert.doesNotMatch(page,/rpc\("(auto_close_missing_punches|split_advance_installment|record_payroll_payment)"|from\("payroll_payments"\).insert/);
  assert.match(page,/rpc\("post_payroll_checked"/);
});
test('offline payroll and deductions never return fake success',async()=>{
  const window={OLV_LOCAL_OFFLINE:true,addEventListener(){},dispatchEvent(){}};
  vm.runInNewContext(read('assets/offline-queue.js'),{window,localStorage:{getItem:()=>null},CustomEvent,Headers,Response});
  for(const path of ['rpc/hr_create_record','rpc/hr_set_evidence','rpc/post_payroll_checked','rpc/split_advance_installment','payroll_adjustments','salary_advances'])
    await assert.rejects(window.olvOfflineFetch('/rest/v1/'+path,{method:'POST'}),/fetch/);
});
test('estimated or missing entry is excluded, including timestamps in different time zones',()=>{
  const source=page.slice(page.indexOf('function estimatedEntry('),page.indexOf('async function readWaivers'));
  const check=vm.runInNewContext(source+';estimatedEntry');
  const auto=new Set(['s|'+Date.parse('2026-12-01T10:00:00+03:00')]);
  const late={profile_id:'s',late_min:15,first_punch:'2026-12-01T07:00:00Z'};
  assert.equal(check(late,auto),true);
  assert.equal(check({...late,first_punch:null},auto),true);
  assert.equal(check({...late,profile_id:'other'},auto),false);
});
test('failed auto-punch lookup stops late approval before inserting',async()=>{
  const source=page.slice(page.indexOf('async function approveLate('),page.indexOf('async function approveLate(')+page.slice(page.indexOf('async function approveLate(')).indexOf('\n    }\n')+6);
  let error;
  const approve=vm.runInNewContext(source+';approveLate',{verified:true,computing:false,previewRows:[{profileId:'s',late:{items:[{}]}}],
    window:{supabaseClient:{auth:{getSession:async()=>({data:{session:null}})}}},OLV_LATE_FROM:'2026-12-01',range:{to:'2026-12-02'},
    estimatedPunches:async()=>{throw Error('missing punches')},errBox:{},olvShowError:(_,err)=>error=err});
  await approve('s',{});
  assert.equal(error.message,'missing punches');
});
test('HR evidence excludes estimated punches and fails closed on lookup error',async()=>{
  const window={};
  vm.runInNewContext(read('assets/hr-common.js'),{window});
  const chain=result=>new Proxy({},{get:(_,key)=>key==='range'?async()=>result:()=>chain(result)});
  const first='2026-12-10T07:00:00Z';
  const event={first_punch:first,work_date:'2026-12-10',profile_id:'s',status:'late',late_min:15};
  const punches={data:[{profile_id:'s',punched_at:first}]};
  window.supabaseClient={rpc:()=>chain({data:[event]}),from:()=>chain(punches)};
  const readRows=()=>window.OLV_HR.loadAttendance('s','2026-12-01','2026-12-20');
  assert.equal((await readRows()).length,0);
  punches.data=[];
  assert.equal((await readRows()).length,1);
  punches.error=new Error('unavailable');
  await assert.rejects(readRows(),/unavailable/);
});

function linkedPurchase(d,amount=1.70) {
  d.admin(sql('staff-void-net'));
  d.admin(sql('staff-edit-integrity'));
  const sale=d.admin("insert into sales_entries(cash_amount,card_amount,delivery_amount,discount_amount) values (0,0,0,2) returning id");
  const line=d.admin(`insert into sale_items(sale_id,product_name,qty,unit_price) values ('${sale}','test',1,2) returning id`);
  const debt=d.admin(`insert into salary_advances(profile_id,sale_id,kind,amount) values ('${STAFF}','${sale}','purchase',${amount}) returning id`);
  return {sale,line,debt};
}
dbtest('staff purchase: price and qty revise the open debt, paid edits roll back',()=>{
  const d=fixture(),{sale,line,debt}=linkedPurchase(d);
  d.admin(`update sale_items set unit_price=3 where id='${line}'`);
  assert.equal(d.admin("select amount from salary_advances"),'2.55');
  d.admin(`update sale_items set qty=2 where id='${line}'`);
  assert.equal(d.admin("select amount from salary_advances"),'5.10');
  assert.throws(()=>d.admin(`insert into sale_items(sale_id,product_name,qty,unit_price) values ('${sale}','other',1,3)`),/ذمة قائمة/);
  d.admin(`update salary_advances set paid_at=now() where id='${debt}'`);
  assert.throws(()=>d.admin(`update sale_items set qty=1 where id='${line}'`),/مسددة/);
  assert.equal(d.admin("select trim_scale(qty) from sale_items"),'2');
  d.admin(read('rollback-staff-edit-integrity.sql'));
  assert.equal(d.admin("select amount from salary_advances"),'5.10');
});
dbtest('legacy or exceptional employee amount cannot be silently repriced',()=>{
  const d=fixture(),{line}=linkedPurchase(d,1.60);
  assert.throws(()=>d.admin(`update sale_items set unit_price=4 where id='${line}'`),/غير مطابقة/);
  assert.equal(d.admin('select amount from salary_advances'),'1.60');
  assert.equal(d.admin('select trim_scale(unit_price) from sale_items'),'2');
});
dbtest('purchase installment links both parts to the sale and prevents partial cancellation',()=>{
  const d=fixture(),{sale,line,debt}=linkedPurchase(d);
  d.admin("update salary_advances set installment=1");
  d.run(pay(randomUUID(),'{'+debt+'}',1));
  assert.equal(d.admin(`select count(*),count(settled_payroll_id),sum(amount) from salary_advances where sale_id='${sale}'`),'2|1|1.70');
  assert.throws(()=>d.run(`select void_sale_item('${line}','test')`),/مقسّمة/);
  assert.throws(()=>d.run(`select void_sale('${sale}','test')`),/مقسّمة/);
  assert.equal(d.admin("select status from sales_entries"),'completed');
});
dbtest('unchanged single debt still follows cancellation',()=>{
  const d=fixture(),{line}=linkedPurchase(d);
  d.run(`select void_sale_item('${line}','test')`);
  assert.equal(d.admin("select count(*) from salary_advances"),'0');
});

dbtest('production signatures: save bonus without a 15-argument overload and preserve operating expense day',()=>{
  const d=fixture();
  d.admin('drop function record_payroll_payment(uuid,uuid,date,date,numeric,numeric,numeric,numeric,numeric,text,uuid[],uuid[],date,text,numeric)');
  const id=randomUUID();
  assert.equal(d.run(pay(id).replace("'drawer',0,","'drawer',3.50,")),id);
  assert.equal(d.admin("select bonus_amount=3.5 and expense_date=(p.paid_at at time zone 'UTC')::date from payroll_payments p join expenses e on e.payroll_payment_id=p.id"),'t');
});
dbtest('reject an earlier period even with a fresh snapshot',()=>{
  const d=fixture(),id=randomUUID();
  d.run(pay(id));
  const back=pay(randomUUID(),'{}',0,'null',`current_date,1,'${id}',6`).replace('current_date,current_date','current_date-2,current_date-1');
  assert.throws(()=>d.run(back),/الفترة/);
  assert.equal(d.admin('select count(*) from expenses'),'1');
});
dbtest('no settlement when a linked expense is missing or already changed',()=>{
  const d=fixture(),id=advance(d);
  d.admin("with e as (insert into expenses(expense_date,amount,description,payment_type) values(current_date,4,'fixture','cash') returning id) update salary_advances set expense_id=(select id from e)");
  assert.throws(()=>d.run(pay(randomUUID(),'{'+id+'}',5)),/مصروف/);
  assert.equal(d.admin('select count(*) from payroll_payments'),'0');
  assert.equal(d.admin('select amount from salary_advances'),'20.00');
});

dbtest('dated payroll updates both dates and refuses an ambiguous second noon timestamp',()=>{
  const d=fixture(),id=randomUUID();
  d.run(pay(id,'{}',0,'current_date-2'));
  assert.equal(d.admin("select expense_date=current_date-2 and expense_date=(paid_at at time zone 'Asia/Amman')::date from payroll_payments p join expenses e on e.payroll_payment_id=p.id"),'t');
  assert.throws(()=>d.run(pay(randomUUID(),'{}',0,'current_date-2',`current_date,1,'${id}',6`)),/ترتيب/);
  assert.equal(d.admin("select count(*) from payroll_payments"),'1');
});
dbtest('zero payout posts without a phantom expense',()=>{
  const d=fixture(),id=randomUUID();
  d.run(pay(id).replace(',10,null,',',0,null,').replace("'drawer'",'null'));
  assert.equal(d.admin("select count(*) from expenses"),'0');
  assert.equal(d.admin("select count(*) from payroll_payments"),'1');
});
dbtest('current stock guard and HR triggers work together, rollback preserves existing staff debt',()=>{
  const d=fixture();
  d.admin(sql('sale-original-stock'));
  const {line}=linkedPurchase(d);
  d.admin("update sale_items set qty=2 where id='"+line+"'");
  assert.equal(d.admin("select amount from salary_advances"),'3.40');
  d.admin(read('rollback-staff-edit-integrity.sql'));
  d.admin(read('rollback-staff-void-net.sql'));
  assert.equal(d.admin("select amount from salary_advances"),'3.40');
  d.admin(sql('staff-void-net'));
  d.admin(sql('staff-edit-integrity'));
  d.run("select void_sale_item('"+line+"','test')");
  assert.equal(d.admin("select count(*) from salary_advances"),'0');
});
