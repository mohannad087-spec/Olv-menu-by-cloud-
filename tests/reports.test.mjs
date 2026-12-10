// حسابات صفحة التقارير: هامش الأصناف، الربح التقديري، حركة الدرج، ونسبة العمالة/Prime cost
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { loadBrowserScripts, ROOT } from "./helpers.mjs";

const c = loadBrowserScripts("finance-calc.js");
const item = (product_id, qty, unit_price, extra = {}) => ({ product_id, product_name: "p" + product_id, qty, unit_price, ...extra });
const costs = new Map([["a", { cost: 1 }], ["b", { cost: 2 }]]);

test("هامش الصنف: إيراد بسعر وقت البيع + الإضافات − تكلفة الوصفة × الكمية", () => {
  const rows = c.olvProfitability([{ sale_items: [item("a", 3, 4, { addons_total: 1 })] }], costs);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].revenue, 15);
  assert.equal(rows[0].cost, 3);
  assert.equal(rows[0].margin, 12);
  assert.equal(rows[0].hasRecipe, true);
});

test("الأصناف الملغاة فرادى وبدون product_id ما بتنحسب", () => {
  const rows = c.olvProfitability([{ sale_items: [item("a", 1, 5, { status: "voided" }), item(null, 1, 5), item("a", 2, 5)] }], costs);
  assert.equal(rows[0].qty, 2);
  assert.equal(rows[0].revenue, 10);
});

test("صنف بدون وصفة: تكلفة صفر وhasRecipe=false، والترتيب بالهامش من الأعلى", () => {
  const rows = c.olvProfitability([{ sale_items: [item("a", 1, 10), item("z", 1, 50)] }], costs);
  assert.equal(rows[0].name, "pz");
  assert.equal(rows[0].hasRecipe, false);
  assert.equal(rows[0].cost, 0);
});

test("الربح التقديري: التكلفة المقدّرة بتتوزع على الأصناف بدون وصفة، ومشتريات المخزون ما بتنطرح مرتين", () => {
  const prof = c.olvProfitability([{ sale_items: [item("a", 10, 10), item("z", 10, 10)] }], costs); // 200 إيراد، نص منه بوصفة تكلفته 10
  const r = c.olvEstimateProfit({ prof, totalSales: 200, totalExpenses: 150, stockBuys: 100 });
  assert.equal(r.covPct, 50);
  assert.equal(r.cogs, 20); // 10 معروفة ÷ 50% تغطية
  assert.equal(r.est, 200 - 20 - 50); // المصروفات غير المخزنية = 50
});

test("الربح التقديري بدون أي وصفة: تكلفة صفر وتغطية صفر (بدون قسمة على صفر)", () => {
  const prof = c.olvProfitability([{ sale_items: [item("z", 1, 10)] }], costs);
  const r = c.olvEstimateProfit({ prof, totalSales: 10, totalExpenses: 0, stockBuys: 0 });
  assert.equal(r.cogs, 0);
  assert.equal(r.covPct, 0);
  assert.equal(r.est, 10);
  const e = c.olvEstimateProfit({ prof: [], totalSales: 0, totalExpenses: 0, stockBuys: 0 });
  assert.equal(e.cogs + e.covPct + e.est, 0);
});

test("حركة الدرج: مصروف درج، مشتريات من الدرج، وفواتير كاش من برّا الدرج", () => {
  const rows = [
    { id: 1, amount: 10, from_drawer: true },   // مصروف عادي من الدرج
    { id: 2, amount: 5, from_drawer: false },   // مصروف عادي من برّا الدرج (ما بنحسبه)
    { id: 3, amount: 100, from_drawer: true },  // فاتورة شراء من الدرج
    { id: 4, amount: 40, from_drawer: false },  // فاتورة شراء من برّا الدرج
  ];
  const r = c.olvDrawerSplit(rows, new Set([3, 4]));
  assert.equal(r.exp, 10);
  assert.equal(r.buy, 100);
  assert.equal(r.invAll, 40);
  assert.equal(r.total, 110);
});

test("حارس: تقارير/مبيعات ما بترجع تقرأ مبيعات الفترة بدون olvFetchAll (الخادم بيقطع عند 1000 صف)", () => {
  for (const f of ["reports.html", "sales.html"]) {
    const s = fs.readFileSync(path.join(ROOT, "accounting", f), "utf8");
    assert.match(s, /olvFetchAll\(/, f);
    for (const m of s.matchAll(/\.limit\((\d+)\)/g)) {
      if (f === "reports.html") assert.ok(Number(m[1]) <= 1000, `${f}: limit(${m[1]}) بيتقصّ عند 1000 — استعمل olvFetchAll`);
    }
    // كل استعلام مبيعات بفترة طويلة لازم يكون داخل olvFetchAll (مقارنة اليوم بأمس بصفحة المبيعات يومين بس فمستثناة)
    const n = [...s.matchAll(/olvFetchAll\(\(\) =>[^;]{0,200}?from\("sales_entries"\)/g)].length;
    assert.ok(n >= (f === "reports.html" ? 3 : 2), `${f}: عدد استعلامات المبيعات داخل olvFetchAll = ${n}`);
  }
});

test("صفحة التقارير بتستعمل الدوال المختبرة", () => {
  const s = fs.readFileSync(path.join(ROOT, "accounting", "reports.html"), "utf8");
  for (const fn of ["olvProfitability(", "olvEstimateProfit(", "olvDrawerSplit(", "olvPrimeCost(", "olvExpensesPaid("]) assert.ok(s.includes(fn), fn);
});

test("صنف وصفته فيها مادة بدون سعر (complete=false) ما بينعدّ مكتمل ولا بيدخل تكلفة الربح التقديري", () => {
  const cs = new Map([["a", { cost: 1, complete: true }], ["p", { cost: 0.1, complete: false }]]);
  const prof = c.olvProfitability([{ sale_items: [item("a", 10, 10), item("p", 10, 10)] }], cs);
  const p = prof.find((r) => r.name === "pp"), a = prof.find((r) => r.name === "pa");
  assert.equal(p.hasRecipe, true);
  assert.equal(p.complete, false);
  assert.equal(a.complete, true);
  const r = c.olvEstimateProfit({ prof, totalSales: 200, totalExpenses: 0, stockBuys: 0 });
  assert.equal(r.covPct, 50);
  assert.equal(r.itemsDone, 1);
  assert.equal(r.itemsTotal, 2);
  assert.equal(r.cogs, 20); // تكلفة المكتمل (10) ÷ 50% — مو تكلفة الناقص (1)
});

test("مبيعات مادة: سطر لكل بيعة بتاريخ وكمية وسعر وربح، والملغى مستثنى", () => {
  const rows = [
    { id: 1, entry_date: "2026-12-01", created_at: "2026-12-01T10:00:00Z", order_no: 5, sale_items: [
      { product_id: "a", product_name: "ايس كلاود لاتيه", qty: 2, unit_price: 3, addons_total: 0.5 },
      { product_id: "z", product_name: "شاي", qty: 1, unit_price: 1 }] },
    { id: 2, entry_date: "2026-12-02", created_at: "2026-12-02T10:00:00Z", sale_items: [
      { product_id: "a", product_name: "ايس كلاود لاتيه", qty: 1, unit_price: 3 },
      { product_id: "a", product_name: "ايس كلاود لاتيه", qty: 5, unit_price: 3, status: "voided" }] },
  ];
  const r = c.olvItemSaleLines(rows, " كلاود ", costs);
  assert.equal(r.lines.length, 2);
  assert.equal(r.qty, 3);
  assert.equal(r.total, 10);
  assert.equal(r.lines[0].date, "2026-12-02"); // الأحدث أول
  assert.equal(r.lines[1].price, 3.5);
  assert.equal(r.lines[1].profit, 5); // 7 − 1×2
  assert.equal(r.profit, 7); // 5 + (3 − 1)، تكلفة a = 1 للوحدة
  assert.equal(c.olvItemSaleLines(rows, "", costs).lines.length, 0);
  const noCost = c.olvItemSaleLines(rows, "شاي", costs);
  assert.equal(noCost.lines[0].profit, null);
  assert.equal(noCost.knownCount, 0);
});

test("مقارنة شهرية لمادة: عدد ومبيعات وربح لكل شهر + التغيّر عن الشهر اللي قبله", () => {
  const mk = (date, qty, price, id) => ({ id, entry_date: date, created_at: date + "T10:00:00Z", sale_items: [{ product_id: "a", product_name: "لاتيه", qty, unit_price: price }] });
  const rows = [mk("2026-10-05", 10, 3, 1), mk("2026-12-01", 15, 3, 2), mk("2026-12-02", 5, 4, 3), mk("2026-09-01", 99, 3, 4)];
  const lines = c.olvItemSaleLines(rows, "لاتيه", costs).lines;
  const m = c.olvItemMonthly(lines, ["2026-10", "2026-11", "2026-12"]);
  assert.equal(m.length, 3);
  assert.equal(m[0].qty, 10); assert.equal(m[0].total, 30); assert.equal(m[0].profit, 20); assert.equal(m[0].qtyChg, null);
  assert.equal(m[1].qty, 0); assert.equal(m[1].avgPrice, null); assert.equal(m[1].qtyChg, -100);
  assert.equal(m[2].qty, 20); assert.equal(m[2].total, 65); assert.equal(m[2].qtyChg, null); // الشهر اللي قبله صفر ← ما في أساس
  assert.equal(m[2].avgPrice, 3.25);
  assert.equal(m[2].marginPct, 69.23);
});

test("مقارنة أسبوعية: الأسبوع سبت ← جمعة", () => {
  assert.equal(c.olvWeekStart("2026-12-10"), "2026-12-05"); // الخميس ← سبت 5
  assert.equal(c.olvWeekStart("2026-12-05"), "2026-12-05");
  assert.equal(c.olvWeekStart("2026-12-11"), "2026-12-05"); // الجمعة
  assert.equal(c.olvWeekStart("2026-12-12"), "2026-12-12"); // السبت الجاي
  const mk = (date, qty, id) => ({ id, entry_date: date, created_at: date + "T10:00:00Z", sale_items: [{ product_id: "a", product_name: "لاتيه", qty, unit_price: 3 }] });
  const lines = c.olvItemSaleLines([mk("2026-11-28", 4, 1), mk("2026-12-04", 2, 2), mk("2026-12-06", 6, 3)], "لاتيه", costs).lines;
  const w = c.olvItemMonthly(lines, ["2026-11-28", "2026-12-05"], c.olvWeekStart);
  assert.equal(w[0].qty, 6); // 28/11 و 4/12 بنفس الأسبوع
  assert.equal(w[1].qty, 6); assert.equal(w[1].qtyChg, 0);
});
