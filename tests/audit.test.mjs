// اختبارات «المدقق الذكي» (accounting/assets/audit-checks.js): كل فحص على حالة حقيقية لقيناها بالبيانات، وحالة سليمة ما لازم تطلع.
import test from "node:test";
import assert from "node:assert/strict";
import { loadBrowserScripts } from "./helpers.mjs";

const A = loadBrowserScripts("finance-calc.js", "audit-checks.js");
const today = "2026-12-06";
const base = { today, sales: [], items: [], closings: [], payments: [], balances: [], invoices: [], lines: [], expenses: [], categories: [], suppliers: [], ingredients: [], recipeLinks: [] };
// النتيجة جاية من سياق vm ثاني، فمنحوّلها JSON حتى deepEqual يقارن القيم بس
const plain = (v) => JSON.parse(JSON.stringify(v));
const run = (d) => plain(A.olvRunAudit({ ...base, ...d }));
const find = (res, id) => res.findings.find((f) => f.id === id);
const sale = (o) => ({ id: o.id, entry_date: o.d || "2026-12-01", created_at: o.at || (o.d || "2026-12-01") + "T10:00:00Z", created_by: o.by || "u1", status: o.status || "completed", tab_open: !!o.tab, cash_amount: o.cash ?? 0, card_amount: o.card ?? 0, delivery_amount: 0, discount_amount: o.disc ?? 0, order_no: o.no ?? 1, settled_at: o.settled || null });
const item = (sale_id, qty, price, o = {}) => ({ sale_id, product_id: o.p || "p1", product_name: o.n || "لاتيه", qty, unit_price: price, addons_total: o.add || 0, status: o.status || "completed" });

test("بيانات سليمة: ولا ملاحظة ودرجة 100", () => {
  const res = run({
    sales: [sale({ id: "s1", cash: 5 })],
    items: [item("s1", 2, 2.5)],
    closings: [{ closing_date: "2026-12-01", created_at: "2026-12-01T22:00:00Z", difference: 0.5, expected_closing: 55, actual_closing: 55.5 }],
  });
  assert.equal(res.findings.length, 0);
  assert.equal(res.score, 100);
});

test("طاولة مفتوحة من يوم سابق بتطلع بمجموع أصنافها، واليوم ما بتطلع", () => {
  const res = run({
    sales: [sale({ id: "t1", d: "2026-12-04", tab: true, no: 12 }), sale({ id: "t2", d: today, tab: true })],
    items: [item("t1", 1, 7.5), item("t1", 1, 3, { status: "voided" }), item("t2", 1, 20)],
  });
  const f = find(res, "open_tabs");
  assert.equal(f.count, 1);
  assert.equal(f.amount, 7.5);
  assert.equal(f.sev, "high");
});

test("بيعة مدفوعها أقل من أصنافها بدون خصم بتطلع، والخصم المسجّل وبيعات الموظفين (صفر) لا", () => {
  const res = run({
    sales: [sale({ id: "a", cash: 5.4 }), sale({ id: "b", cash: 5.4, disc: 0.6 }), sale({ id: "c", cash: 0 })],
    items: [item("a", 1, 6), item("b", 1, 6), item("c", 1, 6)],
  });
  const f = find(res, "underpaid");
  assert.equal(f.count, 1);
  assert.equal(f.amount, 0.6);
});

test("بدل التوصيل (مدفوع أكتر من الأصناف) مش مشكلة", () => {
  const res = run({ sales: [sale({ id: "a", cash: 13 })], items: [item("a", 1, 12)] });
  assert.equal(find(res, "underpaid"), undefined);
});

test("بيعة مكررة: نفس الكاشير والأصناف والمبلغ خلال دقيقة، ومبالغ صغيرة أو كاشير ثاني ما بتنعد", () => {
  const res = run({
    sales: [
      sale({ id: "a", cash: 9, at: "2026-12-01T10:00:00Z", no: 5 }), sale({ id: "b", cash: 9, at: "2026-12-01T10:00:40Z", no: 6 }),
      sale({ id: "c", cash: 9, at: "2026-12-01T10:00:50Z", by: "u2", no: 7 }),
      sale({ id: "x", cash: 1, at: "2026-12-01T11:00:00Z" }), sale({ id: "y", cash: 1, at: "2026-12-01T11:00:10Z" }),
    ],
    items: [item("a", 1, 9), item("b", 1, 9), item("c", 1, 9), item("x", 1, 1), item("y", 1, 1)],
  });
  const f = find(res, "dup_sales");
  assert.equal(f.count, 1);
  assert.match(f.rows[0].label, /#6.*#5/);
});

test("يوم العمل: بيعة الساعة 2 الفجر بعمّان (23:00 UTC) لليوم اللي قبل، والساعة 4 الفجر لليوم نفسه", () => {
  assert.equal(A.olvABusinessDay("2026-12-01T23:00:00Z"), "2026-12-01");
  assert.equal(A.olvABusinessDay("2026-12-02T01:00:00Z"), "2026-12-02");
  const res = run({ sales: [sale({ id: "a", cash: 3, d: "2026-12-02", at: "2026-12-01T23:30:00Z" })], items: [item("a", 1, 3)] });
  assert.equal(find(res, "sale_dates").count, 1);
});

test("عجز الدرج: بيتجمّع العجز لحال والزيادة لحال، والفرق الصغير (أقل من 3) ما بيطلع", () => {
  const res = run({
    closings: [
      { closing_date: "2026-11-19", created_at: "2026-11-19T22:00:00Z", difference: -46.9, expected_closing: 635.02, actual_closing: 580 },
      { closing_date: "2026-11-25", created_at: "2026-11-25T22:00:00Z", difference: 25.21, expected_closing: 650.79, actual_closing: 676 },
      { closing_date: "2026-11-26", created_at: "2026-11-26T22:00:00Z", difference: 0.1 },
    ],
  });
  const f = find(res, "drawer_diffs");
  assert.equal(f.count, 2);
  assert.equal(f.short, 46.9);
  assert.equal(f.over, 25.21);
  assert.equal(f.sev, "high");
});

test("كاش بلا تقفيل: يوم بدون تقفيل، وكاش بعد آخر تقفيل، واليوم الحالي ما بينعد", () => {
  const res = run({
    sales: [
      sale({ id: "a", d: "2026-11-20", cash: 508 }),
      sale({ id: "b", d: "2026-12-03", cash: 10, at: "2026-12-03T22:00:00Z" }),
      sale({ id: "c", d: "2026-12-03", cash: 2.5, at: "2026-12-03T23:50:00Z" }),
      sale({ id: "d", d: "2026-12-03", cash: 9, card: 0, tab: false, at: "2026-12-03T20:00:00Z", settled: "2026-12-03T23:55:00Z" }),
      sale({ id: "e", d: today, cash: 50 }),
    ],
    items: [item("a", 1, 508), item("b", 1, 10), item("c", 1, 2.5), item("d", 1, 9), item("e", 1, 50)],
    closings: [{ closing_date: "2026-12-03", created_at: "2026-12-03T23:27:43Z", difference: 0 }],
  });
  const f = find(res, "unclosed_days");
  assert.equal(f.count, 2);
  const d20 = f.rows.find((r) => r.date === "2026-11-20");
  assert.equal(d20.none, true);
  const d3 = f.rows.find((r) => r.date === "2026-12-03");
  assert.equal(d3.amount, 11.5); // 2.5 + الطاولة اللي انسكّرت بعد التقفيل (9)
  assert.equal(f.sev, "high");
});

test("دفعة مورّد مكررة (حالة 316.55 الحقيقية) ورصيده بالسالب", () => {
  const res = run({
    suppliers: [{ id: "s1", name: "حلويات" }],
    payments: [
      { supplier_id: "s1", amount: 316.55, transaction_date: "2026-11-22" },
      { supplier_id: "s1", amount: 316.55, transaction_date: "2026-11-22" },
      { supplier_id: "s1", amount: 50, transaction_date: "2026-11-23" },
    ],
    balances: [{ supplier_id: "s1", balance: -316.55, total_invoiced: 600, total_paid: 916.55 }, { supplier_id: "s2", balance: 20 }],
  });
  const f = find(res, "dup_supplier_payments");
  assert.equal(f.amount, 316.55);
  assert.equal(f.rows[0].label, "حلويات");
  assert.equal(find(res, "negative_balances").amount, 316.55);
});

test("مجموع الفاتورة = السطور + الضريبة (شاملة أو لا، مع خصم)، والفرق الحقيقي بيطلع", () => {
  const res = run({
    invoices: [
      { id: "i1", supplier_id: "s", status: "active", total_amount: 148, tax_amount: 20.41, invoice_date: "2026-12-05", created_at: "2026-12-05T10:00:00Z" },
      { id: "i2", supplier_id: "s", status: "active", total_amount: 171.3, tax_amount: 23.63, invoice_date: "2026-11-23", created_at: "2026-11-23T10:00:00Z" },
      { id: "i3", supplier_id: "s", status: "active", total_amount: 160, tax_amount: 4.16, invoice_date: "2026-10-31", created_at: "2026-10-31T10:00:00Z" },
      { id: "i4", supplier_id: "s", status: "voided", total_amount: 10, tax_amount: 0, invoice_date: "2026-10-31", created_at: "2026-10-31T10:00:00Z" },
      { id: "i5", supplier_id: "s", status: "active", total_amount: 30, tax_amount: 0, invoice_date: "2026-10-31", created_at: "2026-10-31T10:00:00Z" },
    ],
    lines: [
      { invoice_id: "i1", total_amount: 127.59 }, { invoice_id: "i2", total_amount: 100 }, { invoice_id: "i2", total_amount: 47.68 },
      { invoice_id: "i3", total_amount: 165.94 }, { invoice_id: "i4", total_amount: 3 },
    ],
  });
  const f = find(res, "invoice_totals");
  assert.equal(f.count, 1);
  assert.equal(f.rows[0].ref, "i3");
  assert.equal(f.amount, 10.1);
});

test("تاريخ فاتورة بعيد عن يوم تسجيلها (شهر 2 بدل 12) بيطلع مرة وحدة، مش كمان كمصروف", () => {
  const res = run({
    invoices: [{ id: "i1", supplier_id: "s", status: "active", total_amount: 282.68, tax_amount: 0, invoice_date: "2026-02-12", created_at: "2026-12-02T09:00:00Z", expense_id: "e1" }],
    expenses: [
      { id: "e1", expense_date: "2026-02-12", created_at: "2026-12-02T09:00:00Z", amount: 282.68, category_id: "c" },
      { id: "e2", expense_date: "2026-12-01", created_at: "2026-12-02T09:00:00Z", amount: 5, category_id: "c" },
    ],
  });
  const f = find(res, "date_typos");
  assert.equal(f.count, 1);
  assert.equal(f.rows[0].ref, "i1");
});

test("مصروف الفاتورة لازم يساوي مجموعها", () => {
  const res = run({
    invoices: [{ id: "i1", supplier_id: "s", status: "active", total_amount: 100, invoice_date: "2026-12-01", created_at: "2026-12-01T09:00:00Z", expense_id: "e1" }],
    expenses: [{ id: "e1", expense_date: "2026-12-01", created_at: "2026-12-01T09:00:00Z", amount: 90, category_id: "c" }],
  });
  assert.equal(find(res, "invoice_expense").amount, 10);
});

test("راتب منحسب مرتين (يدوي + من الرواتب بنفس المبلغ خلال 3 أيام)، والسلف الصغيرة ما بتنعد", () => {
  const res = run({
    categories: [{ id: "sal", name: "رواتب وأجور" }, { id: "oth", name: "مصاريف أخرى" }],
    expenses: [
      { id: "m1", expense_date: "2026-11-03", amount: 116.55, category_id: "sal", description: "احمد نزال" },
      { id: "p1", expense_date: "2026-11-03", amount: 116.55, category_id: "sal", description: "راتب احمد نزال (2026-11-01 لـ 2026-11-03)", payroll_payment_id: "pp1" },
      { id: "distinct", expense_date: "2026-11-03", amount: 116.55, category_id: "sal", description: "محمد نزال" },
      { id: "m2", expense_date: "2026-11-20", amount: 2.6, category_id: "sal", description: "كردي" },
      { id: "p2", expense_date: "2026-11-20", amount: 2.6, category_id: "sal", description: "راتب", payroll_payment_id: "pp2" },
      { id: "m3", expense_date: "2026-11-01", amount: 50, category_id: "oth", description: "صيانة" },
      { id: "p3", expense_date: "2026-11-01", amount: 50, category_id: "sal", description: "راتب", payroll_payment_id: "pp3" },
    ],
  });
  const f = find(res, "salary_double");
  assert.equal(f.count, 1);
  assert.equal(f.amount, 116.55);
});

test("مصروف مكرر بنفس الوصف، ووصف مختلف بنفس المبلغ مش مكرر", () => {
  const res = run({
    categories: [{ id: "o", name: "مصاريف أخرى" }],
    expenses: [
      { id: "1", expense_date: "2026-11-25", amount: 5, category_id: "o", description: "الدكتور مهند" },
      { id: "2", expense_date: "2026-11-25", amount: 5, category_id: "o", description: "الدكتور  مهند" },
      { id: "3", expense_date: "2026-11-26", amount: 2, category_id: "o", description: "توصيل" },
      { id: "4", expense_date: "2026-11-26", amount: 2, category_id: "o", description: "بدال توصيل دونت" },
    ],
  });
  const f = find(res, "dup_expenses");
  assert.equal(f.count, 1);
  assert.equal(f.amount, 5);
});

test("بيانات التكلفة: مادة بوصفة بلا سعر ومادة بالسالب", () => {
  const res = run({
    ingredients: [{ id: "a", name: "حليب", unit_price: 0, current_stock: 3 }, { id: "b", name: "بن", unit_price: 23, current_stock: -2, unit: "كغ" }, { id: "c", name: "سكر", unit_price: 0, current_stock: 1 }],
    recipeLinks: [{ ingredient_id: "a" }, { ingredient_id: "b" }],
  });
  const f = find(res, "cost_data");
  assert.equal(f.unpriced, 1);
  assert.equal(f.negative, 1);
});

test("الترتيب: الخطير أول، والدرجة بتنزل حسب الخطورة", () => {
  const res = run({
    sales: [sale({ id: "t", d: "2026-12-01", tab: true }), sale({ id: "a", cash: 3, d: "2026-12-02", at: "2026-12-01T23:30:00Z" })],
    items: [item("t", 1, 10), item("a", 1, 3)],
    closings: [{ closing_date: "2026-12-01", created_at: "2026-12-01T23:59:00Z", difference: 0 }, { closing_date: "2026-12-02", created_at: "2026-12-02T23:59:00Z", difference: 0 }],
  });
  assert.deepEqual(res.findings.map((f) => f.sev), ["high", "low"]);
  assert.equal(res.score, 100 - 8 - 1);
  assert.ok(res.areas.sales.score < 100);
  assert.equal(res.areas.drawer.score, 100);
});

test("حقائق المساعد: المبيعات والمصروفات والصافي ونسبة التغيير من دوال البرنامج", () => {
  const sales = [sale({ id: "a", cash: 10, d: "2026-12-01" }), sale({ id: "b", card: 20, d: "2026-12-02" }), sale({ id: "v", cash: 5, status: "voided" })];
  const sum = A.olvSummarizeSales(sales);
  const facts = plain(A.olvAuditFacts({
    from: "2026-12-01", to: "2026-12-02", sum,
    expenses: [{ amount: 7, expense_date: "2026-12-01", expense_categories: { name: "مشتريات ومخزون" } }, { amount: 3, expense_date: "2026-12-02" }],
    items: [item("a", 2, 5, { n: "لاتيه" }), item("b", 1, 20, { n: "برغر" }), item("b", 1, 1, { n: "ماء", status: "voided" })],
    closings: [{ difference: -4 }, { difference: 2 }], balances: [{ balance: 100 }, { balance: -5 }],
    prev: { total: 20, count: 2 }, audit: { score: 90, findings: [] },
  }));
  assert.equal(facts.period.days, 2);
  assert.equal(facts.sales.total, 30);
  assert.equal(facts.sales.orders, 2);
  assert.equal(facts.sales.voided_count, 1);
  assert.deepEqual(facts.sales.by_payment, { cash: 10, card: 20, delivery: 0 });
  assert.equal(facts.expenses_paid.total, 10);
  assert.equal(facts.expenses_paid.by_category[0].name, "مشتريات ومخزون");
  assert.equal(facts.net_cash, 20);
  assert.equal(facts.previous_period.change_pct, 50);
  assert.equal(facts.top_items[0].name, "برغر");
  assert.equal(facts.top_items.length, 2);
  assert.deepEqual(facts.drawer, { closings: 2, shortage_total: 4, excess_total: 2 });
  assert.equal(facts.supplier_debt_total, 100);
  assert.equal(facts.daily.length, 2);
});

// ---------- التصحيح لكل حالة ----------
test("التاريخ المقترح: قلب اليوم والشهر (12/02 بدل 02/12)، وإلا يوم الإدخال", () => {
  assert.equal(A.olvASuggestDate("2026-02-12", "2026-12-02"), "2026-12-02");
  assert.equal(A.olvASuggestDate("2026-04-11", "2026-11-04"), "2026-11-04");
  assert.equal(A.olvASuggestDate("2025-12-03", "2026-12-04"), "2026-12-03"); // سنة غلط
  assert.equal(A.olvASuggestDate("2026-03-25", "2026-11-20"), "2026-11-20"); // ما في قلب منطقي → يوم الإدخال
});

test("الاشتباه بدفعة مورّد أو راتب بيفتح المراجعة، والتصحيحات المحدّدة بتضل متاحة", () => {
  const res = run({
    suppliers: [{ id: "sp1", name: "العزامي" }],
    payments: [{ id: "t1", supplier_id: "sp1", amount: 316.55, transaction_date: "2026-11-22" }, { id: "t2", supplier_id: "sp1", amount: 316.55, transaction_date: "2026-11-22" }],
    balances: [{ supplier_id: "sp1", total_invoiced: 0, total_paid: 316.55, balance: -316.55 }],
    invoices: [{ id: "i1", supplier_id: "sp1", invoice_no: "9", invoice_date: "2026-02-12", created_at: "2026-12-02T09:00:00Z", total_amount: 282.68, status: "active" }],
    categories: [{ id: "c1", name: "رواتب وأجور" }, { id: "c2", name: "غاز" }],
    expenses: [
      { id: "m", expense_date: "2026-11-03", created_at: "2026-11-03T10:00:00Z", amount: 116.55, category_id: "c1", description: "احمد" },
      { id: "p", expense_date: "2026-11-03", created_at: "2026-11-03T10:00:00Z", amount: 116.55, category_id: "c1", description: "راتب احمد", payroll_payment_id: "pp" },
      { id: "g1", expense_date: "2026-11-05", created_at: "2026-11-05T10:00:00Z", amount: 7, category_id: "c2", description: "غاز" },
      { id: "g2", expense_date: "2026-11-05", created_at: "2026-11-05T10:00:00Z", amount: 7, category_id: "c2", description: "غاز" },
    ],
  });
  const dup = find(res, "dup_supplier_payments").rows[0].fix;
  assert.equal(dup.act, undefined);
  assert.equal(dup.href, "suppliers.html");
  assert.match(find(res, "negative_balances").rows[0].fix.text, /راجع كشف المورّد/);
  const dt = find(res, "date_typos").rows[0].fix;
  assert.deepEqual(dt.act, { kind: "invoice_date", id: "i1", to: "2026-12-02", label: "صحّح التاريخ لـ 2026-12-02" });
  assert.equal(find(res, "salary_double").rows[0].fix.act, undefined);
  assert.deepEqual(find(res, "dup_expenses").rows[0].fix.act.ids, ["g2"]);
  // كل حالة بكل ملاحظة إلها نص تصحيح
  res.findings.forEach((f) => f.rows.forEach((r) => assert.ok(r.fix && r.fix.text, f.id)));
  // والمساعد الذكي بيشوف التصحيح كمان
  assert.match(JSON.stringify(plain(A.olvAuditBrief(A.olvRunAudit({ ...base, payments: [{ id: "a", supplier_id: "s", amount: 5, transaction_date: "2026-11-01" }, { id: "b", supplier_id: "s", amount: 5, transaction_date: "2026-11-01" }] }).findings))), /التصحيح: /);
});

test("تجاهل هالحالة: الحالة بتختفي، والعدد والمبلغ والدرجة بينحسبوا من جديد", () => {
  const audit = {
    findings: [
      { id: "dup_expenses", area: "expenses", sev: "mid", title: "مصروف مكرر", count: 2, amount: 15, rows: [
        { label: "ثلج", amount: 5, dupIds: ["e2"] }, { label: "غاز", amount: 10, dupIds: ["e9", "e8"] }] },
      { id: "open_tabs", area: "sales", sev: "high", title: "طاولات مفتوحة", count: 1, amount: 7, rows: [{ label: "طاولة 3", amount: 7, ref: "s1" }] },
    ],
  };
  const before = A.olvAuditScore(audit.findings).score;
  const out = plain(A.olvAuditApplyIgnores(audit, [{ k: "dup_expenses:e8,e9", t: "ignore" }, { k: "open_tabs:s1", t: "right" }]));
  assert.equal(out.hidden, 2);
  assert.equal(out.findings.length, 1);
  assert.equal(out.findings[0].count, 1);
  assert.equal(out.findings[0].amount, 5);
  assert.equal(out.findings[0].rows[0].key, "dup_expenses:e2");
  assert.ok(out.score > before);
});

test("أنا صح، مش غلط: 3 مرات لنفس الفحص = أهميته بتنزل درجة", () => {
  const f = { id: "drawer_diffs", area: "cash", sev: "high", title: "عجز", count: 1, amount: 4, rows: [{ label: "عجز يوم 2026-12-05", amount: 4, date: "2026-12-05" }] };
  const right = ["01", "02", "03"].map((d) => ({ k: `drawer_diffs:2026-11-${d}|x|1.00`, t: "right" }));
  assert.equal(plain(A.olvAuditApplyIgnores({ findings: [f] }, right.slice(0, 2))).findings[0].sev, "high");
  const out = plain(A.olvAuditApplyIgnores({ findings: [f] }, right));
  assert.equal(out.findings[0].sev, "mid");
  assert.equal(out.findings[0].learned, 3);
  assert.equal(A.olvAuditApplyIgnores(out, right).findings[0].sev, "mid");
});

test("رقم فاتورة أو طريقة دفع مختلفة بتمنع تجميع قيود منفصلة كمكرّرة", () => {
  const leg = { supplier_id: "s1", amount: 50, transaction_date: "2026-12-05" };
  const invoice = { supplier_id: "s1", total_amount: 50, invoice_date: "2026-12-05", status: "active" };
  const res = run({
    payments: [
      { ...leg, id: "p1", invoice_id: "i1", payment_method: "cash" },
      { ...leg, id: "p2", invoice_id: "i2", payment_method: "cash" },
      { ...leg, id: "p3", invoice_id: "i1", payment_method: "bank" },
    ],
    invoices: [{ ...invoice, id: "i1", invoice_no: "A1" }, { ...invoice, id: "i2", invoice_no: "A2" }],
  });
  assert.equal(find(res, "dup_supplier_payments"), undefined);
  assert.equal(find(res, "dup_invoices"), undefined);
  const check = run({ invoices: [
    { ...invoice, id: "i1", invoice_no: "A1" }, { ...invoice, id: "i2", invoice_no: "A2" }, { ...invoice, id: "i3", invoice_no: "" },
  ] });
  assert.equal(find(check, "dup_invoices").amount, 50);
});

test("مفتاح الحالة: بدون سجل بيعتمد على المبلغ، فإذا تغيّر المبلغ بترجع تطلع", () => {
  const k1 = A.olvAuditRowKey("negative_balances", { supplierId: "sp1", label: "نستليه", amount: 316.55 });
  const k2 = A.olvAuditRowKey("negative_balances", { supplierId: "sp1", label: "نستليه", amount: 400 });
  assert.notEqual(k1, k2);
  assert.equal(A.olvAuditRowKey("underpaid", { ref: "s9", amount: 3 }), "underpaid:s9");
});

test("مصروف رواتب بدون موظف بيطلع، والمربوط بسلفة أو دفعة ما بيطلع", () => {
  const res = run({
    categories: [{ id: "sal", name: "رواتب وأجور" }],
    expenses: [
      { id: "a", expense_date: "2026-12-05", amount: 5, category_id: "sal", description: "الشحلب" },
      { id: "b", expense_date: "2026-12-05", amount: 10, category_id: "sal", description: "سلفة كردي" },
      { id: "c", expense_date: "2026-12-05", amount: 70, category_id: "sal", description: "راتب", payroll_payment_id: "pp" },
    ],
    advanceExpenseIds: ["b"],
  });
  const f = find(res, "salary_unlinked");
  assert.equal(f.count, 1);
  assert.equal(f.amount, 5);
});
