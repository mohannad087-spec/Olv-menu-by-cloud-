import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {randomUUID} from 'node:crypto';
import {BIN,startPg,STAFF} from './db/pg.mjs';

const read=path=>fs.readFileSync(new URL('../accounting/'+path,import.meta.url),'utf8');
const queue=read('assets/offline-queue.js');
function device(fetch) {
  const store=new Map();
  const window={OLV_LOCAL_OFFLINE:true,addEventListener(){},dispatchEvent(){}};
  const localStorage={getItem:k=>store.get(k),setItem:(k,v)=>store.set(k,v)};
  vm.runInNewContext(queue,{window,localStorage,fetch,Headers,Response,CustomEvent,atob,console:{error(){}}});
  window.pay=(body,fn='settle_table_tab_checked')=>window.olvOfflineFetch('/rest/v1/rpc/'+fn,{method:'POST',body:JSON.stringify(body)});
  return window;
}
test('legacy conflict is retained even if another terminal closed the tab',async()=>{
  const id=randomUUID();
  const w=device(async url=>url.includes('sales_entries')?
    Response.json([{id,tab_open:false,status:'completed'}]):
    Response.json({message:'الحساب انسدّد أو انلغى قبل'},{status:400}));
  await w.pay({p_sale_ids:[id],p_cash:0,p_card:2},'settle_table_tab');
  await w.olvFlushOfflineQueue();
  assert.equal(w.olvGetOfflineFailed().length,1);
  assert.equal(w.olvPendingTabPayments().length,0);
});
test('two independent checkout queues and PostgreSQL sessions',{skip:!BIN},async t=>{
  const pg=startPg();
  try {
    const d=pg.db(2);
    d.admin(read('schema-table-payment.sql'));
    const open=(ref,table=1)=>d.run(`select place_table_order(current_date,2,null,'[{"product_id":"00000000-0000-4000-8000-000000000301","qty":1,"addon_ids":[]}]','${ref}','${table}')`);
    const args=id=>({p_payment_ref:randomUUID(),p_sale_ids:[id],p_client_refs:[],p_cash:2,p_card:0});
    const sql=b=>`select settle_table_tab_checked('${b.p_payment_ref}','{${b.p_sale_ids}}','{${b.p_client_refs}}',${b.p_cash},${b.p_card},0,current_date)`;
    const count=()=>d.admin('select count(*) from tab_payment_receipts');
    const transport=async(_,opts)=>{
      const r=await d.async(sql(JSON.parse(opts.body)));
      return r.ok?Response.json(r.out):Response.json({message:r.err},{status:400});
    };
    await t.test('offline card collection cannot disappear after cash payment elsewhere',async()=>{
      const id=open(randomUUID());
      const a=device(transport),b=device(transport);
      await a.pay(args(id));
      await b.pay({...args(id),p_cash:0,p_card:2});
      await a.olvFlushOfflineQueue();
      assert.equal(a.olvPendingTabPayments().length,0);
      assert.equal(b.olvPendingTabPayments().length,1);
      await b.olvFlushOfflineQueue();
      assert.equal(b.olvGetOfflineFailed().length,1);
      assert.match(b.olvGetOfflineFailed()[0].reason,/انسدّد/);
      assert.equal(count(),'1');
      assert.equal(d.admin(`select trim_scale(cash_amount),trim_scale(card_amount) from sales_entries where id='${id}'`),'2|0');
    });
    await t.test('response lost after commit, replay returns one receipt and one print',async()=>{
      const client=randomUUID(),id=open(client),body={...args(id),p_sale_ids:[],p_client_refs:[client]};
      let lost=true;
      const w=device(async(...a)=>{
        const r=await transport(...a);
        if(lost){lost=false;throw Error('connection lost');}
        return r;
      });
      await w.pay(body);
      await w.olvFlushOfflineQueue();
      assert.equal(w.olvPendingTabPayments()[0].ids[0],'local-'+client);
      await w.olvFlushOfflineQueue();
      assert.equal(w.olvGetOfflineQueueCount(),0);
      assert.equal(w.olvGetOfflineFailed().length,0);
      assert.equal(d.run(sql(body)),id);
      assert.equal(d.admin(`select count(*) from print_jobs where sale_id='${id}' and job_type='receipt'`),'1');
      assert.throws(()=>d.run(sql({...body,p_cash:0,p_card:2})),/مرجع/);
      assert.throws(()=>d.run(sql(body),STAFF),/مرجع/);
    });
    await t.test('partial resolution and one-cent underpayment leave the full tab open',()=>{
      const id=open(randomUUID()),body=args(id);
      assert.throws(()=>d.run(sql({...body,p_client_refs:[randomUUID()]})),/مطابقة/);
      assert.throws(()=>d.run(sql({...body,p_cash:1.99})),/مجموع/);
      assert.equal(d.admin(`select tab_open from sales_entries where id='${id}'`),'t');
    });
    await t.test('simultaneous distinct payments settle once',async()=>{
      const id=open(randomUUID(),2);
      const both=await Promise.all([d.async(sql(args(id))),d.async(sql(args(id)))]);
      assert.equal(both.filter(x=>x.ok).length,1);
      assert.equal(count(),'3');
    });
    await t.test('another session changes the price before an offline split retry',async()=>{
      const id=open(randomUUID(),2);
      const item=d.admin(`select id from sale_items where sale_id='${id}'`);
      const ref=randomUUID();
      const split=version=>`select split_table_tabs('${JSON.stringify([{sale_id:id,items:[{id:item,qty:1,have:1,version}]}])}','${ref}')`;
      const edit=await d.async(`select edit_sale_item('${item}',null,3,'price check',1,gen_random_uuid(),1)`);
      assert.ok(edit.ok,edit.err);
      const old=await d.async(split(1),STAFF);
      assert.equal(old.ok,false);
      assert.match(old.err,/جهاز ثاني/);
      assert.equal(d.admin(`select count(*) from split_log where client_ref='${ref}'`),'0');
      assert.equal(d.admin(`select trim_scale(unit_price) from sale_items where id='${item}'`),'3');
    });
    await t.test('rollback preserves payment evidence and supports reinstall',()=>{
      d.admin(read('rollback-table-payment.sql'));
      assert.equal(count(),'3');
      d.admin(read('schema-table-payment.sql'));
      assert.equal(count(),'3');
    });
  } finally { pg.stop(); }
});

test('checkout UI: double click, mixed local IDs and unrelated pending requests',async()=>{
  const page=read('tables.html');
  const source=page.slice(page.indexOf('const cloudId ='),page.indexOf('function openSheet('));
  const id=randomUUID(),ref=randomUUID(),calls=[],messages=[],controls={};
  const box={querySelector:key=>controls[key]??={value:0,classList:{toggle(){}},addEventListener(name,cb){this[name]=cb}}};
  const window=device(async()=>Response.json({}));
  await window.pay({p_sale_ids:[randomUUID()],p_payment_ref:randomUUID()});
  const ctx={window,newRef:randomUUID,olvWithApproval:(_,fn)=>fn(),olvToday:()=> '2026-12-28',
    olvIcon:String,olvEsc:String,olvFormatMoney:String,saleTotal:()=>1,payIds:null,payKey:null,
    olvToast:s=>messages.push(s),sheet:{close(){}},load(){},
    db:{rpc:async(fn,body)=>{calls.push({fn,body});return {data:id};}}};
  vm.runInNewContext(source,ctx);
  ctx.renderPay({label:'1',tabs:[{id},{id:'local-'+ref}]},box);
  controls['#pay-cash'].value=2.01;
  controls['#pay-cash'].input();
  assert.equal(controls['#pay-go'].disabled,true);
  controls['#pay-allcash'].click();
  await Promise.all([controls['#pay-go'].click(),controls['#pay-go'].click()]);
  assert.equal(calls.length,1);
  assert.equal(calls[0].fn,'settle_table_tab_checked');
  assert.equal(calls[0].body.p_client_refs[0],ref);
  assert.equal(calls[0].body.p_sale_ids[0],id);
  assert.ok(calls[0].body.p_payment_ref);
  assert.match(messages[0],/انسدّد/);
});
