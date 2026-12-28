// فحوصات المدقق المستقل على الـ commit 5e69eb0: ثلاث فحوصات ضابطة وخمس مشاكل
import nodeTest, { before, after } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import vm from "node:vm";
const { startPg, BIN } = await import("./db/pg.mjs");
if (!BIN && process.env.CI) throw new Error("PostgreSQL مش موجود على جهاز الـCI");
const test = (name, fn) => nodeTest(name, { skip: !BIN && "PostgreSQL مش مثبّت" }, fn);
let pg;
before(() => { if (BIN) pg = startPg(); });
after(() => pg?.stop());
const id = n => "00000000-0000-4000-8000-000000000" + n;
const paper = id(101), bag = id(103), sandwich = id(301), vendor = id("0f1");
const json = data => "'" + JSON.stringify(data).replaceAll("'", "''") + "'::jsonb";
function makeSale(d, paid = false) {
  const items = json([{product_id:sandwich,qty:paid ? 3 : 5,addon_ids:[]}]);
  const ref = randomUUID();
  const sale = d.run(paid
    ? `select record_sale(current_date,6,0,0,null,${items},'${ref}'::uuid)`
    : `select place_table_order(current_date,10,null,${items},'${ref}','1')`);
  const item = d.admin(`select id from sale_items where sale_id='${sale}'`);
  return { sale, item };
}
const quantities = d => d.admin("select string_agg(trim_scale(qty)::text,'+' order by qty) from sale_items where status='completed'");
const stock = d => Number(d.admin(`select current_stock from supplies where id='${bag}'`));
const buy = (d, lines) => d.run(`select record_purchase_invoice('${vendor}',null,current_date,0,null,null,${json(lines)})`);
const merge = (d, factor) => d.run(`select merge_supplies('${paper}','${bag}',${factor})`);
const cancel = (d, inv) => d.run(`select void_purchase_invoice('${inv}','اختبار')`);
function tryLegacy(d, sql) {
  try { d.run(sql); return true; }
  catch (err) {
    // Only an identifiable rejection of a legacy or stale call is allowed.
    if (!/مرجع|نسخة|إصدار|اصدار|حدّث|تحديث|جهاز ثاني|قديم|client_ref|expected_version|does not exist|stale|outdated/i.test(err.message)) throw err;
    return false;
  }
}

test("Control A — phase 2 is installed and a stable split reference works", () => {
  const d = pg.db(2);
  assert.equal(d.admin("select to_regprocedure('public.split_table_tabs(jsonb,uuid)') is not null and to_regclass('public.split_log') is not null"), "t");
  const {sale,item} = makeSale(d);
  const splits = json([{sale_id:sale,items:[{id:item,qty:2,have:5}]}]);
  const request = `select split_table_tabs(${splits},'${randomUUID()}')`;
  const result = d.run(request);
  assert.equal(d.run(request), result);
  assert.equal(quantities(d), "2+3");
});
test("1 — retry of the legacy split must not create a second split", () => {
  const d = pg.db(2), {sale,item} = makeSale(d);
  const sql = `select split_table_tab('${sale}',${json([{id:item,qty:2}])})`;
  const first = tryLegacy(d,sql);
  tryLegacy(d,sql);
  assert.equal(quantities(d),first ? "2+3" : "5");
});
function changedPrice(d) {
  const {sale,item} = makeSale(d,true);
  d.run(`select edit_sale_item('${item}',null,3,'اختبار',3,'${randomUUID()}',1)`);
  const state = () => d.admin(`select trim_scale(qty),trim_scale(unit_price),trim_scale(cash_amount) from sale_items i join sales_entries e on e.id=i.sale_id where i.id='${item}' and e.id='${sale}'`);
  assert.equal(state(),"3|3|9");
  return {item,state};
}
test("Control B — a stale edit with an explicit row version is rejected", () => {
  const d = pg.db(2), {item,state} = changedPrice(d);
  assert.throws(() => d.run(`select edit_sale_item('${item}',2,2,'اختبار',3,'${randomUUID()}',1)`), /جهاز ثاني|تغيّر|stale/i);
  assert.equal(state(),"3|3|9");
});
test("2 — old client sending stale price without version cannot revert the new price", () => {
  const d = pg.db(2), {item,state} = changedPrice(d);
  const accepted = tryLegacy(d,`select edit_sale_item('${item}',2,2,'اختبار',3,'${randomUUID()}')`);
  assert.equal(state(),accepted ? "2|3|6" : "3|3|9","quantity | unit price | cash");
});

const a = id(111), b = id(112);
async function payment(tabs, expected = null) {
  const html = readFileSync("accounting/tables.html","utf8");
  const start = html.indexOf("let payKey = null;");
  const end = html.indexOf("function openSheet(k)",start);
  assert.ok(start >= 0 && end > start,"Check renderPay source boundaries after UI refactoring");
  const nodes = {}, calls = [], noop = () => {};
  const box = {querySelector(k) {
    return nodes[k] ??= {value:0,classList:{toggle(){}},addEventListener(e,f){this[e]=f;}};
  }};
  const context = {
    expected, payIds:[a,b], olvWithApproval:(_,cb)=>cb(), olvToday:noop, olvToast:noop,
    window:{olvPendingTabPayments:()=>[]}, newRef:randomUUID, load:noop, renderSheet:noop, sheet:{close:noop},
    saleTotal:x=>x.total, olvFormatMoney:String, olvIcon:noop, olvEsc:String,
    box, t:{tabs,label:"3",key:"3"},
    db:{rpc:async(method,data)=>{assert.match(data.p_payment_ref,/^[0-9a-f-]{36}$/); calls.push([method,data.p_cash,data.p_sale_ids]); return {data:a};}}
  };
  vm.runInNewContext(html.slice(start,end)+";if (typeof splitExpectedTotal !== 'undefined') splitExpectedTotal = expected;renderPay(t,box)",context,{timeout:1000});
  nodes["#pay-allcash"]?.click?.();
  const go = nodes["#pay-go"];
  if (go && !go.disabled) await go.click();
  return JSON.parse(JSON.stringify(calls));
}
test("Control C — both tabs present, simulated settlement covers 10",async()=>{
  assert.deepEqual(await payment([{id:a,total:4},{id:b,total:6}]),[["settle_table_tab_checked",10,[a,b]]]);
});
test("3 — missing selected tab after reload must block partial settlement", async()=>{
  assert.deepEqual(await payment([{id:a,total:4}]),[]);
});
test("4 — void after merging two lines must leave a movement ending at the actual balance",()=>{
  const d = pg.db(2);
  const inv = buy(d,[{supply_id:paper,qty:10,unit_price:0.02},{supply_id:bag,qty:4,unit_price:0.01}]);
  merge(d,2);
  assert.equal(stock(d),324);
  cancel(d,inv);
  assert.equal(stock(d),300);
  const rows = d.admin(`select trim_scale(delta),trim_scale(stock_after) from stock_movements where item_id='${bag}' and delta<0 order by delta`);
  // Either line order or one aggregated movement is valid.
  assert.ok(["-20|300\n-4|320","-20|304\n-4|300","-24|300"].includes(rows),"delta | stock_after: "+JSON.stringify(rows));
});
test("5 — fractional conversion followed by void must not leave extra stock",()=>{
  const d = pg.db(2);
  const inv = buy(d,[{supply_id:paper,qty:0.001,unit_price:10}]);
  try { merge(d,0.5); }
  catch (err) {
    if (!/تقريب|دق[ةي]|منازل|كسر|precision|rounding/i.test(err.message)) throw err;
    assert.equal(stock(d),100);
    assert.equal(Number(d.admin(`select current_stock from supplies where id='${paper}'`)),100.001);
    return;
  }
  cancel(d,inv);
  assert.equal(stock(d),150);
});

test("split checks the selected version even when only the price changed",()=>{
  const d = pg.db(2), {sale,item} = makeSale(d);
  const request = (version) => d.run(`select split_table_tabs(${json([{sale_id:sale,items:[{id:item,qty:2,have:5,version}]}])},'${randomUUID()}')`);
  d.run(`select edit_sale_item('${item}',null,3,'اختبار',5,'${randomUUID()}',1)`);
  assert.throws(()=>request(1),/جهاز ثاني/);
  assert.equal(quantities(d),"5");
  assert.equal(d.admin("select count(*) from split_log"),"0");
  request(2);
  assert.equal(quantities(d),"2+3");
});
test("split rejects quantities below storage precision with no side effects",()=>{
  const d = pg.db(2), {sale,item} = makeSale(d);
  const parts = json([{sale_id:sale,items:[{id:item,qty:0.0005,have:5,version:1}]}]);
  assert.throws(()=>d.run(`select split_table_tabs(${parts},'${randomUUID()}')`),/كمي/);
  assert.equal(quantities(d),"5");
  assert.equal(d.admin("select count(*) from split_log"),"0");
});
test("two copies of one tab cannot substitute for two distinct selected tabs",async()=>{
  assert.deepEqual(await payment([{id:a,total:4},{id:a,total:4}]),[]);
});
test("amount change after selecting two tabs cancels checkout",async()=>{
  assert.deepEqual(await payment([{id:a,total:4},{id:b,total:7}],10),[]);
});

const priceOf = (d, key, table = "supplies") => d.admin(
  `select coalesce(trim_scale(unit_price)::text,'unknown') from ${table} where id='${key}'`);
const supplyLine = (key, cost) => ({supply_id:key, qty:2, unit_price:cost});

test("last void restores a manual price and leaves unpriced packaging unknown", () => {
  const d = pg.db(2);
  const inv = buy(d, [supplyLine(paper, 0.05), supplyLine(bag, 0.08),
    {ingredient_id:id(201),qty:1,unit_price:12}]);
  cancel(d, inv);
  assert.deepEqual([priceOf(d,paper), priceOf(d,bag), priceOf(d,id(201),"ingredients")],
    ["unknown","0.01","7"]);
});

test("repeated lines and out-of-order voids preserve the original cost", () => {
  const d = pg.db(2);
  const first = buy(d,[supplyLine(bag,0.02),supplyLine(bag,0.03)]);
  const second = buy(d,[supplyLine(bag,0.04)]);
  cancel(d,first);
  assert.equal(priceOf(d,bag),"0.04");
  cancel(d,second);
  assert.equal(priceOf(d,bag),"0.01");
  assert.equal(stock(d),100);
});

test("manual repricing after a purchase survives cancellation", () => {
  const d = pg.db(2);
  const inv = buy(d,[supplyLine(bag,0.05)]);
  d.admin(`update supplies set unit_price=0.035 where id='${bag}'`);
  cancel(d,inv);
  assert.equal(priceOf(d,bag),"0.035");
});

test("edited converted purchase restores destination price after cancellation", () => {
  const d = pg.db(2);
  const inv = buy(d,[supplyLine(paper,0.02)]);
  merge(d,2);
  const lines = json([{supply_id:bag,qty:4,unit_price:0.015,converted:true}]);
  d.run(`select edit_purchase_invoice('${inv}','${vendor}',null,current_date,0,null,null,${lines})`);
  const active = d.admin("select id from purchase_invoices where status='active'");
  assert.equal(priceOf(d,bag),"0.015");
  cancel(d,active);
  assert.equal(priceOf(d,bag),"0.01");
  assert.equal(stock(d),300);
});

test("unverified legacy invoice price is not retained or backfilled on migration", () => {
  const d = pg.db(1);
  const inv = buy(d,[supplyLine(paper,0.08)]);
  d.admin(readFileSync(new URL("../accounting/schema-stock-integrity-phase2.sql",import.meta.url),"utf8"));
  assert.equal(priceOf(d,paper),"0.08");
  cancel(d,inv);
  assert.equal(priceOf(d,paper),"unknown");
});

test("zero-stock merge is not a manual price override", () => {
  const d = pg.db(2);
  d.admin(`update supplies set unit_price=null where id='${bag}'`);
  const inv = buy(d,[supplyLine(paper,0.08)]);
  d.admin(`update supplies set current_stock=0 where id='${paper}'`);
  merge(d,2);
  assert.equal(priceOf(d,bag),"0.04");
  cancel(d,inv);
  assert.equal(priceOf(d,bag),"unknown");
});

test("last remaining active purchase wins before reverting to the card", () => {
  const d = pg.db(2);
  const a = buy(d,[supplyLine(bag,0.025)]);
  const b = buy(d,[supplyLine(bag,0.07)]);
  cancel(d,b);
  assert.equal(priceOf(d,bag),"0.025");
  cancel(d,a);
  assert.equal(priceOf(d,bag),"0.01");
});

test("isolated cashiers: lost response, restart and stale offline edit leave one price change", async () => {
  const d = pg.db(2), {item} = makeSale(d);
  const source = readFileSync(new URL("../accounting/assets/offline-queue.js",import.meta.url),"utf8");
  const deviceA = new Map(), deviceB = new Map();
  function boot(store, loseReply = false) {
    const window = {addEventListener(){}, dispatchEvent(){}};
    const localStorage = {getItem:k=>store.get(k),setItem:(k,v)=>store.set(k,v)};
    const fetch = async (_,opts) => {
      const {price,qty,ref} = JSON.parse(opts.body);
      try {
        d.run(`select edit_sale_item('${item}',${qty},${price},'اختبار',5,'${ref}',1)`);
      } catch (e) { return new Response(JSON.stringify({message:e.message}),{status:400}); }
      if (loseReply) throw new Error("Failed to fetch");
      return new Response("{}");
    };
    vm.runInNewContext(source,{window,navigator:{},localStorage,fetch,Headers,Response,CustomEvent,
      atob,console,setTimeout,clearTimeout,AbortController});
    return window;
  }
  const edit = (client,price,qty) => client.olvOfflineFetch("/rest/v1/rpc/edit_sale_item",
    {method:"POST",body:JSON.stringify({price,qty,ref:randomUUID()})});
  const b = boot(deviceB);
  b.olvMarkOffline();
  await edit(b,null,2);
  await edit(boot(deviceA,true),3,null);
  const a2 = boot(deviceA), b2 = boot(deviceB);
  assert.equal(a2.olvGetOfflineQueueCount(),1);
  assert.equal(b2.olvGetOfflineQueueCount(),1);
  await Promise.all([a2.olvFlushOfflineQueue(),b2.olvFlushOfflineQueue()]);
  assert.equal(a2.olvGetOfflineQueueCount(),0);
  assert.equal(b2.olvGetOfflineQueueCount(),0);
  assert.equal(a2.olvGetOfflineFailed().length,0);
  assert.match(boot(deviceB).olvGetOfflineFailed()[0].reason,/جهاز ثاني/);
  assert.equal(d.admin(`select trim_scale(qty),trim_scale(unit_price) from sale_items where id='${item}'`),"5|3");
  assert.equal(d.admin("select count(*) from sale_edit_log"),"1");
});
