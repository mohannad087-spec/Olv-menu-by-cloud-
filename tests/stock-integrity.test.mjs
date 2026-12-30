// دورة حياة الصنف على PostgreSQL حقيقي (محلي ومؤقت): شراء ← بيع ← تعديل ← تقسيم ← نقل ← إلغاء
import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import { randomUUID } from "node:crypto";
import { BIN, MIGRATION, OWNER, ROLLBACK, STAFF, startPg } from "./db/pg.mjs";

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
// رقم النسخة الحالية (المرحلة الثانية بترفض التعديل بدونه)
const ver = (d, item) => (d.level >= 2 ? `, ${d.admin(`select version from sale_items where id='${item}'`)}` : "");
const reduce = (d, item, q, { exp = "null", ref = null, uid = STAFF } = {}) => d.run(`select tab_reduce_item('${item}', ${q}, 'اختبار', ${exp}, ${ref ? `'${ref}'` : "null"}${ver(d, item)})`, uid);
const split = (d, sale, item, q) => d.run(`select split_table_tab('${sale}', ${j([{ id: item, qty: q }])}${d.level >= 2 ? ", gen_random_uuid()" : ""})`);
const voidItem = (d, i) => d.run(`select void_sale_item('${i}', 'اختبار')`);
const voidSale = (d, i) => d.run(`select void_sale('${i}', 'اختبار')`);
const money = (d, s) => d.admin(`select cash_amount::float8||'/'||card_amount::float8||'/'||discount_amount::float8 from sales_entries where id='${s}'`);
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

T("السيناريو الأساسي: بيع 5=95، تقسيم 2=95، تقليل المجموع لـ3=97، إلغاء الكل=100، وإلغاء مرتين ما بيغيّر", () => {
  const d = pg.db();
  const sale = tab(d, "1", [[SAND, 5]], 10);
  assert.equal(sup(d), 95); assert.equal(ing(d), 99.4);
  const [l] = lines(d, sale);
  const other = split(d, sale, l.id, 2);
  assert.equal(sup(d), 95); assert.equal(ing(d), 99.4);
  assert.deepEqual([lines(d, sale)[0].qty, lines(d, other)[0].qty], [3, 2]);
  reduce(d, l.id, 1);
  assert.equal(sup(d), 97); assert.equal(ing(d), 99.64);
  voidSale(d, sale);
  assert.equal(sup(d), 98);
  const [o] = lines(d, other);
  voidItem(d, o.id);
  assert.equal(sup(d), 100); assert.equal(ing(d), 100);
  assert.throws(() => voidItem(d, o.id), /ملغى أصلًا/);
  assert.throws(() => voidSale(d, sale), /ملغاة أصلًا/);
  assert.equal(sup(d), 100); assert.equal(ing(d), 100);
  books(d);
});

T("التقليل: الوصفة والإضافات والتغليف بيرجعوا بالفرق، ومبالغ الحساب المفتوح بتضل صفر، وبينكتب بالسجل", () => {
  const d = pg.db();
  const sale = tab(d, "1", [[SAND, 4, [CHEESE_ADD]]], 10);
  assert.deepEqual([sup(d), ing(d), ing(d, CHEESE)], [96, 99.52, 492]);
  const [l] = lines(d, sale);
  assert.match(reduce(d, l.id, 3, { exp: 4 }), /"qty": 3/);
  assert.deepEqual([sup(d), ing(d), ing(d, CHEESE)], [97, 99.64, 494]);
  assert.equal(money(d, sale), "0/0/0");
  assert.equal(d.admin("select old_qty::float8||'>'||new_qty::float8||' '||old_total::float8||'>'||new_total::float8||' '||actor_name from sale_edit_log"), "4>3 10>7.5 كاشير وهمي");
  // التسديد بعد التقليل: المطلوب من السطور الحالية
  assert.throws(() => d.run(`select settle_table_tab(array['${sale}'::uuid], 10, 0)`), /لازم يساوي المطلوب \(7\.50\)/);
  d.run(`select settle_table_tab(array['${sale}'::uuid], 5, 2, 0.5)`);
  assert.equal(money(d, sale), "5/2/0.5");
  books(d);
});

T("التقليل ممنوع: حساب مسدّد، ملغى، كمية أكبر/صفر، سبب ناقص، وبدون تسجيل دخول", () => {
  const d = pg.db();
  const sale = tab(d, "1", [[SAND, 3]], 6), [l] = lines(d, sale);
  assert.throws(() => reduce(d, l.id, 3), /أقل من الحالية/);
  assert.throws(() => reduce(d, l.id, 5), /أقل من الحالية/);
  assert.throws(() => reduce(d, l.id, 0), /أكبر من صفر/);
  assert.throws(() => d.run(`select tab_reduce_item('${l.id}', 1, '')`), /سبب/);
  assert.throws(() => reduce(d, l.id, 1, { uid: randomUUID() }), /غير مصرّح/);
  d.run(`select settle_table_tab(array['${sale}'::uuid], 6, 0)`);
  assert.throws(() => reduce(d, l.id, 1), /انسدّد/);
  voidSale(d, sale);
  assert.throws(() => reduce(d, l.id, 1), /ملغى/);
  assert.equal(sup(d), 100);
});

T("ضغط مزدوج: نفس المرجع بينفّذ مرة وحدة، ومرجع مستعمل لصنف ثاني بينرفض", () => {
  const d = pg.db();
  const sale = tab(d, "1", [[SAND, 5], [LATTE, 2]], 13), [l, k] = lines(d, sale), ref = randomUUID();
  reduce(d, l.id, 3, { exp: 5, ref });
  assert.match(reduce(d, l.id, 3, { exp: 5, ref }), /"repeated": true/);
  assert.equal(sup(d), 97);
  assert.throws(() => reduce(d, k.id, 1, { ref }), /مستعمل لصنف ثاني/);
  assert.throws(() => reduce(d, l.id, 2, { exp: 5 }), /جهاز ثاني/);
  assert.equal(sup(d), 97); assert.equal(sup(d, CUP), 98);
  assert.equal(d.admin("select count(*) from sale_edit_log"), "1");
});

T("تعديل بعد البيع: زيادة بتخصم الفرق، تقليل بيرجّعه، والمبالغ والخصم صح", () => {
  const d = pg.db();
  const s = paid(d, [[SAND, 5]], 6, 3); // 10 مطلوب، 9 مدفوع، خصم 1
  assert.equal(money(d, s), "6/3/1");
  const [l] = lines(d, s);
  const edit = (q, uid = OWNER) => d.run(`select edit_sale_item('${l.id}', ${q}, null, 'اختبار', null, null${ver(d, l.id)})`, uid);
  assert.throws(() => edit(7, STAFF), /للمالك والمدير/);
  edit(7); assert.equal(sup(d), 93); assert.equal(money(d, s), "9.6/3/1.4");          // +4 بخصم 10%
  edit(5); assert.equal(sup(d), 95); assert.equal(money(d, s), "6.86/2.14/1");         // -4 موزّعة بالتناسب
  edit(3); assert.equal(sup(d), 97); assert.equal(ing(d), 99.64);
  assert.equal(money(d, s), "4.12/1.28/0.6");                                          // 6 = 5.4 + 0.6
  voidSale(d, s); assert.equal(sup(d), 100); assert.equal(ing(d), 100);
  assert.throws(() => edit(2), /ملغى/);
  books(d);
});

T("تعديل المدير على حساب مفتوح ما بيكتب دفعة وهمية", () => {
  const d = pg.db();
  const s = tab(d, "1", [[SAND, 2]], 4), [l] = lines(d, s);
  d.run(`select edit_sale_item('${l.id}', 4, null, 'اختبار', null, null${ver(d, l.id)})`);
  assert.equal(money(d, s), "0/0/0"); assert.equal(sup(d), 96);
});

T("نقل الطاولة، التقسيم عدة مرات، والدمج وقت التسديد: ما بيغيّروا الرصيد", () => {
  const d = pg.db();
  const a = tab(d, "1", [[SAND, 6], [LATTE, 2]], 15);
  d.run("select move_table_tab('1', '2')"); assert.equal(sup(d), 94);
  let l = lines(d, a)[0];
  const b = split(d, a, l.id, 1), c = split(d, a, l.id, 2); assert.equal(sup(d), 94);
  const e = split(d, c, lines(d, c)[0].id, 1); assert.equal(sup(d), 94);
  d.run("select move_table_tab('2', '3')"); assert.equal(sup(d), 94); assert.equal(sup(d, CUP), 98);
  books(d);
  d.run(`select settle_table_tab(array['${a}','${b}','${c}','${e}']::uuid[], 15, 0)`);
  assert.equal(sup(d), 94); books(d);
  const s = d.admin("select id from sales_entries");
  voidSale(d, s); assert.equal(sup(d), 100); assert.equal(sup(d, CUP), 100); assert.equal(ing(d), 100);
  books(d);
});

T("الوصفة والتغليف تغيّروا بعد البيع: الإلغاء بيرجّع المخصوم الأصلي", () => {
  const d = pg.db();
  const s = tab(d, "1", [[SAND, 5, [CHEESE_ADD]]], 12.5), [l] = lines(d, s);
  d.admin(`update product_ingredients set quantity = 0.5 where product_id='${SAND}' and ingredient_id='${MEAT}';
    delete from product_ingredients where ingredient_id='${id(202)}'; delete from addon_ingredients;
    update products set cup_supply_id='${CUP}' where id='${SAND}'`);
  reduce(d, l.id, 4);
  assert.deepEqual([sup(d), sup(d, CUP), ing(d), ing(d, id(202)), ing(d, CHEESE)], [96, 100, 99.52, 996, 492]);
  voidSale(d, s);
  assert.deepEqual([sup(d), sup(d, CUP), ing(d), ing(d, id(202)), ing(d, CHEESE)], [100, 100, 100, 1000, 500]);
});

T("الحركة مربوطة بسطر البيع، ومحفوظ معها الوحدة والمعامل والتكلفة وقت البيع", () => {
  const d = pg.db();
  d.admin(`update supplies set purchase_unit='عبوة', purchase_unit_factor=500, unit_price=0.02 where id='${PAPER}'`);
  const s = tab(d, "1", [[SAND, 2]], 4), [l] = lines(d, s);
  d.admin(`update supplies set purchase_unit_factor=300, unit_price=0.09 where id='${PAPER}'`);
  assert.equal(d.admin(`select unit||' '||purchase_unit_factor::float8||' '||unit_cost::float8||' '||net_qty::float8 from sale_item_stock where sale_item_id='${l.id}' and item_kind='supply'`), "طقم 500 0.02 2");
  assert.equal(d.admin(`select count(*)||' '||sum(delta)::float8 from stock_movements where sale_item_id='${l.id}' and item_kind='supply'`), "1 -2");
});

T("انقطاع النت بعد وصول العملية وضياع الرد: المزامنة ما بتكرر البيع ولا التقليل", async () => {
  const d = pg.db();
  const store = new Map(), calls = [];
  let mode = "ok";
  const rpc = (url, body) => {
    const fn = url.split("/rpc/")[1], b = JSON.parse(body);
    const v = (x) => (x == null ? "null" : typeof x === "object" ? j(x) : `'${String(x).replace(/'/g, "''")}'`);
    return d.run(`select ${fn}(${Object.entries(b).map(([k, x]) => `${k} => ${v(x)}`).join(", ")})`, STAFF);
  };
  const fetch = async (url, o) => {
    if (mode === "down") throw new Error("Failed to fetch");
    calls.push(url);
    let out;
    try { out = rpc(url, o.body); } catch (e) { return new Response(JSON.stringify({ message: e.message }), { status: 400 }); }
    if (mode === "lost") throw new Error("Failed to fetch"); // وصلت للسيرفر والرد ضاع
    return new Response(JSON.stringify(out), { status: 200 });
  };
  const window = { addEventListener() {}, dispatchEvent() {} };
  vm.runInNewContext(fs.readFileSync(new URL("../accounting/assets/offline-queue.js", import.meta.url), "utf8"),
    { window, navigator: {}, localStorage: { getItem: (k) => store.get(k), setItem: (k, v) => store.set(k, v) }, fetch, Headers, Response, CustomEvent, atob, console: { error() {} }, setTimeout, clearTimeout, AbortController });
  const send = (fn, b) => window.olvOfflineFetch("/rest/v1/rpc/" + fn, { method: "POST", body: JSON.stringify(b) });

  mode = "lost";
  await send("place_table_order", { p_entry_date: d.admin("select current_date"), p_total: 10, p_notes: null, p_items: [{ product_id: SAND, qty: 5, addon_ids: [] }], p_client_ref: randomUUID(), p_table_number: "1" });
  assert.equal(sup(d), 95); assert.equal(window.olvGetOfflineQueueCount(), 1);
  mode = "ok"; window.olvMarkOnline(); await window.olvFlushOfflineQueue();
  assert.equal(sup(d), 95); assert.equal(window.olvGetOfflineQueueCount(), 0);

  const [l] = lines(d, d.admin("select id from sales_entries"));
  const cut = { p_sale_item_id: l.id, p_new_qty: 3, p_reason: "اختبار", p_expected_qty: 5, p_client_ref: randomUUID(), p_expected_version: 1 };
  mode = "lost"; await send("tab_reduce_item", cut); assert.equal(sup(d), 97);
  mode = "ok"; window.olvMarkOnline(); await window.olvFlushOfflineQueue();
  assert.equal(sup(d), 97); assert.equal(window.olvGetOfflineFailed().length, 0); assert.equal(calls.length, 4);

  // تعديل محفوظ بدون نت، وجهاز ثاني غيّر الكمية قبله: بينرفض وبيبين للمستخدم، ما بيكتب فوقه
  mode = "down"; await send("tab_reduce_item", { ...cut, p_new_qty: 1, p_expected_qty: 3, p_client_ref: randomUUID(), p_expected_version: 2 });
  reduce(d, l.id, 2, { exp: 3 });
  mode = "ok"; window.olvMarkOnline(); await window.olvFlushOfflineQueue();
  assert.equal(sup(d), 98); assert.match(window.olvGetOfflineFailed()[0].reason, /جهاز ثاني/);
  books(d);
});

T("جهازين بنفس اللحظة: تقليل، إلغاء، تقليل مع إلغاء، تقسيم مع تقليل، وبيعين", async () => {
  const hold = (sql) => `begin; ${sql}; select pg_sleep(0.7); commit;`;
  const wait = () => new Promise((r) => setTimeout(r, 250));
  const both = async (d, a, b) => { const x = d.async(hold(a)); await wait(); const y = d.async(b, STAFF); return Promise.all([x, y]); };
  const cut = (i, q, e) => `select tab_reduce_item('${i}', ${q}, 'اختبار', ${e}, null, 1)`;
  {
    const d = pg.db(), [l] = lines(d, tab(d, "1", [[SAND, 5]], 10));
    const [a, b] = await both(d, cut(l.id, 3, 5), cut(l.id, 4, 5));
    assert.ok(a.ok); assert.match(b.err, /جهاز ثاني/); assert.equal(sup(d), 97); books(d);
  }
  {
    const d = pg.db(), [l] = lines(d, tab(d, "1", [[SAND, 5]], 10));
    const [a, b] = await both(d, `select void_sale_item('${l.id}', 'اختبار')`, `select void_sale_item('${l.id}', 'اختبار')`);
    assert.ok(a.ok); assert.match(b.err, /ملغى/); assert.equal(sup(d), 100); books(d);
  }
  {
    const d = pg.db(), [l] = lines(d, tab(d, "1", [[SAND, 5]], 10));
    const [a, b] = await both(d, cut(l.id, 3, 5), `select void_sale_item('${l.id}', 'اختبار')`);
    assert.ok(a.ok && b.ok, b.err); assert.equal(sup(d), 100); books(d);
  }
  {
    const d = pg.db(), s = tab(d, "1", [[SAND, 5]], 10), [l] = lines(d, s);
    const [a, b] = await both(d, `select split_table_tab('${s}', ${j([{ id: l.id, qty: 2 }])}, '${randomUUID()}')`, cut(l.id, 3, 5));
    assert.ok(a.ok); assert.match(b.err, /جهاز ثاني/); assert.equal(sup(d), 95); books(d);
  }
  {
    const d = pg.db(), s = tab(d, "1", [[SAND, 5], [LATTE, 1]], 11.5), [l] = lines(d, s);
    const [a, b] = await both(d, `select split_table_tab('${s}', ${j([{ id: l.id, qty: 5 }])}, '${randomUUID()}')`, cut(l.id, 3, 5));
    assert.ok(a.ok); assert.match(b.err, /انتقل لحساب ثاني/); assert.equal(sup(d), 95); books(d);
  }
  {
    const d = pg.db();
    const sell = (t) => `select place_table_order(current_date, 4, null, ${items([SAND, 2])}, '${randomUUID()}', '${t}')`;
    const [a, b] = await both(d, sell(1), sell(2));
    assert.ok(a.ok && b.ok, b.err); assert.equal(sup(d), 96); books(d);
  }
});

T("فشل خطوة بآخر العملية: بيرجع كل شي (تقليل، تعديل، تقسيم، إلغاء)", () => {
  const d = pg.db();
  const s = tab(d, "1", [[SAND, 5]], 10), [l] = lines(d, s);
  const snap = () => d.admin(`select sup.current_stock||'|'||i.current_stock||'|'||(select string_agg(qty||status, ',') from sale_items)||'|'||(select count(*) from sales_entries)||'|'||(select count(*) from stock_movements)||'|'||(select sum(net_qty) from sale_item_stock) from supplies sup, ingredients i where sup.id='${PAPER}' and i.id='${MEAT}'`);
  const s0 = snap();
  d.admin("create function boom() returns trigger language plpgsql as $$ begin raise exception 'عطل مقصود'; end $$; create trigger boom before insert on sale_edit_log for each row execute function boom()");
  assert.throws(() => reduce(d, l.id, 3), /عطل مقصود/); assert.equal(snap(), s0);
  assert.throws(() => d.run(`select edit_sale_item('${l.id}', 8, null, 'اختبار', null, null${ver(d, l.id)})`), /عطل مقصود/); assert.equal(snap(), s0);
  d.admin("create trigger boom2 after insert on sale_items for each row execute function boom()");
  assert.throws(() => split(d, s, l.id, 2), /عطل مقصود/); assert.equal(snap(), s0);
  assert.throws(() => tab(d, "2", [[SAND, 1]], 2), /عطل مقصود/); assert.equal(snap(), s0);
  // فشل حركة المخزون نفسها وقت الإلغاء: ما بينلغى الصنف بدون ما يرجع مخزونه
  d.admin("create trigger boom3 before insert on stock_movements for each row execute function boom()");
  assert.throws(() => voidItem(d, l.id), /عطل مقصود/); assert.equal(snap(), s0);
});

T("خصم التغليف فشل وقت البيع: البيع بيكمّل، الخطأ بيبين، والإلغاء ما بيخترع رصيد", () => {
  const d = pg.db();
  d.admin(`create function boom() returns trigger language plpgsql as $$ begin raise exception 'عطل مقصود'; end $$;
    create trigger boom before update on supplies for each row when (old.id='${PAPER}') execute function boom()`);
  const s = tab(d, "1", [[SAND, 5], [LATTE, 1]], 11.5);
  assert.deepEqual([sup(d), sup(d, CUP), ing(d)], [100, 99, 99.4]);
  assert.equal(d.admin("select context||' '||detail from stock_errors"), "sale_supply عطل مقصود");
  assert.equal(d.run("select count(*) from stock_errors", STAFF), "0"); // للمالك والمدير بس
  d.admin("drop trigger boom on supplies"); voidSale(d, s);
  assert.deepEqual([sup(d), sup(d, CUP), ing(d)], [100, 100, 100]);
});

T("الوحدة تغيّرت بعد البيع: ما بيخمّن تحويل، وبيكتب للمراجعة", () => {
  const d = pg.db();
  const s = tab(d, "1", [[SAND, 5]], 10);
  d.admin(`update supplies set unit='قطعة', current_stock=190 where id='${PAPER}'`);
  voidSale(d, s);
  assert.equal(sup(d), 190); assert.equal(ing(d), 100);
  assert.match(d.admin("select detail from stock_errors"), /وحدتها تغيّرت/);
});

T("شراء عبوات ← أطقم ← تكلفة الطقم ← بيع ← إلغاء الفاتورة", () => {
  const d = pg.db();
  const ctx = vm.createContext({}); vm.runInContext(fs.readFileSync(new URL("../accounting/assets/supply-units.js", import.meta.url), "utf8"), ctx);
  const f = vm.runInContext("olvPackFactor(1000, 2)", ctx).factor; assert.equal(f, 500);
  d.run(`update supplies set purchase_unit='عبوة', purchase_unit_factor=${f}, pieces_per_unit=2 where id='${PAPER}'`);
  assert.equal(sup(d), 100);
  // نفس حساب شاشة المشتريات: الكمية × المعامل، والسعر ÷ المعامل
  const buy = (qty, price, extra = "") => d.run(`select record_purchase_invoice('${id("0f1")}', null, current_date, 0, null, null, ${j([{ supply_id: PAPER, qty: qty * f, unit_price: Math.round((price / f) * 1e8) / 1e8 }])}${extra})`);
  const price = () => d.admin(`select unit_price::float8 from supplies where id='${PAPER}'`);
  const inv = buy(2, 10);
  assert.equal(sup(d), 1100); assert.equal(price(), "0.02");
  assert.equal(d.admin("select total_amount::float8 from purchase_invoices"), "20");
  tab(d, "1", [[SAND, 5]], 10); assert.equal(sup(d), 1095);
  const taxed = buy(1, 10, ", p_discount_pct => 10, p_tax_rate => 16, p_tax_recoverable => false");
  assert.equal(price(), "0.02088"); assert.equal(sup(d), 1595);       // 10 − 10% + 16% = 10.44 ÷ 500
  // عبوة مجانية بفاتورة فيها كاسات مدفوعة: ما بتصفّر التكلفة
  const free = d.run(`select record_purchase_invoice('${id("0f1")}', null, current_date, 0, null, null, ${j([{ supply_id: PAPER, qty: f, unit_price: 0 }, { supply_id: CUP, qty: 20, unit_price: 0.05 }])})`);
  assert.equal(price(), "0.02088"); assert.equal(sup(d), 2095);
  d.run(`select void_purchase_invoice('${taxed}', 'اختبار')`);
  assert.equal(sup(d), 1595); assert.equal(price(), "0.02"); assert.equal(sup(d, CUP), 120); // آخر شراء مدفوع، مش المجاني
  d.run(`select void_purchase_invoice('${free}', 'اختبار')`); d.run(`select void_purchase_invoice('${inv}', 'اختبار')`);
  assert.equal(sup(d), 95); assert.equal(sup(d, CUP), 100);
  assert.throws(() => d.run(`select void_purchase_invoice('${inv}', 'اختبار')`), /ملغاة أصلًا/);
  assert.equal(sup(d), 95); assert.equal(d.admin("select count(*) from supplier_transactions"), "0");
  books(d);
});

T("باقي المنتجات والكاسات والمستلزمات ما بتتأثر، والبيع بالسالب مسموح", () => {
  const d = pg.db();
  const s = paid(d, [[LATTE, 3], [PLAIN, 2]], 6.5);
  assert.deepEqual([sup(d), sup(d, CUP), sup(d, id(103)), ing(d), ing(d, id(204))], [100, 97, 100, 100, 49.4]);
  voidSale(d, s); assert.deepEqual([sup(d, CUP), ing(d, id(204))], [100, 50]);
  d.admin(`update supplies set current_stock=1 where id='${PAPER}'`);
  tab(d, "1", [[SAND, 3]], 6); assert.equal(sup(d), -2);
});

T("دمج مستلزمين بعد البيع: الإلغاء بيرجّع على المستلزم الجديد بمعامل التحويل", () => {
  const d = pg.db();
  const s = tab(d, "1", [[SAND, 5]], 10);
  d.run(`select merge_supplies('${PAPER}', '${id(103)}', 2)`); // 95 طقم × 2 + 100
  assert.equal(sup(d, id(103)), 290);
  voidSale(d, s); assert.equal(sup(d, id(103)), 300);
});

T("مبيعات قبل الإصلاح: بترجع مرة وحدة، والتعديل والتقسيم عليها صح", () => {
  const d = pg.db(false);
  const s = tab(d, "1", [[SAND, 5, [CHEESE_ADD]]], 12.5), [l] = lines(d, s);
  assert.equal(sup(d), 95);
  d.admin(fs.readFileSync(MIGRATION, "utf8"));
  assert.equal(sup(d), 95); assert.equal(ing(d), 99.4);
  const o = split(d, s, l.id, 2); assert.equal(sup(d), 95);
  reduce(d, l.id, 1); assert.equal(sup(d), 97); assert.equal(ing(d, CHEESE), 494);
  voidSale(d, s); voidSale(d, o);
  assert.deepEqual([sup(d), ing(d), ing(d, CHEESE)], [100, 100, 500]);
});

T("الصلاحيات: الموظف ما بيكتب على السجل ولا بينادي الدوال الداخلية", () => {
  const d = pg.db();
  const s = tab(d, "1", [[SAND, 1]], 2), [l] = lines(d, s);
  assert.throws(() => d.run("delete from sale_item_stock"), /permission denied/);
  assert.throws(() => d.run(`select _sale_item_stock_change('${l.id}', -1, 'x')`), /permission denied/);
  assert.throws(() => d.run(`select _restore_sale_item_stock('${SAND}', 100, null)`), /permission denied/);
  assert.equal(d.run("select count(*) from sale_item_stock", STAFF), "0");
  assert.equal(d.admin("select string_agg(p.proname, ',') from pg_proc p where pronamespace='public'::regnamespace and proname in ('tab_reduce_item','edit_sale_item','_stock_error','_merge_sale_item_stock') and has_function_privilege('anon', p.oid, 'execute')"), "");
});

T("ملف الرجوع بيرجّع الدوال زي قبل بالضبط، والإصلاح بيشتغل بعده من جديد", () => {
  const sig = (d) => d.admin(`select string_agg(p.proname||'('||pg_get_function_identity_arguments(p.oid)||')'||md5(regexp_replace(prosrc,'\\s+',' ','g')), E'\\n' order by 1) from pg_proc p where pronamespace='public'::regnamespace`);
  const old = pg.db(false), d = pg.db(1);
  assert.notEqual(sig(d), sig(old));
  const s = tab(d, "1", [[SAND, 5]], 10);
  d.admin(fs.readFileSync(ROLLBACK, "utf8"));
  assert.equal(sig(d).split("\n").sort().join("\n"), sig(old).split("\n").sort().join("\n"));
  assert.equal(sup(d), 95);
  tab(d, "2", [[SAND, 1]], 2); assert.equal(sup(d), 94);
  voidSale(d, s); assert.equal(sup(d), 99);
  d.admin(fs.readFileSync(MIGRATION, "utf8")); d.admin(fs.readFileSync(MIGRATION, "utf8"));
  assert.equal(sup(d), 99);
});

T("300 عملية عشوائية: الدفاتر بتضل متطابقة، وإلغاء الكل بيرجّع البداية", () => {
  const d = pg.db();
  let x = 20261227; const rnd = (n) => (x = (x * 1103515245 + 12345) % 2147483648) % n;
  const err = {}, tryDo = (f) => { try { f(); } catch (e) { err[e.message.slice(0, 40)] = (err[e.message.slice(0, 40)] || 0) + 1; } };
  let done = 0;
  for (let i = 0; i < 300; i++) {
    const open = d.admin("select s.id||'|'||i.id||'|'||i.qty::float8||'|'||s.tab_open from sale_items i join sales_entries s on s.id=i.sale_id where i.status='completed' and s.status='completed' order by i.created_at, i.id").split("\n").filter(Boolean).map((r) => r.split("|"));
    const p = open.length ? open[rnd(open.length)] : null, k = rnd(10);
    tryDo(() => {
      if (!p || k < 3) tab(d, String(1 + rnd(3)), [[[SAND, LATTE, PLAIN][rnd(3)], 1 + rnd(6), rnd(2) ? [CHEESE_ADD] : []]], 0);
      else if (k < 5) reduce(d, p[1], 1 + rnd(5));
      else if (k < 7) split(d, p[0], p[1], 1 + rnd(3));
      else if (k === 7) d.run(`select edit_sale_item('${p[1]}', ${1 + rnd(8)}, null, 'اختبار', null, null${ver(d, p[1])})`);
      else if (k === 8) voidItem(d, p[1]);
      else d.run(`select move_table_tab('${1 + rnd(3)}', '${1 + rnd(3)}')`);
      done++;
    });
  }
  assert.ok(done > 150, `نجح ${done} بس: ${JSON.stringify(err)}`);
  books(d);
  d.admin("select id from sales_entries where status='completed'").split("\n").filter(Boolean).forEach((s) => voidSale(d, s));
  books(d);
  assert.deepEqual([sup(d), sup(d, CUP), ing(d), ing(d, CHEESE), ing(d, id(204))], [100, 100, 100, 500, 50]);
  assert.equal(d.admin("select count(*) from stock_errors"), "0");
});
