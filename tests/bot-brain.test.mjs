// اختبارات «عقل الرفيق» (accounting/assets/bot-brain.js): الكاشير، الأسعار، المخزون، المهام، تقرير الأسبوع، التوقّع، الأهداف، التعلّم، المناسبات، الأوامر.
import test from "node:test";
import assert from "node:assert/strict";
import { loadBrowserScripts } from "./helpers.mjs";

const B = loadBrowserScripts("finance-calc.js", "audit-checks.js", "live-watch.js", "bot-brain.js");
const plain = (v) => JSON.parse(JSON.stringify(v));
const today = "2026-12-06"; // أحد
const shift = (n) => { const t = new Date(today + "T12:00:00Z"); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };

// أيام وهمية: كل يوم 100، والسبت (اليوم اللي بعد الجمعة) 200
function mkDays(fn) {
  const days = {};
  for (let i = 1; i <= 35; i++) { const d = shift(-i); days[d] = { total: 100, n: 20, voids: 1, voidAmt: 3, disc: 2, ...(fn ? fn(d, i) : {}) }; }
  return days;
}

test("أرقام اليوم: الملغي منفصل والخصم بس للمش ملغي", () => {
  const s = plain(B.olvBrainDayStats([
    { entry_date: today, status: "paid", cash_amount: 5, card_amount: 2, discount_amount: 1 },
    { entry_date: today, status: "voided", cash_amount: 4, discount_amount: 3 },
  ]));
  assert.deepEqual(s[today], { total: 7, n: 1, voids: 1, voidAmt: 4, disc: 1 });
});

test("الكاشير: 5 إلغاءات والعادة 1 = تنبيه باسم الحساب", () => {
  const sales = [...Array(5)].map((_, i) => ({ id: i, status: "voided", cash_amount: 3, voided_by: "u1" }));
  const a = plain(B.olvBrainCashier({ todaySales: sales, days: mkDays(), today, names: new Map([["u1", "زيد"]]) }));
  assert.equal(a.length, 1);
  assert.match(a[0].text, /زيد/);
  assert.match(a[0].text, /5 طلبات/);
});

test("الكاشير: إلغاءين بس = ولا تنبيه، وخصم 30 والعادة 2 = تنبيه", () => {
  const sales = [{ status: "voided", cash_amount: 1 }, { status: "voided", cash_amount: 1 }, { status: "paid", cash_amount: 50, discount_amount: 30, created_by: "u2" }];
  const a = plain(B.olvBrainCashier({ todaySales: sales, days: mkDays(), today, names: new Map([["u2", "لؤي"]]) }));
  assert.equal(a.length, 1);
  assert.match(a[0].title, /خصومات/);
  assert.match(a[0].text, /لؤي/);
});

test("سعر مورّد غلي 20% مع مورّد ثاني أرخص", () => {
  const history = [
    { id: 1, ingredient_id: "i1", unit: "كغ", unit_price: 9, supplier_id: "s2", created_at: "2026-11-01T10:00:00Z" },
    { id: 2, ingredient_id: "i1", unit: "كغ", unit_price: 10, supplier_id: "s1", created_at: "2026-11-20T10:00:00Z" },
    { id: 3, ingredient_id: "i1", unit: "كغ", unit_price: 12, supplier_id: "s1", item_name: "مشاوي", quantity: 5, created_at: "2026-12-05T10:00:00Z" },
  ];
  const a = plain(B.olvBrainPriceJumps({ recent: [history[2]], history, supplierNames: new Map([["s1", "الملحمة"], ["s2", "أبو علي"]]) }));
  assert.equal(a.length, 1);
  assert.match(a[0].text, /\+20%/);
  assert.match(a[0].text, /أبو علي/);
  assert.equal(a[0].amount, 10);
  assert.equal(a[0].key, "price:3");
});

test("سعر زاد 5% بس أو أول شراء = ولا تنبيه", () => {
  const h = [
    { id: 1, ingredient_id: "i1", unit_price: 10, created_at: "2026-11-20" },
    { id: 2, ingredient_id: "i1", unit_price: 10.5, created_at: "2026-12-05" },
    { id: 3, ingredient_id: "i9", unit_price: 99, created_at: "2026-12-05" },
  ];
  assert.equal(B.olvBrainPriceJumps({ recent: [h[1], h[2]], history: h }).length, 0);
});

test("مخزون تحت الحد: الأنقص أول، والمش محدد إلو حد ما بينحسب", () => {
  const r = plain(B.olvBrainLowStock({ today, items: [
    { name: "حليب", current_stock: 4, low_stock_threshold: 5 },
    { name: "سكر", current_stock: 0, low_stock_threshold: 2 },
    { name: "ملح", current_stock: 9, low_stock_threshold: 2 },
    { name: "قهوة", current_stock: 0, low_stock_threshold: 0 },
  ] }));
  assert.equal(r.items.length, 2);
  assert.equal(r.items[0].name, "سكر");
  assert.equal(B.olvBrainLowStock({ today, items: [] }), null);
});

test("مهام اليوم: التقفيل بينشطب لحاله لما ينعمل، واليدوية بتضل", () => {
  const base = { today, ammanHour: 22, todaySales: [{ status: "paid", cash_amount: 5 }], alerts: [{ sev: "high", key: "x:1", title: "دفعة مكررة", label: "50", href: "dhamam.html" }], lowStock: null, manual: [{ id: "m1", text: "اتصل بنستليه", done: true }] };
  let t = plain(B.olvBrainTasks({ ...base, closings: [] }));
  assert.equal(t.length, 3);
  assert.equal(t[0].done, false);
  assert.equal(t[2].done, true);
  t = plain(B.olvBrainTasks({ ...base, closings: [{ closing_date: today }] }));
  assert.equal(t[0].done, true);
});

test("تقرير الأسبوع: نسبة التغيير وأحسن يوم ونصيحة", () => {
  const days = mkDays((d, i) => (i <= 7 ? { total: i === 2 ? 300 : 80 } : { total: 100 }));
  const w = plain(B.olvBrainWeekly({ days, today, topItems: [{ name: "شاورما", amount: 120 }, { name: "قهوة", amount: 50 }], expenseByCat: { "مواد": 100, "كهرباء": 20 } }));
  assert.equal(w.total, 780);
  assert.equal(w.pct, 11);
  assert.equal(w.best, shift(-2));
  assert.match(w.lines.join("\n"), /شاورما/);
  assert.ok(w.tip.length > 5);
  assert.equal(B.olvBrainWeekly({ days: {}, today }), null);
});

test("توقّع بكرا: اليوم اللي عادةً أعلى", () => {
  const tomWd = new Date(shift(1) + "T12:00:00Z").getUTCDay();
  const days = mkDays((d) => (new Date(d + "T12:00:00Z").getUTCDay() === tomWd ? { total: 200 } : {}));
  const f = plain(B.olvBrainForecast({ days, today }));
  assert.equal(f.name, "الاثنين");
  assert.equal(f.avg, 200);
  assert.ok(f.pct >= 10);
  assert.match(f.text, /أعلى/);
  assert.equal(B.olvBrainForecast({ days: {}, today }), null);
});

test("الأهداف: اليوم والشهر", () => {
  const days = { "2026-12-01": { total: 100, n: 1 }, "2026-12-05": { total: 150, n: 1 }, "2026-11-30": { total: 999, n: 1 } };
  const g = plain(B.olvBrainGoals({ days, today, todayTotal: 50, goals: { day: 200, month: 3000 } }));
  assert.equal(g.day.pct, 25);
  assert.equal(g.monthTotal, 300);
  assert.equal(g.month.pct, 10);
  assert.equal(plain(B.olvBrainGoals({ days, today, todayTotal: 50, goals: {} })).day, undefined);
});

test("بيتعلّم: 3 تجاهلات لنفس النوع بـ 14 يوم = سكوت عنه", () => {
  const now = Date.parse("2026-12-06T12:00:00Z");
  const log = [
    { type: "price", at: now - 864e5 }, { type: "price", at: now - 2 * 864e5 }, { type: "price", at: now - 3 * 864e5 },
    { type: "debt", at: now - 864e5 }, { type: "debt", at: now - 20 * 864e5 }, { type: "debt", at: now - 30 * 864e5 },
  ];
  const m = B.olvBrainMuted(log, now);
  assert.ok(m.has("price"));
  assert.ok(!m.has("debt"));
  assert.equal(B.olvBrainType("price:123"), "price");
});

test("المناسبات: رمضان والعيد والشتا والصيف", () => {
  assert.equal(B.olvBrainSeason("2027-02-20"), "ramadan"); // رمضان 1448
  assert.equal(B.olvBrainSeason("2027-03-10"), "eid");     // عيد الفطر 1448
  assert.equal(B.olvBrainSeason("2026-12-25"), "winter");
  assert.equal(B.olvBrainSeason("2026-07-15"), "summer");
  assert.equal(B.olvBrainSeason("2026-10-10"), null);
});

test("أمر دفعة مورّد: المبلغ والمورّد والطريقة", () => {
  const sups = [{ id: "s1", name: "نستليه" }, { id: "s2", name: "حلويات احمد العزامي" }];
  assert.deepEqual(plain(B.olvBrainParsePayment("سجّل دفعة 50 لنستليه", sups)), { supplierId: "s1", supplierName: "نستليه", amount: 50, method: "cash" });
  assert.deepEqual(plain(B.olvBrainParsePayment("ادفع للعزامي ٧٥.٥ كليك", sups)), { supplierId: "s2", supplierName: "حلويات احمد العزامي", amount: 75.5, method: "click" });
  assert.equal(B.olvBrainParsePayment("سجّل مصروف ثلج 3", sups), null);
  assert.equal(B.olvBrainParsePayment("دفعة 20 لفلان", sups), null);
});

test("أجوبة سريعة: قديش بعنا، مين داخل، قديش علينا للموردين", () => {
  const d = {
    todaySales: [{ status: "paid", cash_amount: 10, card_amount: 5 }, { status: "voided", cash_amount: 99 }],
    openShifts: [{ name: "زيد", since: new Date(Date.now() - 3600e3).toISOString() }],
    balances: [{ supplier_id: "s1", balance: 120 }, { supplier_id: "s2", balance: -5 }],
    supplierNames: new Map([["s1", "نستليه"]]),
  };
  assert.match(B.olvBrainQuickAnswer("قديش بعنا اليوم؟", d), /15\.00 \(1 طلب\)/);
  assert.match(B.olvBrainQuickAnswer("مين داخل هلأ", d), /زيد/);
  assert.match(B.olvBrainQuickAnswer("قديش علينا للموردين", d), /120\.00/);
  assert.equal(B.olvBrainQuickAnswer("شو أحسن صنف؟", d), null);
});
