import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const source = fs.readFileSync(new URL("../accounting/assets/offline-queue.js", import.meta.url), "utf8");
const key = "olv_offline_queue_v1";
const reply = (status) => new Response("{}", {status});

function browser() {
  const store = new Map();
  const localStorage = { getItem: k => store.get(k), setItem: (k,v) => store.set(k,v) };
  const pending = () => JSON.parse(store.get(key) || "[]").map(x => x.body);
  function tab(fetch, locks) {
    const window = {OLV_LOCAL_OFFLINE: true, addEventListener() {}, dispatchEvent() {}};
    vm.runInNewContext(source, {window, navigator: {locks}, localStorage, fetch, Headers, Response,
      CustomEvent, atob, console: {error() {}}});
    window.add = (body, headers = {}) => window.olvOfflineFetch("/rest/v1/rpc/place_table_order", {method:"POST", body, headers});
    return window;
  }
  return {tab, pending, localStorage, store};
}

for (const status of [200,400,503]) {
  test("رد " + status + " ما بيمسح طلب وصل أثناء المزامنة", async () => {
    const {tab,pending} = browser();
    const sent = [];
    const first = Promise.withResolvers();
    const w = tab(async (_,o) => {
      sent.push(o.body);
      return o.body === "A" ? first.promise : reply(503);
    });
    await w.add("A");
    const sync = w.olvFlushOfflineQueue();
    assert.deepEqual(sent, ["A"]);
    await w.add("B");
    first.resolve(reply(status));
    await sync;
    assert.deepEqual(pending(), status === 503 ? ["A","B"] : ["B"]);
    assert.deepEqual(Array.from(w.olvGetOfflineFailed(), x => x.body), status === 400 ? ["A"] : []);
  });
}

test("تجديد الجلسة ما برجع نسخة قديمة من الطابور", async () => {
  const {tab,pending} = browser();
  const refresh = Promise.withResolvers(), started = Promise.withResolvers();
  const seen = [];
  const w = tab(async (_,o) => {
    seen.push([o.body,o.headers.Authorization]);
    return reply(seen.length === 1 ? 401 : 503);
  });
  w.supabaseClient = {auth:{refreshSession(){started.resolve();return refresh.promise;}}};
  const auth = "Bearer x." + btoa(JSON.stringify({sub:"user"})) + ".x";
  await w.add("A",{Authorization:auth});
  const sync = w.olvFlushOfflineQueue();
  await started.promise;
  await w.add("B");
  refresh.resolve({data:{session:{access_token:"next",user:{id:"user"}}}});
  await sync;
  assert.deepEqual(seen,[["A",auth],["A","Bearer next"]]);
  assert.deepEqual(pending(),["A","B"]);
});

test("تبويبين بيشاركوا الطابور، واحد بيرفع والثاني بيضيف أثناء انتظار الرد", async () => {
  const {tab,pending} = browser();
  const busy = new Set();
  const locks = {async request(name,opts,fn) {
    if (!fn) fn = opts;
    if (busy.has(name)) { assert.equal(opts.ifAvailable,true); return fn(null); }
    busy.add(name);
    try { return await fn({name}); } finally { busy.delete(name); }
  }};
  const first = Promise.withResolvers(), started = Promise.withResolvers();
  const sent = [];
  const fetch = async (_,o) => {
    sent.push(o.body);
    started.resolve();
    return o.body === "A" ? first.promise : reply(200);
  };
  const a = tab(fetch,locks), b = tab(fetch,locks);
  await a.add("A");
  const sync = a.olvFlushOfflineQueue();
  await started.promise;
  await b.add("B");
  const other = b.olvFlushOfflineQueue();
  first.resolve(reply(200));
  await Promise.all([sync,other]);
  await a.olvFlushOfflineQueue();
  assert.deepEqual(sent,["A","B"]);
  assert.deepEqual(pending(),[]);
});

test("المشتريات والصندوق وقت الانقطاع: بتفشل بوضوح وما بتدخل الطابور", async () => {
  for (const fn of ["record_purchase_invoice", "edit_purchase_invoice", "void_purchase_invoice", "close_cash_shift", "correct_cash_close", "cash_shift_preview"]) {
    const {tab,pending} = browser();
    let calls = 0;
    const w = tab(async () => { calls++; throw new Error("Failed to fetch"); });
    const send = () => w.olvOfflineFetch("/rest/v1/rpc/" + fn, {method:"POST", body:"{}"});
    await assert.rejects(send, /Failed to fetch/);   // انقطاع معروف
    w.olvMarkOnline();
    await assert.rejects(send, /Failed to fetch/);   // انقطاع بنص الطلب
    assert.equal(calls, 1);
    assert.deepEqual(pending(), []);
  }
});

const failedKey = "olv_offline_failed_v1";
const full = () => { throw new Error("storage quota"); };

test("امتلاء التخزين ما بعطي نجاح وهمي ولا بمسح طلب سابق", async () => {
  const {tab,pending,localStorage} = browser();
  const w = tab(async () => reply(200));
  await w.add("A");
  localStorage.setItem = full;
  await assert.rejects(w.add("B"), /التخزين/);
  assert.deepEqual(pending(),["A"]);
});

test("فشل القراءة أو تلف البيانات لا يسمح باستبدال الطابور", async () => {
  for (const raw of ["{", "{}", "null", "", "[null]"]) {
    const {tab,store} = browser();
    store.set(key,raw);
    const w = tab(async () => reply(200));
    await assert.rejects(w.add("B"), /التخزين/);
    assert.equal(store.get(key),raw);
  }
});

test("تعذّر تخزين الرفض لا يضيع الأصل", async () => {
  const {tab,localStorage,pending,store} = browser();
  const w = tab(async () => reply(400));
  await w.add("A");
  localStorage.setItem = (k,v) => k === failedKey ? full() : store.set(k,v);
  await w.olvFlushOfflineQueue();
  assert.deepEqual(pending(),["A"]);
  assert.match(w.olvOfflineStorageError(),/التخزين/);
});

test("فشل إعادة الطلب للطابور يبقيه مرفوضًا حتى بعد إعادة التشغيل", async () => {
  const {tab,localStorage,pending,store} = browser();
  const w = tab(async () => reply(400));
  await w.add("A");
  await w.olvFlushOfflineQueue();
  const id = w.olvGetOfflineFailed()[0].id;
  localStorage.setItem = (k,v) => k === key ? full() : store.set(k,v);
  await assert.rejects(w.olvRetryOfflineFailed(id), /التخزين/);
  assert.deepEqual(pending(),[]);
  assert.equal(tab().olvGetOfflineFailed()[0].id,id);
});

test("انقطاع النقل بين القائمتين لا يعيد إرسال المرفوض تلقائيًا", async () => {
  const {tab,localStorage,store,pending} = browser();
  const w = tab(async () => reply(400));
  await w.add("A");
  localStorage.setItem = (k,v) => k === key ? full() : store.set(k,v);
  await w.olvFlushOfflineQueue();
  localStorage.setItem = (k,v) => store.set(k,v);
  let calls = 0;
  const other = tab(async () => { calls++; return reply(200); });
  await other.olvFlushOfflineQueue();
  assert.equal(calls,0);
  assert.equal(other.olvGetOfflineFailed().length,1);
  await other.olvRetryOfflineFailed(other.olvGetOfflineFailed()[0].id);
  assert.equal(calls,1);
  assert.deepEqual(pending(),[]);
  assert.equal(other.olvGetOfflineFailed().length,0);
});

test("تنبيه التخزين يبقى ظاهرًا عند تعذّر قراءة الطلبات حتى لو رجع الاتصال", async () => {
  const handlers = new Map();
  const window = {
    addEventListener(k,fn) { handlers.set(k,fn); },
    dispatchEvent(event) { handlers.get(event.type)?.(); },
  };
  const banner = {style:{},classList:{remove(){}}};
  const context = vm.createContext({window, navigator:{onLine:true}, CustomEvent,
    document:{getElementById:()=>banner},setInterval(){},setTimeout(){},
    localStorage:{getItem:full,setItem:full}});
  vm.runInContext(source,context);
  vm.runInContext(fs.readFileSync(new URL("../accounting/assets/connection-status.js",import.meta.url),"utf8"),context);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(window.olvGetOfflineQueueCount(),null);
  assert.match(banner.textContent,/التخزين/);
  assert.match(banner.className,/show/);
});

test("فشل حفظ الحذف لا يخفي المرفوض أو يعيد إرساله", async () => {
  const {tab,localStorage,pending} = browser();
  const w = tab(async () => reply(400));
  await w.add("A");
  await w.olvFlushOfflineQueue();
  const id = w.olvGetOfflineFailed()[0].id;
  localStorage.setItem = full;
  await assert.rejects(w.olvDiscardOfflineFailed(id), /التخزين/);
  assert.equal(tab().olvGetOfflineFailed()[0].id,id);
  assert.deepEqual(pending(),[]);
});
