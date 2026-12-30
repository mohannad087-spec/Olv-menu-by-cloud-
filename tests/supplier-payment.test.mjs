import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {webcrypto as crypto,randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {BIN,startPg,STAFF} from './db/pg.mjs';
const read=f=>readFileSync(new URL('../accounting/'+f,import.meta.url),'utf8');
// Match the existing allocation rules (targeted amounts first, then oldest debt).
const views=`create or replace view public.supplier_balances as  SELECT supplier_id,
    COALESCE(sum(
        CASE
            WHEN type = 'invoice'::text THEN amount
            ELSE 0::numeric
        END), 0::numeric) AS total_invoiced,
    COALESCE(sum(
        CASE
            WHEN type = 'payment'::text THEN amount
            ELSE 0::numeric
        END), 0::numeric) AS total_paid,
    COALESCE(sum(
        CASE
            WHEN type = 'invoice'::text THEN amount
            ELSE - amount
        END), 0::numeric) AS balance,
    COALESCE(sum(
        CASE
            WHEN type = 'credit'::text THEN amount
            ELSE 0::numeric
        END), 0::numeric) AS total_credits
   FROM supplier_transactions
  GROUP BY supplier_id;
create or replace view public.purchase_invoice_settlement as  WITH debts AS (
         SELECT t.id,
            t.supplier_id,
            t.invoice_id,
            t.transaction_date,
            t.created_at,
            GREATEST(t.amount - COALESCE(( SELECT sum(p_1.amount) AS sum
                   FROM supplier_transactions p_1
                  WHERE t.invoice_id IS NOT NULL AND p_1.invoice_id = t.invoice_id AND p_1.type = 'payment'::text), 0::numeric), 0::numeric) AS gross_open
           FROM supplier_transactions t
          WHERE t.type = 'invoice'::text
        ), targeted AS (
         SELECT d.id,
            d.supplier_id,
            d.invoice_id,
            d.transaction_date,
            d.created_at,
            d.gross_open,
            LEAST(d.gross_open, COALESCE(( SELECT sum(p_1.amount) AS sum
                   FROM supplier_transactions p_1
                  WHERE d.invoice_id IS NOT NULL AND p_1.type = 'payment'::text AND p_1.invoice_id IS NULL AND p_1.applies_to_invoice = d.invoice_id), 0::numeric)) AS targeted_paid
           FROM debts d
        ), pool AS (
         SELECT f.supplier_id,
            f.free_paid - COALESCE(( SELECT sum(x.targeted_paid) AS sum
                   FROM targeted x
                  WHERE x.supplier_id = f.supplier_id), 0::numeric) AS free_paid
           FROM ( SELECT supplier_transactions.supplier_id,
                    sum(supplier_transactions.amount) AS free_paid
                   FROM supplier_transactions
                  WHERE supplier_transactions.type = 'payment'::text AND supplier_transactions.invoice_id IS NULL
                  GROUP BY supplier_transactions.supplier_id) f
        ), run AS (
         SELECT x.id,
            x.supplier_id,
            x.invoice_id,
            x.transaction_date,
            x.created_at,
            x.gross_open,
            x.targeted_paid,
            x.gross_open - x.targeted_paid AS open_amount,
            COALESCE(sum(x.gross_open - x.targeted_paid) OVER (PARTITION BY x.supplier_id ORDER BY x.transaction_date, x.created_at, x.id ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING), 0::numeric) AS older_open
           FROM targeted x
        )
 SELECT r.invoice_id,
    r.supplier_id,
    r.gross_open AS open_amount,
    r.targeted_paid + LEAST(r.open_amount, GREATEST(COALESCE(p.free_paid, 0::numeric) - r.older_open, 0::numeric)) AS settled_later,
    r.open_amount - LEAST(r.open_amount, GREATEST(COALESCE(p.free_paid, 0::numeric) - r.older_open, 0::numeric)) AS remaining
   FROM run r
     LEFT JOIN pool p ON p.supplier_id = r.supplier_id
  WHERE r.invoice_id IS NOT NULL;`;
const sid='00000000-0000-4000-8000-0000000000f1';
const invoice=randomUUID();
function call({ref=randomUUID(),id=invoice,amount=4,expected=10,credit=false,method='cash'}={}){
 return `select pay_supplier_checked('${ref}','${sid}',${id?"'"+id+"'":"null"},${amount},${expected},'${method}',current_date,'test',${credit})`;
}
test('supplier ledger transactions',{skip:!BIN},async t=>{
 const pg=startPg();
 try{
  function fixture(){
    const d=pg.db(2);
    d.admin(views+read('schema-supplier-payment.sql'));
    d.admin(`insert into purchase_invoices(id,supplier_id,total_amount,payment_type) values ('${invoice}','${sid}',10,'credit');
      insert into supplier_transactions(supplier_id,type,amount,invoice_id) values ('${sid}','invoice',10,'${invoice}');`);
    return d;
  }
  const balance=d=>Number(d.admin('select balance from supplier_balances'));
  await t.test('two devices paying the same snapshot with different refs cannot double post',async()=>{
    const d=fixture();
    const results=await Promise.all([d.async(call()),d.async(call())]);
    assert.equal(results.filter(x=>x.ok).length,1,JSON.stringify(results));
    assert.match(results.find(x=>!x.ok).err,/الرصيد/);
    assert.equal(balance(d),6);
  });
  await t.test('lost reply and concurrent retry return the same transaction',async()=>{
    const d=fixture(),ref=randomUUID();
    const both=await Promise.all([d.async(call({ref})),d.async(call({ref}))]);
    assert.ok(both.every(x=>x.ok&&x.out===ref),JSON.stringify(both));
    assert.equal(d.run(call({ref})),ref);
    assert.throws(()=>d.run(call({ref,method:'bank'})),/مرجع/);
    assert.equal(balance(d),6);
    d.run(call({expected:6,amount:6}));
    assert.equal(balance(d),0);
    d.admin(read('rollback-supplier-payment.sql'));
    assert.equal(balance(d),0);
  });
  await t.test('free payment and invoice payment serialize on one supplier',async()=>{
    const d=fixture();
    const both=await Promise.all([d.async(call({id:null,amount:7})),d.async(call({amount:7}))]);
    assert.equal(both.filter(x=>x.ok).length,1,JSON.stringify(both));
    assert.equal(balance(d),3);
  });
  await t.test('credit notes cap invoice payment, advance requires explicit confirmation',()=>{
    const d=fixture();
    d.admin(`insert into supplier_transactions(supplier_id,type,amount) values ('${sid}','credit',7)`);
    assert.throws(()=>d.run(call({credit:true})),/المستحق/);
    assert.throws(()=>d.run(call({id:null,expected:3})),/المستحق/);
    d.run(call({id:null,expected:3,credit:true}));
    assert.equal(balance(d),-1);
  });
  await t.test('reject staff, invalid amount, missing or voided invoice',()=>{
    const d=fixture();
    assert.throws(()=>d.run(call(),STAFF),/مصرح/);
    for(const amount of [0,-1,1.001])assert.throws(()=>d.run(call({amount})),/صالحة/);
    assert.throws(()=>d.run(call({id:randomUUID()})),/الفاتورة/);
    d.admin("update purchase_invoices set status='voided'");
    assert.throws(()=>d.run(call()),/الفاتورة/);
    assert.equal(balance(d),10);
  });
 }finally{pg.stop()}
});
test('offline transport never fabricates a supplier payment',async()=>{
 const window={OLV_LOCAL_OFFLINE:true,addEventListener(){},dispatchEvent(){}};
 vm.runInNewContext(read('assets/offline-queue.js'),{window,localStorage:{getItem:()=>null},CustomEvent,Headers,Response});
 await assert.rejects(window.olvOfflineFetch('/rest/v1/rpc/pay_supplier_checked',{method:'POST',body:'{}'}),/Failed to fetch/);
 assert.equal(window.olvGetOfflineQueueCount(),0);
});
test('payment UI rejects empty response, retains retry ID, then renews it',async()=>{
 const window={olvSupplierPaymentOnlineOnly:true},refs=[];
 vm.runInNewContext(read('assets/supplier-payment.js'),{window,crypto,navigator:{onLine:true}});
 const client={rpc:async(fn,b)=>{assert.equal(fn,'pay_supplier_checked');refs.push(b.p_ref);return {data:refs.length===1?null:b.p_ref}}};
 const pay=()=>window.olvPaySupplier(client,{supplier_id:sid,amount:2,payment_method:'cash'},10);
 await assert.rejects(pay(),/تأكيد/);
 await pay();await pay();
 assert.equal(refs[0],refs[1]);assert.notEqual(refs[1],refs[2]);
});

test('invoice history does not substitute the original debt for unavailable or duplicate settlements',async()=>{
 const source=read('assets/purchase-invoices-main.js');
 const code=source.slice(source.indexOf('let historyVersion='),source.indexOf('function visibleInvoices()'));
 const base={id:invoice,status:'active',supplier_id:sid,payment_type:'partial',paid_amount:2,total_amount:10};
 let result;
 const db={from:()=>({select:()=>({order:()=>({limit:async()=>({data:[base]})}),in:async()=>result})})};
 const ctx={window:{supabaseClient:db,olvRole:'owner'},document:{getElementById:()=>({})},olvEsc:String,money:String,
   invRows:[],invFrom:null,invTo:null,HISTORY_LIMIT:60,payable:{},renderHistory(){},olvShowError(_,e){throw e}};
 vm.runInNewContext(code,ctx);
 const valid={invoice_id:invoice,remaining:'3.50'};
 for(result of [{error:Error('offline')},{data:[]},{data:[valid,valid]},{data:[{...valid,remaining:null}]}]){
   await ctx.loadHistory();
   assert.equal(ctx.invRows[0].remaining,null);
   assert.equal(ctx.invRows[0].settledLater,false);
   assert.equal(ctx.invRows[0].showPay,false);
   assert.equal(ctx.payable[invoice],undefined);
 }
 result={data:[valid]};
 await ctx.loadHistory();
 assert.equal(ctx.payable[invoice].remaining,3.5);
});
test('cashier double click does not submit a second request',async()=>{
 const window={olvSupplierPaymentOnlineOnly:true};
 vm.runInNewContext(read('assets/supplier-payment.js'),{window,crypto,navigator:{onLine:true}});
 let release;
 const client={rpc:(_,args)=>new Promise(resolve=>{release=()=>resolve({data:args.p_ref})})};
 const pay=()=>window.olvPaySupplier(client,{supplier_id:sid,amount:2,payment_method:'cash'},10);
 const first=pay();
 await assert.rejects(pay(),/قيد التأكيد/);
 release();await first;
});

test('invoice draft is cleared only after confirmation, after atomic order receipt and before drawer follow-up',async()=>{
 const src=read('assets/purchase-invoices-main.js');
 const tail=src.slice(src.indexOf('        sent = true;\n        const { data: savedId'),src.indexOf('      } catch (err) {\n        // النت انقطع: ممكن الطلب وصل'));
 assert.ok(tail.includes('clearDraft()'));
 const finish=src.slice(src.indexOf('    async function finishConfirmedInvoice'),src.indexOf('    // ---------- السجل ----------'));
 const events=[],messages=[];
 const noop=()=>{};
 let reply=null;
 const window={scrollTo:noop,supabaseClient:{
  rpc:async fn=>{events.push(fn);if(fn==='set_purchase_order_status')throw Error('offline');return {data:reply}},
  from(){events.push('drawer');throw Error('offline')}
 }};
 const ctx={window,editingId:null,fromOrderId:'order',orderVersion:1,receiptRef:'ref',fromDrawer:true,T:{},paid:2,attachment:null,payloadLines:[],
  supplierId:sid,document:{getElementById:()=>({remove:noop,value:''}),querySelectorAll:()=>[]},
  olvToday:noop,learnAliases:noop,clearDraft:()=>events.push('clear'),endEdit:noop,clearPages:noop,
  syncDrawerBox:noop,renderLines:noop,openForm:noop,loadItems:noop,loadHistory:noop,newLine:()=>({}),errBox:{},
  olvShowError:(_,err)=>messages.push(err.message)};
 const submit=vm.runInNewContext(finish+'; (async()=>{'+tail+'})',ctx);
 await assert.rejects(submit(),/Failed to fetch/);
 assert.deepEqual(events,['receive_order_checked']);
 assert.equal(ctx.fromOrderId,'order');
 reply=invoice;events.length=0;
 await submit();
 assert.deepEqual(events,['receive_order_checked','clear','drawer']);
 assert.equal(ctx.fromOrderId,null);
 assert.match(messages[0],/لا تعيد تسجيلها/);
 assert.match(messages[0],/الدرج/);
 assert.doesNotMatch(messages[0],/الطلبية/);
});
