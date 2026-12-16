// مصروفات اليوم / صافي اليوم — قاعدة المالك (2026-11-16): الذمم ما بتنحسب مصروف إلا يوم الدفع
import test from "node:test";
import assert from "node:assert/strict";
import { loadBrowserScripts, fakeDb } from "./helpers.mjs";
import { runTool } from "../supabase/functions/ai-auditor/tools.ts";

const c = loadBrowserScripts("finance-calc.js");
const sum = (rows) => rows.reduce((s, r) => s + Number(r.amount), 0);

test("مصروف كاش عادي بينحسب كامل بتاريخه", () => {
  const rows = c.olvCombineExpensesPaid({ cash: [{ id: 1, amount: 12.5, expense_date: "2026-11-16" }], settled: [], invoices: [], payments: [] });
  assert.equal(sum(rows), 12.5);
});

test("فاتورة آجلة كاملة (ما اندفع شي): ما بتنحسب مصروف يوم الفاتورة", () => {
  const rows = c.olvCombineExpensesPaid({
    cash: [{ id: 7, amount: 200, expense_date: "2026-11-16" }], settled: [],
    invoices: [{ expense_id: 7, status: "open", payment_type: "credit", paid_amount: 0 }], payments: [],
  });
  assert.equal(sum(rows), 0);
});

test("فاتورة جزئية: بتنحسب بس اللي اندفع عند الفاتورة", () => {
  const rows = c.olvCombineExpensesPaid({
    cash: [{ id: 7, amount: 200, expense_date: "2026-11-16" }], settled: [],
    invoices: [{ expense_id: 7, status: "open", payment_type: "partial", paid_amount: 50 }], payments: [],
  });
  assert.equal(sum(rows), 50);
});

test("المدفوع ما بيزيد عن مبلغ المصروف", () => {
  const rows = c.olvCombineExpensesPaid({
    cash: [{ id: 7, amount: 40, expense_date: "2026-11-16" }], settled: [],
    invoices: [{ expense_id: 7, status: "open", payment_type: "partial", paid_amount: 90 }], payments: [],
  });
  assert.equal(sum(rows), 40);
});

test("فاتورة ملغية: بتضل بمبلغها (ما في تعديل) — السلوك الحالي", () => {
  const rows = c.olvCombineExpensesPaid({
    cash: [{ id: 7, amount: 60, expense_date: "2026-11-16" }], settled: [],
    invoices: [{ expense_id: 7, status: "voided", payment_type: "credit", paid_amount: 0 }], payments: [],
  });
  assert.equal(sum(rows), 60);
});

test("دفعة مورّد لاحقة بتنحسب بتاريخ الدفعة وبتصنيف «مشتريات ومخزون»", () => {
  const rows = c.olvCombineExpensesPaid({
    cash: [], settled: [], invoices: [],
    payments: [{ id: 3, amount: 150, transaction_date: "2026-11-20", description: null }],
  });
  assert.equal(rows.length, 1);
  assert.equal(rows[0].expense_date, "2026-11-20");
  assert.equal(rows[0].amount, 150);
  assert.equal(rows[0].expense_categories.name, "مشتريات ومخزون");
  assert.equal(rows[0].description, "دفعة مورّد");
});

test("مصروف انسدّد بتاريخ لاحق بينحسب بتاريخ التسديد مش تاريخ الفاتورة", () => {
  const rows = c.olvCombineExpensesPaid({
    cash: [], invoices: [], payments: [],
    settled: [{ id: 9, amount: 80, expense_date: "2026-11-10", settled_at: "2026-11-18T09:30:00Z" }],
  });
  assert.equal(rows[0].expense_date, "2026-11-18");
  assert.equal(sum(rows), 80);
});

test("سيناريو يوم كامل: كاش + فاتورة جزئية + ذمة + دفعة مورّد", () => {
  const rows = c.olvCombineExpensesPaid({
    cash: [
      { id: 1, amount: 10, expense_date: "2026-11-16" },   // كاش
      { id: 2, amount: 200, expense_date: "2026-11-16" },  // جزئية، اندفع 50
      { id: 3, amount: 300, expense_date: "2026-11-16" },  // آجلة كلها
    ],
    invoices: [
      { expense_id: 2, status: "open", payment_type: "partial", paid_amount: 50 },
      { expense_id: 3, status: "open", payment_type: "credit", paid_amount: 0 },
    ],
    settled: [],
    payments: [{ id: 1, amount: 100, transaction_date: "2026-11-16" }],
  });
  assert.equal(sum(rows), 10 + 50 + 0 + 100);
  assert.equal(c.olvDayNet(500, sum(rows)), 340); // صافي اليوم = مبيعات − مصروفات منحسبة
});

test("صافي اليوم = المبيعات − مصاريف الدرج بس (قرار 2026-12-08)", () => {
  const rows = [
    { id: 1, amount: 20, from_drawer: true },
    { id: 2, amount: 116, from_drawer: false },          // راتب من برا الدرج
    { id: "sp-1", amount: 100 },                          // دفعة مورّد
    { id: 3, amount: 5.5, from_drawer: true },
  ];
  assert.equal(c.olvDrawerTotal(rows), 25.5);
  assert.equal(c.olvDayNet(500, c.olvDrawerTotal(rows)), 474.5);
  assert.equal(c.olvDrawerTotal(null), 0);
});

test("صافي اليوم بيطلع سالب لو المصروفات أكبر", () => {
  assert.equal(c.olvDayNet(100, 130), -30);
});

// ---- olvExpensesPaid الكاملة (auth-guard.js) مع قاعدة بيانات وهمية ----
test("olvExpensesPaid: بتجمّع الاستعلامات وبتطبّق قاعدة الذمم", async () => {
  const ctx = loadBrowserScripts("finance-calc.js", "auth-guard.js");
  const db = fakeDb({
    expenses: (q) => q.filters.some((f) => f[0] === "not")
      ? { data: [{ id: 5, amount: 75, expense_date: "2026-11-01", settled_at: "2026-11-16T08:00:00Z" }], error: null }
      : { data: [{ id: 1, amount: 20, expense_date: "2026-11-16" }, { id: 2, amount: 100, expense_date: "2026-11-16" }], error: null },
    purchase_invoices: { data: [{ expense_id: 2, status: "open", payment_type: "credit", paid_amount: 0 }], error: null },
    supplier_transactions: { data: [{ id: 8, amount: 30, transaction_date: "2026-11-16", description: "دفعة" }], error: null },
  });
  const { data, error } = await ctx.olvExpensesPaid(db, "amount", "2026-11-16", "2026-11-16");
  assert.equal(error, null);
  assert.equal(sum(data), 20 + 0 + 75 + 30);
  assert.ok(data.every((r) => r.expense_date === "2026-11-16"));
});

test("olvExpensesPaid: لو فشل استعلام المصروفات بترجّع الخطأ ولا بتخمّن", async () => {
  const ctx = loadBrowserScripts("finance-calc.js", "auth-guard.js");
  const db = fakeDb({ expenses: { data: null, error: { message: "boom" } } });
  const r = await ctx.olvExpensesPaid(db, "amount", "2026-11-16", "2026-11-16");
  assert.equal(r.data, null);
  assert.equal(r.error.message, "boom");
});

// ---- السلوك الحالي المعترض عليه (PR #353/#354) — موثّق وما انغيّر بدون موافقة المالك ----
test("[موثّق] الجزء المدفوع عند الفاتورة بينحسب بتاريخ الفاتورة (مش بتاريخ الدفع)", () => {
  // فاتورة 11/16 بـ 200 دفع منها 50 وقتها: الـ 50 بتنحسب بـ 11/16. لو المالك بدّها «بتاريخ الدفع الفعلي» بتكون نفس اليوم
  // بالحالة العادية؛ الفرق بيظهر بس لو الدفعة المرتبطة بالفاتورة صارت بيوم تاني (ما في تاريخ دفع مخزّن على الفاتورة نفسها).
  const rows = c.olvCombineExpensesPaid({
    cash: [{ id: 2, amount: 200, expense_date: "2026-11-16" }], settled: [],
    invoices: [{ expense_id: 2, status: "open", payment_type: "partial", paid_amount: 50 }], payments: [],
  });
  assert.equal(rows[0].expense_date, "2026-11-16");
  assert.equal(rows[0].amount, 50);
});

test("نسبة العمالة و Prime cost", () => {
  const r = c.olvPrimeCost({ sales: 1000, cogs: 350, labor: 250 });
  assert.equal(r.laborPct, 25);
  assert.equal(r.primePct, 60);
  assert.equal(r.prime, 600);
  assert.equal(c.olvPrimeCost({ sales: 0, cogs: 5, labor: 5 }).primePct, null);
});

test("الرفيق بيحسب المصروف المدفوع مثل التقرير وبيفصل عنه المصروف المسجّل", async () => {
  const from = "2026-11-10", to = "2026-11-16";
  const category = { name: "مواد" };
  const cash = [
    { id: 1, amount: 20, expense_date: to, payment_type: "cash", expense_categories: category },
    { id: 2, amount: 100, expense_date: to, payment_type: "cash", expense_categories: category },
  ];
  const settled = [{ id: 3, amount: 75, expense_date: "2026-11-01", settled_at: to + "T08:00:00Z", payment_type: "credit" }];
  const unpaid = { id: 4, amount: 200, expense_date: to, payment_type: "credit" };
  const db = fakeDb({
    expenses: ({ filters }) => {
      if (filters.some(([name]) => name === "not")) {
        assert.deepEqual(filters.find((f) => f[0] === "gte"), ["gte", "settled_at", from + "T00:00:00Z"]);
        assert.deepEqual(filters.find((f) => f[0] === "lt"), ["lt", "settled_at", "2026-11-17T00:00:00Z"]);
        return { data: settled };
      }
      return { data: filters.some(([name]) => name === "is") ? cash : [...cash, unpaid] };
    },
    purchase_invoices: { data: [{ expense_id: 2, status: "open", payment_type: "partial", paid_amount: 40 }] },
    supplier_transactions: ({ filters }) => {
      assert.ok(filters.some(([name, col, val]) => name === "is" && col === "invoice_id" && val === null));
      return { data: [{ id: 8, amount: 30, transaction_date: to, description: "دفعة" }] };
    },
  });
  const ctx = loadBrowserScripts("finance-calc.js", "auth-guard.js", "bot-brain.js");
  const report = await ctx.olvExpensesPaid(db, "amount, expense_categories(name)", from, to);
  const tool = await runTool(db, "expenses", { from, to });
  assert.equal(tool.basis, "paid");
  assert.equal(tool.total, sum(report.data));
  assert.equal(tool.total, 165);
  assert.equal(tool.unpaid_credit_included, 0);
  assert.ok(tool.rows.every((row) => row.date === to));
  assert.deepEqual(tool.by_category, [
    { name: "بدون تصنيف", amount: 75 }, { name: "مواد", amount: 60 }, { name: "مشتريات ومخزون", amount: 30 },
  ]);
  const week = await ctx.olvBrainLoadWeek(db, "2026-11-17");
  assert.deepEqual(Object.fromEntries(Object.entries(week.expenseByCat)), Object.fromEntries(tool.by_category.map((row) => [row.name, row.amount])));
  const registered = await runTool(db, "expenses", { from, to, basis: "registered" });
  assert.equal(registered.total, 320);
  assert.equal(registered.unpaid_credit_included, 200);
  assert.equal((await runTool(db, "expenses", { from, to, search: "مشتريات" })).total, 30);
});

test("تعذّر قراءة الدفعات بيوقف حساب المدفوع حتى ما يطلع رقم ناقص", async () => {
  const db = fakeDb({ supplier_transactions: { error: { message: "تعذّر جلب الدفعات" } } });
  const result = await runTool(db, "expenses", { from: "2026-11-14", to: "2026-11-16" });
  assert.deepEqual(result, { error: "تعذّر جلب الدفعات" });
});
