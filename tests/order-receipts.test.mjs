import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {BIN,startPg,STAFF} from './db/pg.mjs';
const read=f=>readFileSync(new URL('../accounting/'+f,import.meta.url),'utf8');
const id=n=>'00000000-0000-4000-8000-000000000'+n;
test('order receipt, retries, concurrent partial and reversal',{skip:!BIN},async()=>{
 const pg=startPg();
 try{
 const d=pg.db(2),src=read('schema-purchase-orders.sql');
 d.admin(src.slice(src.indexOf('create or replace function public.save_purchase_order(')));
 d.admin(read('schema-order-receipts.sql'));
 d.admin(read('rollback-order-receipts.sql'));
 d.admin(read('schema-order-receipts.sql'));
 const vendor=id('0f1'),item={ingredient_id:id(201),qty:5,factor:2,est_unit_price:4};
 const save=(o,lines)=>"select save_order_checked('"+randomUUID()+"',"+(o?"'"+o+"'":"null")+",1,'"+vendor+"',null,'"+JSON.stringify(lines)+"')->>'id'";
 const draft=d.run(save(null,[item]));
 const change=(status,v)=>"select change_order_checked('"+draft+"','"+status+"',"+v+")";
 assert.equal(d.run(save(draft,[{...item,qty:6}])),draft);
 assert.throws(()=>d.run(change('sent',1)),/تغيّرت/);
 assert.throws(()=>d.run(change('cancelled',1)),/تغيّرت/);
 assert.equal(d.run(change('sent',2)),draft);
 assert.throws(()=>d.run(change('cancelled',2)),/تغيّرت/);
 assert.throws(()=>d.run(change('sent',3)),/تغيّرت/);
 assert.equal(d.run(change('cancelled',3)),draft);
 const sql=save(null,[item]),o=d.run(sql);
 assert.equal(d.run(sql),o);
 assert.throws(()=>d.run(save(o,[item,{...item,qty:-1}])));
 const rem=()=>Number(d.run("select remaining from order_remaining('"+o+"')"));
 const stock=()=>Number(d.admin("select current_stock from ingredients where id='"+id(201)+"'"));
 assert.equal(stock(),100);
 assert.equal(rem(),10);
 const line=d.run("select id from order_remaining('"+o+"')");
 const receive=(qty,version=1,extra={},sid=vendor,dup=false)=>{
 const x={ingredient_id:id(201),order_line:line,qty,stock_unit:'كيلوغرام',unit_price:2,...extra};
 return "select receive_order_checked('"+o+"',"+version+",'"+randomUUID()+"','"+sid+"',null,current_date,0,null,null,'"+JSON.stringify(dup?[x,x]:[x])+"',0,null,0,false,false)";
 };
 for(const q of [receive(11),receive(1,1,{stock_unit:'g'}),receive(1,1,{},id(201)),receive(1,1,{},vendor,true),"select change_order_checked('"+o+"','received',1)"])assert.throws(()=>d.run(q));
 assert.throws(()=>d.run(receive(1),STAFF));
 const first=receive(3),inv=d.run(first);
 assert.equal(d.run(first),inv);
 const partial=()=>d.admin("select partial_receipt from purchase_orders where id='"+o+"'");
 assert.equal(partial(),'t');
 assert.equal(rem(),7);
 assert.throws(()=>d.run("select change_order_checked('"+o+"','cancelled',2)"));
 const both=await Promise.all([d.async(receive(2,2)),d.async(receive(2,2))]);
 assert.equal(both.filter(r=>r.ok).length,1);
 assert.equal(rem(),5);
 const status=()=>d.admin("select status from purchase_orders where id='"+o+"'");
 assert.equal(status(),'sent');
 const final=receive(5,3),last=d.run(final);
 assert.equal(status(),'received');
 assert.equal(partial(),'f');
 assert.equal(stock(),110);
 assert.equal(rem(),0);
 d.run("select void_purchase_invoice('"+last+"','test')");
 assert.equal(status(),'sent');
 assert.equal(rem(),5);
 assert.equal(partial(),'t');
 assert.throws(()=>d.run(final));
 assert.equal(stock(),105);
 const active=d.admin("select invoice_id from po_receipts where not reversed").split(/\s+/);
 assert.equal(active.length,2);
 for(const i of active) d.run("select void_purchase_invoice('"+i+"','review')");
 assert.equal(stock(),100);
 assert.equal(rem(),10);
 assert.equal(partial(),'f');
 assert.equal(status(),'sent');
 assert.throws(()=>d.run(first));
 assert.throws(()=>d.admin(read("rollback-order-receipts.sql")));
 }finally{pg.stop()}
});

import vm from 'node:vm';
test('prefill only remaining quantities, preserve fractional packs and require online RPC',async()=>{
 const src=read('assets/purchase-invoices-main.js');
 const lines=[{id:'a',ingredient_id:'i',remaining:6,factor:3,stock_unit:'kg',est_unit_price:9},
 {id:'b',ingredient_id:'i',remaining:1,factor:3,stock_unit:'kg',est_unit_price:9},
 {id:'c',remaining:0}];
 const node={value:'',closest:()=>({before(){}})};
 const ctx=vm.createContext({crypto:{randomUUID},navigator:{onLine:true},items:[{kind:'ingredient',id:'i',purchase_unit_factor:3}],
 newLine:x=>x,document:{getElementById:()=>node,createElement:()=>({})},
 window:{supabaseClient:{from:()=>({select:()=>({eq:()=>({single:()=>({data:{id:'o',status:'sent',receipt_version:4}})})})}),
 rpc:fn=>{assert.equal(fn,'order_remaining');return {data:lines}}}}});
 vm.runInContext(src.slice(src.indexOf('function requireReceiptConnection'),src.indexOf('let editingId = null;'))+
 src.slice(src.indexOf('async function prefillFromOrder'),src.indexOf('// ---------- ذاكرة المورّد')),ctx);
 await ctx.prefillFromOrder('o');
 assert.equal(ctx.lines.length,2);
 assert.equal(ctx.lines[0].qty,'2');
 assert.equal(ctx.lines[1].qty,'1');
 assert.equal(ctx.lines[1].price,'3');
 assert.equal(ctx.lines[1].orderLine,'b');
 ctx.navigator.onLine=false;
 await assert.rejects(ctx.prefillFromOrder('o'),/الإنترنت/);
});

test('WhatsApp link is offered only after saving and does not confirm dispatch',async()=>{
 const html=read('purchase-orders.html');
 const src=html.slice(html.indexOf('$("po-back").onclick'),html.indexOf('async function loadHistory()'));
 const els={}, events=[];
 const $=k=>els[k]??={dataset:{},addEventListener(_,fn){this.click=fn},showModal(){events.push('offer')},close(){events.push('close')}};
 $('po-wa').dataset.url='https://wa.me/example';
 let ok=false;
 vm.runInNewContext(src,{$,saving:false,orderId:'a',updateWa(){},render(){},loadHistory(){},
  async saveOrder(){events.push('save');if(!ok)throw Error('stale');return 'a'},
  olvShowError(_,err){events.push(err.message)}});
 await $('po-wa').click();
 assert.deepEqual(events,['save','stale']);
 ok=true;
 await $('po-wa').click();
 $('po-link').onclick();
 assert.deepEqual(events,['save','stale','save','offer','close']);
 assert.equal($('po-link').href,$('po-wa').dataset.url);
 assert.ok(!src.includes('change_order_checked'));
});
