// المرحلة الثانية: كل مشكلة بتنثبت على قاعدة المرحلة الأولى (db(1)) وبتنحل على db()
import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import { randomUUID } from "node:crypto";
import { BIN, MIGRATION2, OWNER, ROLLBACK2, STAFF, startPg } from "./db/pg.mjs";
import { fakeDb, loadBrowserScripts } from "./helpers.mjs";

const id = (n) => `00000000-0000-4000-8000-000000000${n}`;
const PAPER = id(101), CUP = id(102), MEAT = id(201), CHEESE = id(203), SAND = id(301), LATTE = id(302), PLAIN = id(303), CHEESE_ADD = id(401);
// بالـCI لازم يشتغل: التخطي بصمت بيخفي رجوع المشكلة
if (!BIN && process.env.CI) throw new Error("PostgreSQL مش موجود على جهاز الـCI");
const T = (name, fn) => test(name, { skip: !BIN && "PostgreSQL مش مثبّت" }, fn);

let pg;
before(() => { if (BIN) pg = startPg(); });
after(() => pg && pg.stop());

const j = (o) => `'${JSON.stringify(o).replace(/'/g, "''")}'::jsonb`;
const items = (...a) => j(a.map(([p, q, ad]) => ({ product_id: p, qty: q, addon_ids: ad || [] })));
const tab = (d, table, its, total, uid = OWNER, ref = randomUUID()) => d.run(`select place_table_order(current_date, ${total}, null, ${items(...its)}, '${ref}', '${table}')`, uid);
const paid = (d, its, cash, card = 0, uid = OWNER) => d.run(`select record_sale(current_date, ${cash}, ${card}, 0, null, ${items(...its)}, '${randomUUID()}'::uuid)`, uid);
const lines = (d, sale) => d.admin(`select id||'|'||qty::float8 from sale_items where sale_id='${sale}' and status='completed' order by qty desc, id`).split("\n").filter(Boolean).map((r) => { const [i, q] = r.split("|"); return { id: i, qty: Number(q) }; });
const sup = (d, i = PAPER) => Number(d.admin(`select current_stock from supplies where id='${i}'`));
const ing = (d, i = MEAT) => Number(d.admin(`select current_stock from ingredients where id='${i}'`));
// الرصيد = البداية + مجموع الحركات، والسجل = الكمية الحالية × المخصوم للوحدة
function books(d) {
  const bad = d.admin(`
    with m as (select item_kind k, item_id i, sum(delta) q from stock_movements group by 1,2),
    s as (select 'supply' k, id i, current_stock c from supplies union all select 'ingredient', id, current_stock from ingredients),
    b(i, start) as (values ('${PAPER}'::uuid,100),('${CUP}',100),('${id(103)}',100),('${MEAT}',100),('${id(202)}',1000),('${CHEESE}',500),('${id(204)}',50))
    select 'stock '||s.i||' '||s.c||' <> '||(b.start+coalesce(m.q,0)) from s join b using(i) left join m using(k,i) where s.c <> b.start+coalesce(m.q,0)
    union all
    select 'ledger '||l.item_name||' '||l.net_qty from sale_item_stock l join sale_items x on x.id=l.sale_item_id join sales_entries e on e.id=x.sale_id
     where l.net_qty <> case when x.status='completed' and e.status='completed' then l.qty_per_unit*x.qty else 0 end`);
  assert.equal(bad, "");
}

const split = (d, sale, item, q) => d.run(`select split_table_tab('${sale}', ${j([{ id: item, qty: q }])}${d.level >= 2 ? ", gen_random_uuid()" : ""})`);
const voidItem = (d, i) => d.run(`select void_sale_item('${i}', 'اختبار')`);
const voidSale = (d, i) => d.run(`select void_sale('${i}', 'اختبار')`);
const BAG = id(103), SPARE = id(109);
const splitN = (d, splits, ref = randomUUID(), uid = STAFF) => d.run(`select array_to_string(split_table_tabs(${j(splits)}, ${ref ? `'${ref}'` : "null"}), ',')`, uid);
const one = (sale, item, qty, have) => ({ sale_id: sale, items: [{ id: item, qty, ...(have ? { have } : {}) }] });
const qtys = (d) => d.admin("select string_agg(trim_scale(qty)::text, '+' order by qty) from sale_items where status='completed'");
const version = (d, i) => Number(d.admin(`select version from sale_items where id='${i}'`));
const n = (v) => (v == null ? "null" : v);
const edit = (d, item, q, price, { ver = d.level >= 2 ? version(d, item) : null, exp = null, ref = null } = {}) =>
  d.run(`select edit_sale_item('${item}', ${n(q)}, ${n(price)}, 'اختبار', ${n(exp)}, ${ref ? `'${ref}'` : "null"}, ${n(ver)})`);
const line = (d, i) => d.admin(`select trim_scale(qty)||'x'||trim_scale(unit_price) from sale_items where id='${i}'`);
const buy = (d, lines) => d.run(`select record_purchase_invoice('${id("0f1")}', null, current_date, 0, null, null, ${j(lines)})`);
const voidInv = (d, i) => d.run(`select void_purchase_invoice('${i}', 'اختبار')`);
const merge = (d, a, b, rate) => d.run(`select merge_supplies('${a}', '${b}', ${rate})`);
const oneSandwich = (d) => tab(d, "2", [[SAND, 1]], 2);
const hold = (sql) => `begin; ${sql}; select pg_sleep(0.7); commit;`;
const both = async (d, a, b) => { const x = d.async(hold(a)); await new Promise((r) => setTimeout(r, 250)); const y = d.async(b, STAFF); return Promise.all([x, y]); };

/* ---------- المشاكل الخمس: قبل وبعد ---------- */

T("م1 قبل: إعادة نفس التقسيم بعد ضياع الرد بتقسّم مرتين (1+2+2)", () => {
  const d = pg.db(1), s = tab(d, "1", [[SAND, 5]], 10), [l] = lines(d, s);
  split(d, s, l.id, 2); split(d, s, l.id, 2);
  assert.equal(qtys(d), "1+2+2");
});

T("م1 بعد: (1) و(2) و(3) نفس المرجع 10 مرات = حساب واحد، ومرجع ببيانات ثانية مرفوض", () => {
  const d = pg.db(), s = tab(d, "1", [[SAND, 5]], 10), [l] = lines(d, s), ref = randomUUID();
  const ids = Array.from({ length: 11 }, () => splitN(d, [one(s, l.id, 2, 5)], ref));
  assert.equal(new Set(ids).size, 1); assert.equal(qtys(d), "2+3"); assert.equal(sup(d), 95);
  assert.throws(() => splitN(d, [one(s, l.id, 1, 3)], ref), /ببيانات مختلفة/);
  // الواجهة القديمة (بدون مرجع) لسا شغالة
  split(d, s, l.id, 1); assert.equal(qtys(d), "1+2+2"); books(d);
});

T("م2 قبل: جهاز قديم بيغيّر الكمية فبيرجّع السعر القديم بصمت", () => {
  const d = pg.db(1), s = tab(d, "1", [[SAND, 3]], 6), [l] = lines(d, s);
  d.run(`select edit_sale_item('${l.id}', 3, 3, 'اختبار', 3)`);
  d.run(`select edit_sale_item('${l.id}', 2, 2, 'اختبار', 3)`); // الشاشة القديمة كانت تبعت السعر القديم
  assert.equal(line(d, l.id), "2x2");
});

T("م2 بعد: (4) السعر والكمية من جهازين: القديم بيترفض، وتعديل الكمية ما بيلمس السعر", () => {
  const d = pg.db(), s = tab(d, "1", [[SAND, 3]], 6), [l] = lines(d, s), v = version(d, l.id);
  edit(d, l.id, null, 3, { ver: v, exp: 3 });
  assert.throws(() => edit(d, l.id, 2, 2, { ver: v, exp: 3 }), /من جهاز ثاني/);
  assert.throws(() => edit(d, l.id, 2, null, { ver: v, exp: 3 }), /من جهاز ثاني/);
  assert.throws(() => d.run(`select tab_reduce_item('${l.id}', 2, 'اختبار', 3, null, ${v})`, STAFF), /من جهاز ثاني/);
  assert.equal(line(d, l.id), "3x3");
  edit(d, l.id, 2, null, { ver: version(d, l.id), exp: 3 });
  assert.equal(line(d, l.id), "2x3"); assert.equal(sup(d), 98);
  assert.equal(d.admin("select string_agg(trim_scale(old_unit_price)||'>'||trim_scale(new_unit_price)||' '||trim_scale(old_qty)||'>'||trim_scale(new_qty), ', ' order by id) from sale_edit_log"), "2>3 3>3, 3>3 3>2");
  books(d);
});

T("م2: إلغاء وتقسيم من جهاز قديم، وإعادة نفس التعديل ما بتتكرر", () => {
  const d = pg.db(), s = tab(d, "1", [[SAND, 5]], 10), [l] = lines(d, s), v = version(d, l.id), ref = randomUUID();
  edit(d, l.id, 4, null, { ver: v, ref });
  edit(d, l.id, 4, null, { ver: v, ref }); edit(d, l.id, 4, null, { ver: v, ref });
  assert.equal(line(d, l.id), "4x2"); assert.equal(sup(d), 96);
  assert.throws(() => edit(d, l.id, 3, null, { ref }), /ببيانات مختلفة/);
  assert.throws(() => splitN(d, [one(s, l.id, 2, 5)]), /من جهاز ثاني/);
  voidItem(d, l.id);
  assert.throws(() => edit(d, l.id, 2, null, { ver: version(d, l.id) }), /ملغى/);
  assert.equal(sup(d), 100); books(d);
});

T("(5) تعديل كمية بنفس لحظة التقسيم: واحد بينجح والثاني بيترفض", async () => {
  {
    const d = pg.db(), s = tab(d, "1", [[SAND, 5]], 10), [l] = lines(d, s);
    const [a, b] = await both(d, `select split_table_tabs(${j([one(s, l.id, 2, 5)])}, '${randomUUID()}')`, `select tab_reduce_item('${l.id}', 4, 'اختبار', 5, null, 1)`);
    assert.ok(a.ok, a.err); assert.match(b.err, /من جهاز ثاني/); assert.equal(qtys(d), "2+3"); books(d);
  }
  {
    const d = pg.db(), s = tab(d, "1", [[SAND, 5]], 10), [l] = lines(d, s);
    const [a, b] = await both(d, `select tab_reduce_item('${l.id}', 4, 'اختبار', 5, null, 1)`, `select split_table_tabs(${j([one(s, l.id, 2, 5)])}, '${randomUUID()}')`);
    assert.ok(a.ok, a.err); assert.match(b.err, /من جهاز ثاني/); assert.equal(qtys(d), "4"); books(d);
  }
  {
    // نفس المرجع من جهازين بنفس اللحظة: تقسيم واحد
    const d = pg.db(), s = tab(d, "1", [[SAND, 5]], 10), [l] = lines(d, s);
    const q = `select split_table_tabs(${j([one(s, l.id, 2, 5)])}, '${randomUUID()}')`;
    const [a, b] = await both(d, q, q);
    assert.ok(a.ok && b.ok, b.err); assert.equal(qtys(d), "2+3"); books(d);
  }
});

function mergeScenario(d) {
  const s = tab(d, "1", [[SAND, 5]], 10);
  merge(d, PAPER, BAG, 2); const afterMerge = sup(d, BAG);
  voidSale(d, s); const afterVoid = sup(d, BAG);
  oneSandwich(d);
  return [afterMerge, afterVoid, sup(d, BAG)];
}
T("م3 قبل: بعد دمج «طقم = قطعتين» البيع الجديد بيخصم قطعة وحدة (299)", () => {
  assert.deepEqual(mergeScenario(pg.db(1)), [290, 300, 299]);
});
T("م3 بعد: (6) البيع الجديد بيخصم قطعتين (298)، والتعديل والإلغاء والتقسيم صح", () => {
  const d = pg.db();
  assert.deepEqual(mergeScenario(d), [290, 300, 298]);
  const s = d.admin("select id from sales_entries where status='completed'"), [l] = lines(d, s);
  edit(d, l.id, 4, null); assert.equal(sup(d, BAG), 292);
  const [other] = splitN(d, [one(s, l.id, 1, 4)]).split(",");
  voidSale(d, other); assert.equal(sup(d, BAG), 294);
  voidSale(d, s); assert.equal(sup(d, BAG), 300);
  assert.equal(d.admin(`select supply_qty::float8 from products where id='${SAND}'`), "2");
  assert.equal(d.admin(`select supply_qty::float8 from products where id='${LATTE}'`), "1");
  // تغيير المستلزم من البطاقة بيرجّع الكمية لـ1
  d.admin(`update products set cup_supply_id='${CUP}' where id='${SAND}'`);
  assert.equal(d.admin(`select supply_qty::float8 from products where id='${SAND}'`), "1");
  books(d);
});

function voidAfterMerge(d) {
  const inv = buy(d, [{ supply_id: PAPER, qty: 10, unit_price: 0.02 }]);
  merge(d, PAPER, BAG, 2); const afterMerge = sup(d, BAG);
  voidInv(d, inv);
  return [afterMerge, sup(d, BAG)];
}
T("م4 قبل: إلغاء فاتورة بعد الدمج بيخصم 10 بدل 20 (310)", () => {
  assert.deepEqual(voidAfterMerge(pg.db(1)), [320, 310]);
});
T("م4 بعد: (7) الإلغاء بعد الدمج بيرجع 300، والمبالغ ما بتتغيّر", () => {
  const d = pg.db();
  assert.deepEqual(voidAfterMerge(d), [320, 300]);
  assert.equal(d.admin("select total_amount::float8 from purchase_invoices"), "0.2");
  assert.equal(d.admin("select quantity::float8||' '||stock_factor::float8||' '||total_amount::float8 from purchases"), "10 2 0.2");
  books(d);
});

T("(8) تعديل فاتورة بعد تحويل الوحدة: الكمية القديمة مرفوضة، والمحوّلة بتنقبل", () => {
  const d = pg.db();
  const inv = buy(d, [{ supply_id: PAPER, qty: 10, unit_price: 0.02 }, { supply_id: CUP, qty: 4, unit_price: 0.05 }]);
  merge(d, PAPER, BAG, 2);
  assert.equal(d.admin(`select trim_scale(quantity)||' '||trim_scale(unit_price)||' '||unit from purchases_active where supply_id='${BAG}'`), "20 0.01 قطعة");
  const send = (line) => d.run(`select edit_purchase_invoice('${inv}', '${id("0f1")}', null, current_date, 0, null, null, ${j([line, { supply_id: CUP, qty: 4, unit_price: 0.05 }])})`);
  assert.throws(() => send({ supply_id: BAG, qty: 10, unit_price: 0.02 }), /حدّث/);
  assert.equal(sup(d, BAG), 320);
  send({ supply_id: BAG, qty: 20, unit_price: 0.01, converted: true });
  assert.equal(sup(d, BAG), 320); assert.equal(sup(d, CUP), 104);
  assert.equal(d.admin("select total_amount::float8 from purchase_invoices where status='active'"), "0.4");
  books(d);
});

T("(9) دمج أكثر من مرة: المعاملات بتتراكم على الاستهلاك والمشتريات والمبيعات القديمة", () => {
  const d = pg.db();
  d.admin(`insert into supplies (id, name, unit, current_stock, unit_price) values ('${SPARE}', 'ورقة', 'ورقة', 0, null)`);
  const inv = buy(d, [{ supply_id: PAPER, qty: 10, unit_price: 0.06 }]);
  const s = tab(d, "1", [[SAND, 5]], 10);
  merge(d, PAPER, BAG, 2); merge(d, BAG, SPARE, 3);
  assert.equal(sup(d, SPARE), (105 * 2 + 100) * 3);
  assert.equal(d.admin("select stock_factor::float8 from purchases"), "6");
  oneSandwich(d); assert.equal(sup(d, SPARE), 930 - 6);
  voidSale(d, s); assert.equal(sup(d, SPARE), 930 - 6 + 30);
  voidInv(d, inv); assert.equal(sup(d, SPARE), 930 - 6 + 30 - 60);
  // مجموع الحركات بيطابق الرصيد بعد سلسلة الدمج (البداية = رصيد الهدف 0)
  assert.equal(Number(d.admin(`select (select current_stock from supplies where id='${SPARE}') - (select sum(delta) from stock_movements where item_id='${SPARE}')`)), 0);
});

T("(10) تغيير الوصفة والتغليف بعد البيع ثم الإلغاء: بيرجع اللي انخصم فعلًا", () => {
  const d = pg.db(), s = tab(d, "1", [[SAND, 5]], 10);
  d.admin(`update product_ingredients set quantity = 0.5 where ingredient_id='${MEAT}'; update products set supply_qty = 3 where id='${SAND}'`);
  voidSale(d, s); assert.equal(sup(d), 100); assert.equal(ing(d), 100); books(d);
});

/* ---------- (11)(12)(13) التكلفة ---------- */
const costs = (products, supplies, lines = [{ product_id: "s", ingredient_id: "m", quantity: 1 }]) => {
  const ctx = loadBrowserScripts("finance-calc.js");
  return ctx.olvProductCosts({ products, lines, ingredients: [{ id: "m", name: "مادة", unit_price: 1 }], supplies });
};
const SUPS = [{ id: "p", name: "ورق شاورما", unit_price: 0.02 }, { id: "bag", name: "كيس", unit_price: 0.03 }, { id: "lid", name: "غطا", unit_price: 0.01 }, { id: "box", name: "علبة", unit_price: 0.1 }, { id: "x", name: "بلا سعر", unit_price: null }];
const r = (v) => Math.round(v * 10000) / 10000;

T("(11) تكلفة الورق والكيس والغطا والعلبة بتنضاف بدون اعتماد على الاسم", () => {
  for (const [sid, want] of [["p", 1.02], ["bag", 1.03], ["lid", 1.01], ["box", 1.1]]) {
    assert.equal(r(costs([{ id: "s", cup_supply_id: sid }], SUPS).get("s").cost), want, sid);
  }
  assert.equal(r(costs([{ id: "s", cup_supply_id: "p", supply_qty: 2 }], SUPS).get("s").cost), 1.04);
});

T("(12) اليدوية الشاملة للتغليف ما بتنجمع مرتين، وغير الشاملة بتنضاف لها", () => {
  const c = costs([{ id: "a", cost_manual: 0.75, cup_supply_id: "p" }, { id: "b", cost_manual: 0.75, cup_supply_id: "p", cost_manual_has_pack: false }], SUPS);
  assert.equal(r(c.get("a").cost), 0.75); assert.equal(r(c.get("b").cost), 0.77); assert.equal(c.get("b").src, "manual");
});

T("(13) مستلزم بلا سعر = تكلفة ناقصة مش صفر، ومعامل دمج غير دقيق مرفوض", () => {
  const c = costs([{ id: "s", cup_supply_id: "x" }], SUPS).get("s");
  assert.equal(c.complete, false); assert.deepEqual([...c.missing], ["بلا سعر"]);
  const d = pg.db();
  assert.throws(() => merge(d, PAPER, BAG, 0.3333333), /غير دقيق/);
  assert.equal(sup(d), 100);
  // فاتورة وحدة شرائها مختلفة عن المادة وقت الدمج: المعامل مجهول = مراجعة يدوية
  const inv = buy(d, [{ supply_id: PAPER, qty: 10, unit_price: 0.02 }]);
  d.admin("update purchases set unit='عبوة'");
  merge(d, PAPER, BAG, 2);
  assert.throws(() => voidInv(d, inv), /يدوي/);
  assert.equal(sup(d, BAG), 320);
});

T("(11) هوامش الأصناف (olvLoadItemMargins) بتحسب التغليف", async () => {
  const win = { supabaseClient: fakeDb({
    products: { data: [{ id: "s", name: "س", price: 2, cup_supply_id: "p" }] }, product_ingredients: { data: [{ product_id: "s", ingredient_id: "m", quantity: 1 }] },
    ingredients: { data: [{ id: "m", name: "مادة", unit_price: 1 }] }, purchases_active: { data: [] }, supplies: { data: SUPS },
  }) };
  const ctx = vm.createContext({ window: win, console });
  for (const f of ["finance-calc.js", "item-margins.js"]) vm.runInContext(fs.readFileSync(new URL("../accounting/assets/" + f, import.meta.url), "utf8"), ctx);
  const m = await win.olvLoadItemMargins();
  assert.equal(r(m.items[0].cost), 1.02);
});

/* ---------- (14) فشل بالنص، (15) انقطاع، (16) باقي الأصناف ---------- */
T("(14) فشل بنص العملية: تقسيم حسابين، دمج، إلغاء فاتورة — كله أو ولا شي", () => {
  const d = pg.db();
  const s1 = tab(d, "1", [[SAND, 5]], 10), [l1] = lines(d, s1), s2 = tab(d, "1", [[LATTE, 3]], 4.5), [l2] = lines(d, s2);
  const snap = () => d.admin("select (select string_agg(current_stock::text, ',' order by id) from supplies)||'|'||(select string_agg(trim_scale(qty)||sale_id::text, ',' order by id) from sale_items)||'|'||(select count(*) from split_log)||'|'||(select count(*) from stock_movements)||'|'||(select coalesce(string_agg(stock_factor::text||status, ','), '') from purchases p join purchase_invoices i on i.id=p.invoice_id)");
  const s0 = snap(), ref = randomUUID();
  assert.throws(() => splitN(d, [one(s1, l1.id, 2, 5), one(s2, l2.id, 1, 9)], ref), /من جهاز ثاني/);
  assert.equal(snap(), s0);
  splitN(d, [one(s1, l1.id, 2, 5), one(s2, l2.id, 1, 3)], ref); // نفس المرجع بعد فشل كامل = عادي
  const inv = buy(d, [{ supply_id: PAPER, qty: 10, unit_price: 0.02 }]), s3 = snap();
  d.admin("create function boom() returns trigger language plpgsql as $$ begin raise exception 'عطل مقصود'; end $$; create trigger boom before delete on supplies for each row execute function boom()");
  assert.throws(() => merge(d, PAPER, BAG, 2), /عطل مقصود/); assert.equal(snap(), s3);
  d.admin("drop trigger boom on supplies; create trigger boom before insert on stock_movements for each row execute function boom()");
  assert.throws(() => voidInv(d, inv), /عطل مقصود/); assert.equal(snap(), s3);
});

T("(15) انقطاع قبل وصول الطلب وبعده وبعد إعادة تشغيل الجهاز", async () => {
  const d = pg.db(), store = new Map();
  let mode = "ok";
  const v = (x) => (x == null ? "null" : typeof x === "object" ? j(x) : `'${String(x).replace(/'/g, "''")}'`);
  const fetch = async (url, o) => {
    if (mode === "down") throw new Error("Failed to fetch");
    let out;
    try { out = d.run(`select ${url.split("/rpc/")[1]}(${Object.entries(JSON.parse(o.body)).map(([k, x]) => `${k} => ${v(x)}`).join(", ")})`); }
    catch (e) { return new Response(JSON.stringify({ message: e.message }), { status: 400 }); }
    if (mode === "lost") throw new Error("Failed to fetch");
    return new Response(JSON.stringify(out), { status: 200 });
  };
  // كل استدعاء = تشغيلة جديدة للبرنامج بنفس التخزين المحلي
  const boot = () => {
    const window = { addEventListener() {}, dispatchEvent() {} };
    vm.runInNewContext(fs.readFileSync(new URL("../accounting/assets/offline-queue.js", import.meta.url), "utf8"),
      { window, navigator: {}, localStorage: { getItem: (k) => store.get(k), setItem: (k, v) => store.set(k, v) }, fetch, Headers, Response, CustomEvent, atob, console: { error() {} }, setTimeout, clearTimeout, AbortController });
    return window;
  };
  const send = (w, fn, b) => w.olvOfflineFetch("/rest/v1/rpc/" + fn, { method: "POST", body: JSON.stringify(b) });
  const s = tab(d, "1", [[SAND, 5]], 10), [l] = lines(d, s);
  const body = { p_splits: [one(s, l.id, 2, 5)], p_client_ref: randomUUID() };
  for (const m of ["down", "lost"]) {
    mode = m; const w = boot();
    await assert.rejects(send(w, "split_table_tabs", body), /fetch/); // ما في «نجاح وهمي» ولا طابور
    assert.equal(w.olvGetOfflineQueueCount(), 0);
  }
  mode = "ok";
  assert.equal((await send(boot(), "split_table_tabs", body)).status, 200);
  assert.equal(qtys(d), "2+3");

  // تعديل محفوظ بالطابور: وصل وضاع الرد، والجهاز انطفى
  const cut = { p_sale_item_id: l.id, p_new_qty: 2, p_reason: "اختبار", p_expected_qty: 3, p_client_ref: randomUUID(), p_expected_version: version(d, l.id) };
  mode = "lost"; await send(boot(), "edit_sale_item", cut); assert.equal(line(d, l.id), "2x2");
  mode = "ok"; let w = boot(); await w.olvFlushOfflineQueue();
  assert.equal(w.olvGetOfflineQueueCount(), 0); assert.equal(w.olvGetOfflineFailed().length, 0); assert.equal(sup(d), 96);
  // تعديل ما وصل، وجهاز ثاني غيّر السعر قبله: بيترفض وبيبين
  mode = "down"; await send(boot(), "edit_sale_item", { ...cut, p_new_qty: 1, p_expected_qty: 2, p_client_ref: randomUUID(), p_expected_version: version(d, l.id) });
  edit(d, l.id, null, 3);
  mode = "ok"; w = boot(); await w.olvFlushOfflineQueue();
  assert.equal(line(d, l.id), "2x3"); assert.match(w.olvGetOfflineFailed()[0].reason, /جهاز ثاني/);
  books(d);
});

T("(16) الكاسات وباقي المستلزمات والأصناف ما بتتأثر بدمج الورق", () => {
  const d = pg.db();
  merge(d, PAPER, BAG, 2);
  const s = paid(d, [[LATTE, 3], [PLAIN, 2]], 6.5);
  assert.deepEqual([sup(d, CUP), ing(d, id(204))], [97, 49.4]);
  voidSale(d, s); assert.deepEqual([sup(d, CUP), sup(d, BAG), ing(d, id(204))], [100, 300, 50]);
});

T("(17) الترحيل والرجوع وإعادة التطبيق", () => {
  const up = fs.readFileSync(MIGRATION2, "utf8"), down = fs.readFileSync(ROLLBACK2, "utf8");
  const sig = (d) => d.admin("select string_agg(p.oid::regprocedure::text||md5(regexp_replace(regexp_replace(p.prosrc, '--[^\\n]*', '', 'g'), '\\s+', '', 'g')), E'\\n' order by p.oid::regprocedure::text) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where nspname='public'");
  const d = pg.db();
  const s = tab(d, "1", [[SAND, 5]], 10), [l] = lines(d, s);
  const before = d.admin("select (select string_agg(current_stock::text, ',' order by id) from supplies)||(select count(*) from stock_movements)");
  d.admin(down); d.admin(down);
  assert.equal(sig(d), sig(pg.db(1)));
  assert.equal(d.admin("select (select string_agg(current_stock::text, ',' order by id) from supplies)||(select count(*) from stock_movements)"), before);
  d.run(`select split_table_tab('${s}', ${j([{ id: l.id, qty: 1 }])})`); d.run(`select tab_reduce_item('${l.id}', 3, 'اختبار', 4)`, STAFF); assert.equal(sup(d), 96);
  d.admin(up); d.admin(up);
  assert.equal(sig(d), sig(pg.db()));
  splitN(d, [one(s, l.id, 1, 3)]); voidSale(d, s); books(d);
  // بعد ما يصير في تحويل فعلي الرجوع بيرفض حتى ما يخرّب الأرقام
  merge(d, PAPER, BAG, 2);
  assert.throws(() => d.admin(down));
});

T("(18) 1000 عملية عشوائية: المخزون بيطابق الحركات وسجل الاستهلاك", () => {
  const d = pg.db();
  let seed = 7; const rnd = (k) => (seed = (seed * 48271) % 2147483647) % k;
  d.admin(`insert into supplies (id, name, unit, current_stock, unit_price) values ('${SPARE}', 'ورقة', 'ورقة', 0, null)`);
  const open = () => d.admin("select coalesce(string_agg(i.sale_id||' '||i.id||' '||trim_scale(i.qty)||' '||i.version, ',' order by i.sale_id, i.id), '') from sale_items i join sales_entries e on e.id=i.sale_id where i.status='completed' and e.status='completed'")
    .split(",").filter(Boolean).map((x) => { const [sale, item, qty, ver] = x.split(" "); return { sale, item, qty: Number(qty), ver: Number(ver) }; });
  const invoices = [], merges = [[300, PAPER, BAG, 2], [700, BAG, SPARE, 3]];
  let paperId = PAPER, done = 0, rejected = 0;
  for (let k = 0; k < 1000; k++) {
    if (merges.length && k === merges[0][0]) { const [, a, b, rate] = merges.shift(); merge(d, a, b, rate); paperId = b; continue; }
    const o = open(), pick = o[rnd(o.length || 1)], op = o.length < 3 ? 0 : rnd(8);
    try {
      if (op === 0) {
        const [p, price] = [[SAND, 2], [LATTE, 1.5], [PLAIN, 1]][rnd(3)], q = 1 + rnd(4), ad = rnd(4) ? [] : [CHEESE_ADD];
        tab(d, String(1 + rnd(3)), [[p, q, ad]], (price + 0.5 * ad.length) * q, STAFF);
      }
      else if (op === 1) d.run(`select tab_reduce_item('${pick.item}', ${pick.qty - 1}, 'اختبار', ${pick.qty}, null, ${pick.ver - (rnd(5) ? 0 : 1)})`, STAFF);
      else if (op === 2) voidItem(d, pick.item);
      else if (op === 3) voidSale(d, pick.sale);
      else if (op === 4) { const ref = randomUUID(), p = [one(pick.sale, pick.item, 1, pick.qty)]; const a = splitN(d, p, ref); assert.equal(splitN(d, p, ref), a); }
      else if (op === 5) edit(d, pick.item, 1 + rnd(6), null, { ver: pick.ver, ref: randomUUID() });
      else if (op === 6) invoices.push(buy(d, [{ supply_id: paperId, qty: 1 + rnd(20), unit_price: 0.02 }, { supply_id: CUP, qty: 5, unit_price: 0.05 }]));
      else if (invoices.length) voidInv(d, invoices.splice(rnd(invoices.length), 1)[0]);
      done++;
    } catch (e) {
      if (!/ERROR/.test(e.message) || e.code === "ERR_ASSERTION") throw e;
      assert.match(e.message, /الكمية|جهاز ثاني|اخترت كل الحساب|ما في أي تغيير/); rejected++;
    }
    if (k % 100 === 99) {
      const bad = d.admin(`with m as (select item_id i, sum(delta) q from stock_movements group by 1),
        s as (select id i, current_stock c from supplies union all select id, current_stock from ingredients),
        b(i, start) as (values ('${PAPER}'::uuid,100),('${CUP}',100),('${BAG}',100),('${SPARE}',0),('${MEAT}',100),('${id(202)}',1000),('${CHEESE}',500),('${id(204)}',50))
        select s.i||' '||s.c||' <> '||(b.start+coalesce(m.q,0)) from s join b using(i) left join m using(i) where s.c <> b.start+coalesce(m.q,0)
        union all select 'ledger '||l.item_name||' '||l.net_qty from sale_item_stock l join sale_items x on x.id=l.sale_item_id join sales_entries e on e.id=x.sale_id
         where l.net_qty <> case when x.status='completed' and e.status='completed' then l.qty_per_unit*x.qty else 0 end`);
      assert.equal(bad, "", "بعد العملية " + k);
    }
  }
  assert.equal(d.admin("select count(*) from stock_errors"), "0");
  console.log(`عمليات منفّذة ${done}، مرفوضة بشكل صحيح ${rejected}`);
  assert.ok(done > 700);
});
