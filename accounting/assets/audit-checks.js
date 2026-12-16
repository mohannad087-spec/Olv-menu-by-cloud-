// «المدقق الذكي»: فحوصات دقة الأرقام (مبيعات، درج، موردين، مصروفات، تكلفة) كدوال نقية بدون شاشة ولا قاعدة بيانات،
// حتى نختبرها آلياً (tests/audit.test.mjs). الصفحة (audit.html) بتجيب البيانات وبتمررها هون.
// كل فحص بيرجّع null (ما في مشكلة) أو «ملاحظة»:
//   { id, area, sev: "high"|"mid"|"low", title, why, fix: {label, href}, count, amount, rows: [{label, sub, amount, date}] }
// amount = المبلغ اللي على المحك (موجب دايماً)، rows مرتّبة الأهم أول.
// القواعد اتبنت على أخطاء حقيقية لقيناها بالبيانات (2026-12-06): دفعة مورّد مكررة، فواتير بتاريخ سنة/شهر غلط،
// راتب منسجّل مرتين (من الرواتب ويدوي)، أيام بدون تقفيل درج، طاولات مفتوحة من أيام.

const OLV_AUDIT_AREAS = {
  sales: "المبيعات",
  drawer: "الدرج والخزينة",
  suppliers: "الموردين والمشتريات",
  expenses: "المصروفات",
  cost: "التكلفة والمخزون",
};

// وزن كل درجة خطورة من «درجة الدقة» (100 = ما في ولا ملاحظة)
const OLV_AUDIT_WEIGHT = { high: 8, mid: 4, low: 1 };

const olvA2 = (v) => Math.round((Number(v) + Number.EPSILON) * 100) / 100;
const olvANum = (v) => Number(v) || 0;
const olvADay = (v) => String(v || "").slice(0, 10);
// فرق الأيام بين تاريخين YYYY-MM-DD (موجب إذا b بعد a)
function olvADaysBetween(a, b) {
  return Math.round((Date.parse(olvADay(b) + "T00:00:00Z") - Date.parse(olvADay(a) + "T00:00:00Z")) / 864e5);
}
// توحيد النص للمقارنة (همزات، تاء مربوطة، مسافات)
function olvANorm(s) {
  return String(s || "").replace(/[أإآ]/g, "ا").replace(/ة/g, "ه").replace(/ى/g, "ي").replace(/[ً-ْ]/g, "")
    .replace(/\s+/g, " ").trim().toLowerCase();
}
// يوم العمل لبيعة: الطلبات بين 00:00 و 03:00 بعمّان (UTC+3) بتنحسب لليوم اللي قبله، يعني = تاريخ UTC للعملية
function olvABusinessDay(createdAt) {
  return new Date(createdAt).toISOString().slice(0, 10);
}

// مجموع أصناف كل بيعة (بدون الملغاة فرادى): Map(sale_id -> مجموع)
function olvAuditItemsBySale(items) {
  const m = new Map();
  (items || []).forEach((i) => {
    if (i.status === "voided" || i.status === "void") return;
    m.set(i.sale_id, (m.get(i.sale_id) || 0) + olvANum(i.qty) * (olvANum(i.unit_price) + olvANum(i.addons_total)));
  });
  return m;
}

const olvAPaid = (s) => olvANum(s.cash_amount) + olvANum(s.card_amount) + olvANum(s.delivery_amount);
const olvASaleLabel = (s) => (s.order_no ? `طلب #${s.order_no}` : "طلب") + (s.table_number ? ` · طاولة ${s.table_number}` : "") + (s.order_type ? ` · ${s.order_type}` : "");
const olvAByAmount = (a, b) => b.amount - a.amount;

// ---------------------------------------------------------------
// المبيعات
// ---------------------------------------------------------------

// طاولات (حسابات) لسا مفتوحة من أيام سابقة: أكل انطلع وما انقبض حقه
function olvAuditOpenTabs({ sales, itemsBySale, today }) {
  const rows = (sales || []).filter((s) => s.tab_open && s.status !== "voided" && olvADay(s.entry_date) < today)
    .map((s) => ({ label: olvASaleLabel(s), sub: "مفتوحة من " + olvADay(s.entry_date), amount: olvA2(itemsBySale.get(s.id) || 0), date: olvADay(s.entry_date), ref: s.id }))
    .sort(olvAByAmount);
  if (!rows.length) return null;
  return {
    id: "open_tabs", area: "sales", sev: "high", title: "طاولات مفتوحة من أيام سابقة",
    why: "طلبات انطلعت للزبون وما انقبض حقها ولا انلغت، فهي مش داخلة بالمبيعات ولا بالدرج.",
    fix: { label: "الطاولات", href: "tables.html" },
    count: rows.length, amount: olvA2(rows.reduce((t, r) => t + r.amount, 0)), rows,
  };
}

// بيعة مدفوعها أقل من مجموع أصنافها بدون خصم مسجّل: نقص بالكاش أو خصم ما انكتب
function olvAuditUnderpaid({ sales, itemsBySale }) {
  const rows = [];
  (sales || []).forEach((s) => {
    if (s.status === "voided" || s.tab_open) return;
    const paid = olvAPaid(s);
    if (paid === 0) return; // طلبات الموظفين/الوجبات/المدموجة (مبلغها صفر عن قصد)
    const items = itemsBySale.get(s.id);
    if (items == null) return;
    const gap = olvA2(items - olvANum(s.discount_amount) - paid);
    if (gap > 0.05) rows.push({ label: olvASaleLabel(s), sub: `أصناف ${olvA2(items)} · مدفوع ${olvA2(paid)}`, amount: gap, date: olvADay(s.entry_date), ref: s.id });
  });
  if (!rows.length) return null;
  rows.sort(olvAByAmount);
  return {
    id: "underpaid", area: "sales", sev: rows.length >= 5 ? "high" : "mid", title: "بيعات مدفوعها أقل من أصنافها",
    why: "مجموع الأصناف أكبر من اللي انقبض وما في خصم مسجّل. يا إما خصم انعطى بدون ما ينسجّل، يا إما نقص بالقبض.",
    fix: { label: "المبيعات", href: "sales.html" },
    count: rows.length, amount: olvA2(rows.reduce((t, r) => t + r.amount, 0)), rows,
  };
}

// نفس الكاشير، نفس الأصناف ونفس المبلغ (5 دنانير وفوق) خلال دقيقة: غالباً بيعة انسجّلت مرتين
function olvAuditDupSales({ sales, items, minTotal = 5, withinSec = 60 }) {
  const sig = new Map();
  (items || []).forEach((i) => {
    if (i.status === "voided" || i.status === "void") return;
    if (!sig.has(i.sale_id)) sig.set(i.sale_id, []);
    sig.get(i.sale_id).push(`${i.product_id}x${olvANum(i.qty)}`);
  });
  const list = (sales || []).filter((s) => s.status !== "voided" && olvAPaid(s) >= minTotal && sig.has(s.id))
    .map((s) => ({ s, key: `${s.created_by || ""}|${olvA2(olvAPaid(s))}|${sig.get(s.id).sort().join(",")}`, t: Date.parse(s.created_at) }))
    .sort((a, b) => a.t - b.t);
  const rows = [];
  const seen = new Set();
  for (let i = 0; i < list.length; i++) {
    for (let j = i + 1; j < list.length && list[j].t - list[i].t <= withinSec * 1000; j++) {
      if (list[j].key !== list[i].key || seen.has(list[j].s.id)) continue;
      seen.add(list[j].s.id);
      const no = (x) => (x.s.order_no ? "#" + x.s.order_no : "بدون رقم");
      rows.push({ label: `طلب ${no(list[j])} نسخة عن طلب ${no(list[i])}`, sub: `بفرق ${Math.round((list[j].t - list[i].t) / 1000)} ثانية`, amount: olvA2(olvAPaid(list[j].s)), date: olvADay(list[j].s.entry_date), ref: list[j].s.id });
    }
  }
  if (!rows.length) return null;
  rows.sort(olvAByAmount);
  return {
    id: "dup_sales", area: "sales", sev: "low", title: "بيعات ممكن تكون مكررة",
    why: "نفس الكاشير سجّل نفس الأصناف بنفس المبلغ مرتين ورا بعض خلال دقيقة. إذا كانوا زبونين فعلاً تجاهلها، وإذا لا الغِ وحدة.",
    fix: { label: "المبيعات", href: "sales.html" },
    count: rows.length, amount: olvA2(rows.reduce((t, r) => t + r.amount, 0)), rows,
  };
}

// تاريخ البيعة (يوم العمل) مش مطابق لوقت تسجيلها حسب قاعدة الساعة 3 الفجر
function olvAuditSaleDates({ sales }) {
  const rows = (sales || []).filter((s) => s.status !== "voided" && !s.tab_open && s.created_at && olvADay(s.entry_date) !== olvABusinessDay(s.created_at))
    .map((s) => ({ label: olvASaleLabel(s), sub: `مسجّلة على ${olvADay(s.entry_date)} وانعملت ${olvABusinessDay(s.created_at)}`, amount: olvA2(olvAPaid(s)), date: olvADay(s.entry_date), ref: s.id }))
    .sort(olvAByAmount);
  if (!rows.length) return null;
  return {
    id: "sale_dates", area: "sales", sev: "low", title: "بيعات على يوم غير يومها",
    why: "البيعة منحسبة على يوم غير اليوم اللي انعملت فيه، فمبيعات اليومين ما بتطابق الدرج.",
    fix: { label: "المبيعات", href: "sales.html" },
    count: rows.length, amount: olvA2(rows.reduce((t, r) => t + r.amount, 0)), rows,
  };
}

// ---------------------------------------------------------------
// الدرج
// ---------------------------------------------------------------

// عجز أو زيادة بتقفيلات الدرج (من 3 دنانير وفوق للتقفيلة)
function olvAuditDrawerDiffs({ closings, minDiff = 3 }) {
  const rows = (closings || []).filter((c) => Math.abs(olvANum(c.difference)) >= minDiff)
    .map((c) => {
      const d = olvA2(c.difference);
      const stamp = Date.parse(c.created_at);
      const time = Number.isFinite(stamp) ? new Date(stamp).toLocaleTimeString("ar-JO-u-nu-latn", {
        hour: "2-digit", minute: "2-digit", timeZone: "Asia/Amman",
      }) : "";
      return { label: (d < 0 ? "عجز" : "زيادة") + " يوم " + olvADay(c.closing_date), sub: `${time ? "تقفيل " + time + " · " : ""}المفروض ${olvA2(c.expected_closing)} · الموجود ${olvA2(c.actual_closing)}`, amount: Math.abs(d), date: olvADay(c.closing_date), short: d < 0 };
    })
    .sort(olvAByAmount);
  if (!rows.length) return null;
  const short = olvA2(rows.filter((r) => r.short).reduce((t, r) => t + r.amount, 0));
  const over = olvA2(rows.filter((r) => !r.short).reduce((t, r) => t + r.amount, 0));
  return {
    id: "drawer_diffs", area: "drawer", sev: short >= 20 ? "high" : "mid", title: "عجز وزيادة بالدرج",
    why: `مجموع فروقات العجز ${short.toFixed(2)} وفروقات الزيادة ${over.toFixed(2)} بالتقفيلات المعروضة. كل فرق هو مقارنة بين العدّ والمبلغ المتوقع وقت التقفيل.`,
    fix: { label: "الخزينة", href: "cash-register.html" },
    count: rows.length, amount: olvA2(short + over), short, over, rows,
  };
}

// أيام فيها كاش ما دخل بأي تقفيل: يوم بلا تقفيل خالص، أو مبيعات كاش بعد آخر تقفيل (5 دنانير وفوق)
function olvAuditUnclosedDays({ sales, closings, today, minCash = 5 }) {
  const lastClose = new Map();
  (closings || []).forEach((c) => {
    const d = olvADay(c.closing_date);
    if (!lastClose.has(d) || c.created_at > lastClose.get(d)) lastClose.set(d, c.created_at);
  });
  const byDay = new Map();
  (sales || []).forEach((s) => {
    const d = olvADay(s.entry_date);
    if (d >= today || s.status === "voided" || s.tab_open || !(olvANum(s.cash_amount) > 0)) return;
    const last = lastClose.get(d);
    const at = s.settled_at || s.created_at;
    if (last && Date.parse(at) <= Date.parse(last)) return;
    const e = byDay.get(d) || { d, cash: 0, n: 0, none: !last };
    e.cash += olvANum(s.cash_amount); e.n++;
    byDay.set(d, e);
  });
  const rows = [...byDay.values()].filter((e) => e.cash >= minCash)
    .map((e) => ({ label: e.d, sub: e.none ? `ما انقفل الدرج خالص · ${e.n} بيعة كاش` : `${e.n} بيعة كاش بعد آخر تقفيل`, amount: olvA2(e.cash), date: e.d, none: e.none }))
    .sort((a, b) => b.date.localeCompare(a.date));
  if (!rows.length) return null;
  const none = rows.filter((r) => r.none).length;
  return {
    id: "unclosed_days", area: "drawer", sev: none ? "high" : "mid", title: "كاش ما دخل بأي تقفيل درج",
    why: "هالمبالغ انقبضت كاش بس ما انعدّت بتقفيل، فما في طريقة نعرف إذا الدرج كان كامل. قفّل الدرج آخر كل شفت.",
    fix: { label: "الخزينة", href: "cash-register.html" },
    count: rows.length, amount: olvA2(rows.reduce((t, r) => t + r.amount, 0)), rows,
  };
}

// ---------------------------------------------------------------
// الموردين والمشتريات
// ---------------------------------------------------------------

const olvASup = (names, id) => (names && names.get(id)) || "مورّد";

// دفعتين لنفس المورّد بنفس المبلغ ونفس اليوم
function olvAuditDupSupplierPayments({ payments, supplierNames }) {
  const g = new Map();
  (payments || []).forEach((p) => {
    if (!p.supplier_id || !(olvANum(p.amount) > 0)) return;
    const k = JSON.stringify([p.supplier_id, olvA2(p.amount), olvADay(p.transaction_date), p.invoice_id || "", p.payment_method || ""]);
    (g.get(k) || g.set(k, []).get(k)).push(p);
  });
  const rows = [...g.values()].filter((x) => x.length > 1)
    .map((x) => ({ label: olvASup(supplierNames, x[0].supplier_id), sub: `${x.length} دفعات بنفس المبلغ يوم ${olvADay(x[0].transaction_date)}`, amount: olvA2(olvANum(x[0].amount) * (x.length - 1)), date: olvADay(x[0].transaction_date), supplierId: x[0].supplier_id, dupIds: x.slice(1).map((p) => p.id).filter(Boolean) }))
    .sort(olvAByAmount);
  if (!rows.length) return null;
  return {
    id: "dup_supplier_payments", area: "suppliers", sev: "mid", title: "دفعات مورّد متشابهة",
    why: "المورّد والمبلغ واليوم وطريقة الدفع متطابقين. راجع إشعارات الدفع لتتأكد كم مرة اندفع المبلغ.",
    fix: { label: "الذمم", href: "dhamam.html" },
    count: rows.length, amount: olvA2(rows.reduce((t, r) => t + r.amount, 0)), rows,
  };
}

// رصيد مورّد بالسالب: مسجّل إنا دفعناله أكتر من فواتيره
function olvAuditNegativeBalances({ balances, supplierNames }) {
  const rows = (balances || []).filter((b) => olvANum(b.balance) < -0.01)
    .map((b) => ({ label: olvASup(supplierNames, b.supplier_id), sub: `فواتير ${olvA2(b.total_invoiced)} · مدفوع ${olvA2(b.total_paid)}`, amount: olvA2(-olvANum(b.balance)), supplierId: b.supplier_id }))
    .sort(olvAByAmount);
  if (!rows.length) return null;
  return {
    id: "negative_balances", area: "suppliers", sev: "mid", title: "موردين رصيدهم بالسالب",
    why: "البرنامج شايف إنك دفعت أكتر من فواتيرهم. يا إما في فاتورة ما انسجّلت، يا إما دفعة مكررة، يا إما فعلاً إلك عندهم رصيد.",
    fix: { label: "الموردين", href: "suppliers.html" },
    count: rows.length, amount: olvA2(rows.reduce((t, r) => t + r.amount, 0)), rows,
  };
}

// مجموع سطور الفاتورة + الضريبة لازم يساوي مجموعها (السطور بدون ضريبة، بعد الخصم)
function olvAuditInvoiceTotals({ invoices, lines, supplierNames, tolerance = 0.1 }) {
  const sum = new Map(), n = new Map();
  (lines || []).forEach((l) => {
    sum.set(l.invoice_id, (sum.get(l.invoice_id) || 0) + olvANum(l.total_amount));
    n.set(l.invoice_id, (n.get(l.invoice_id) || 0) + 1);
  });
  const rows = [];
  (invoices || []).forEach((inv) => {
    if (inv.status === "voided" || !n.get(inv.id)) return;
    const expect = (sum.get(inv.id) || 0) + olvANum(inv.tax_amount);
    const gap = olvA2(olvANum(inv.total_amount) - expect);
    // الضريبة ممكن تكون داخلة بسعر السطور أو مضافة عليها: الاثنين صح، ما نقترح تعديل
    const gapNoTax = olvA2(olvANum(inv.total_amount) - (sum.get(inv.id) || 0));
    if (Math.abs(gap) > tolerance && Math.abs(gapNoTax) > tolerance) rows.push({ label: `${olvASup(supplierNames, inv.supplier_id)}${inv.invoice_no ? " #" + inv.invoice_no : ""}`, sub: `مجموع الفاتورة ${olvA2(inv.total_amount)} · السطور مع الضريبة ${olvA2(expect)}`, amount: Math.abs(gap), date: olvADay(inv.invoice_date), ref: inv.id });
  });
  if (!rows.length) return null;
  rows.sort(olvAByAmount);
  return {
    id: "invoice_totals", area: "suppliers", sev: "mid", title: "فواتير مجموعها ما بطابق سطورها",
    why: "سعر أو كمية بسطر غلط، أو خصم/ضريبة انكتبوا غلط. تكلفة المواد بتنحسب من السطور، والمصروف من المجموع.",
    fix: { label: "فواتير المشتريات", href: "purchase-invoices.html" },
    count: rows.length, amount: olvA2(rows.reduce((t, r) => t + r.amount, 0)), rows,
  };
}

// مصروف الفاتورة لازم يساوي مجموعها
function olvAuditInvoiceExpense({ invoices, expensesById, supplierNames }) {
  const rows = [];
  (invoices || []).forEach((inv) => {
    if (inv.status === "voided" || !inv.expense_id) return;
    const e = expensesById.get(inv.expense_id);
    if (!e) return;
    const gap = olvA2(olvANum(e.amount) - olvANum(inv.total_amount));
    if (Math.abs(gap) > 0.01) rows.push({ label: `${olvASup(supplierNames, inv.supplier_id)}${inv.invoice_no ? " #" + inv.invoice_no : ""}`, sub: `الفاتورة ${olvA2(inv.total_amount)} · المصروف ${olvA2(e.amount)}`, amount: Math.abs(gap), date: olvADay(inv.invoice_date), ref: inv.id });
  });
  if (!rows.length) return null;
  rows.sort(olvAByAmount);
  return {
    id: "invoice_expense", area: "suppliers", sev: "mid", title: "مصروف فاتورة ما بساوي الفاتورة",
    why: "الفاتورة انعدّلت والمصروف المربوط فيها ضل على الرقم القديم، فالمصروفات غلط.",
    fix: { label: "فواتير المشتريات", href: "purchase-invoices.html" },
    count: rows.length, amount: olvA2(rows.reduce((t, r) => t + r.amount, 0)), rows,
  };
}

// نفس المورّد ونفس التاريخ ونفس المجموع: فاتورة مدخلة مرتين
function olvAuditDupInvoices({ invoices, supplierNames }) {
  const g = new Map();
  (invoices || []).forEach((inv) => {
    if (inv.status === "voided" || !(olvANum(inv.total_amount) > 0)) return;
    const k = `${inv.supplier_id}|${olvADay(inv.invoice_date)}|${olvA2(inv.total_amount)}`;
    (g.get(k) || g.set(k, []).get(k)).push(inv);
  });
  const rows = [];
  for (const group of g.values()) {
    const numbers = new Set(group.map((invoice) => olvANorm(invoice.invoice_no)).filter(Boolean));
    const extra = group.length - Math.max(1, numbers.size);
    if (!extra) continue;
    const invoice = group[0];
    const date = olvADay(invoice.invoice_date);
    rows.push({ label: olvASup(supplierNames, invoice.supplier_id), sub: `${group.length} فواتير بنفس المجموع يوم ${date}`, amount: olvA2(olvANum(invoice.total_amount) * extra), date });
  }
  rows.sort(olvAByAmount);
  if (!rows.length) return null;
  return {
    id: "dup_invoices", area: "suppliers", sev: "mid", title: "فواتير مشتريات ممكن مكررة",
    why: "نفس المورّد بنفس اليوم بنفس المجموع أكتر من فاتورة. إذا وحدة مكررة، المخزون والمصروف منحسبين دبل.",
    fix: { label: "فواتير المشتريات", href: "purchase-invoices.html" },
    count: rows.length, amount: olvA2(rows.reduce((t, r) => t + r.amount, 0)), rows,
  };
}

// تاريخ فاتورة أو مصروف بعيد كتير عن يوم تسجيله (أكتر من 20 يوم): غالباً شهر أو سنة انقرت غلط، وهيك بيطلع برا تقارير الشهر
function olvAuditDateTypos({ invoices, expenses, supplierNames, maxDays = 20 }) {
  const rows = [];
  const inExp = new Set();
  (invoices || []).forEach((inv) => {
    if (inv.status === "voided" || !inv.created_at) return;
    const gap = olvADaysBetween(inv.invoice_date, inv.created_at);
    if (Math.abs(gap) <= maxDays) return;
    if (inv.expense_id) inExp.add(inv.expense_id);
    rows.push({ label: `فاتورة ${olvASup(supplierNames, inv.supplier_id)}${inv.invoice_no ? " #" + inv.invoice_no : ""}`, sub: `تاريخها ${olvADay(inv.invoice_date)} وانسجّلت ${olvADay(inv.created_at)}`, amount: olvA2(inv.total_amount), date: olvADay(inv.invoice_date), gap, ref: inv.id, kind: "invoice", entered: olvABusinessDay(inv.created_at) });
  });
  (expenses || []).forEach((e) => {
    if (inExp.has(e.id) || !e.created_at) return;
    const gap = olvADaysBetween(e.expense_date, e.created_at);
    if (Math.abs(gap) <= maxDays) return;
    rows.push({ label: "مصروف: " + (e.description || "بدون وصف").slice(0, 60), sub: `تاريخه ${olvADay(e.expense_date)} وانسجّل ${olvADay(e.created_at)}`, amount: olvA2(e.amount), date: olvADay(e.expense_date), gap, ref: e.id, kind: "expense", entered: olvABusinessDay(e.created_at) });
  });
  if (!rows.length) return null;
  rows.sort((a, b) => Math.abs(b.gap) - Math.abs(a.gap));
  return {
    id: "date_typos", area: "suppliers", sev: "mid", title: "تواريخ يمكن انكتبت غلط",
    why: "التاريخ بعيد عن يوم الإدخال بأكتر من 20 يوم (مثلاً شهر 2 بدل 12). هيك المبلغ بيروح على شهر غلط وبيختفي من تقرير شهره.",
    fix: { label: "فواتير المشتريات", href: "purchase-invoices.html" },
    count: rows.length, amount: olvA2(rows.reduce((t, r) => t + r.amount, 0)), rows,
  };
}

// ---------------------------------------------------------------
// المصروفات
// ---------------------------------------------------------------

// راتب محتمل إنه تسجّل مرتين: نفس اسم الموظف والمبلغ خلال 3 أيام.
function olvAuditSalaryName(description) {
  return olvANorm(String(description || "").split(/[·(]/)[0]).replace(/^(?:دفعه\s+)?(?:راتب|رواتب|اجور)(?:\s+|$)/, "");
}
function olvAuditSalaryDouble({ expenses, salaryCategoryIds, minAmount = 10, withinDays = 3 }) {
  const sal = (expenses || []).filter((e) => salaryCategoryIds.has(e.category_id) && olvANum(e.amount) >= minAmount);
  const paid = sal.filter((e) => e.payroll_payment_id);
  const manual = sal.filter((e) => !e.payroll_payment_id && !e.recurring_id);
  const rows = [];
  const used = new Set();
  manual.forEach((m) => {
    const name = olvAuditSalaryName(m.description);
    if (!name || /^سلفه(?:\s|$)/.test(name)) return;
    const hit = paid.find((p) => !used.has(p.id) && olvAuditSalaryName(p.description) === name &&
      olvA2(p.amount) === olvA2(m.amount) && Math.abs(olvADaysBetween(p.expense_date, m.expense_date)) <= withinDays);
    if (!hit) return;
    used.add(hit.id);
    rows.push({ dupIds: [m.id], label: (m.description || "مصروف يدوي").slice(0, 50), sub: `يدوي ${olvADay(m.expense_date)} + من الرواتب «${String(hit.description || "").slice(0, 40)}» ${olvADay(hit.expense_date)}`, amount: olvA2(m.amount), date: olvADay(m.expense_date), ref: m.id });
  });
  if (!rows.length) return null;
  rows.sort(olvAByAmount);
  return {
    id: "salary_double", area: "expenses", sev: "mid", title: "رواتب ممكن منحسبة مرتين",
    why: "دفعة الراتب من صفحة الرواتب بتسجّل مصروف لحالها. لما كمان ينكتب نفس المبلغ يدوي بالمصروفات، الراتب بينحسب مرتين والربح بيطلع أقل من الحقيقي.",
    fix: { label: "المصروفات", href: "expenses.html" },
    count: rows.length, amount: olvA2(rows.reduce((t, r) => t + r.amount, 0)), rows,
  };
}

// نفس اليوم ونفس المبلغ ونفس التصنيف ونفس الوصف (مش من فاتورة ولا رواتب ولا متكرر)
function olvAuditDupExpenses({ expenses, linkedExpenseIds, categoryNames }) {
  const g = new Map();
  (expenses || []).forEach((e) => {
    if (e.payroll_payment_id || e.recurring_id || (linkedExpenseIds && linkedExpenseIds.has(e.id))) return;
    const k = `${olvADay(e.expense_date)}|${olvA2(e.amount)}|${e.category_id}|${olvANorm(e.description)}`;
    (g.get(k) || g.set(k, []).get(k)).push(e);
  });
  const rows = [...g.values()].filter((x) => x.length > 1)
    .map((x) => ({ label: (x[0].description || "بدون وصف").slice(0, 60), sub: `${x.length} مرات يوم ${olvADay(x[0].expense_date)} · ${(categoryNames && categoryNames.get(x[0].category_id)) || "بدون تصنيف"}`, amount: olvA2(olvANum(x[0].amount) * (x.length - 1)), date: olvADay(x[0].expense_date), dupIds: x.slice(1).map((e) => e.id).filter(Boolean) }))
    .sort(olvAByAmount);
  if (!rows.length) return null;
  return {
    id: "dup_expenses", area: "expenses", sev: "low", title: "مصروفات ممكن مكررة",
    why: "نفس الوصف ونفس المبلغ بنفس اليوم أكتر من مرة. إذا انصرفوا فعلاً مرتين تمام، وإلا احذف الزيادة.",
    fix: { label: "المصروفات", href: "expenses.html" },
    count: rows.length, amount: olvA2(rows.reduce((t, r) => t + r.amount, 0)), rows,
  };
}

// مصروفات بدون تصنيف: ما بتطلع صح بتقرير «وين راحت المصاري»
function olvAuditUncategorized({ expenses }) {
  const rows = (expenses || []).filter((e) => !e.category_id)
    .map((e) => ({ label: (e.description || "بدون وصف").slice(0, 60), sub: olvADay(e.expense_date), amount: olvA2(e.amount), date: olvADay(e.expense_date), ref: e.id }))
    .sort(olvAByAmount);
  if (!rows.length) return null;
  return {
    id: "uncategorized", area: "expenses", sev: "low", title: "مصروفات بدون تصنيف",
    why: "بدون تصنيف ما منعرف وين راحت المصاري ونسبها (رواتب، مشتريات، إيجار...).",
    fix: { label: "المصروفات", href: "expenses.html" },
    count: rows.length, amount: olvA2(rows.reduce((t, r) => t + r.amount, 0)), rows,
  };
}

// ---------------------------------------------------------------
// التكلفة (ملخص من «صحة البيانات»)
// ---------------------------------------------------------------

function olvAuditCostData({ ingredients, recipeLinks }) {
  const used = new Set((recipeLinks || []).map((r) => r.ingredient_id));
  const unpriced = (ingredients || []).filter((i) => used.has(i.id) && !(olvANum(i.unit_price) > 0));
  const negative = (ingredients || []).filter((i) => olvANum(i.current_stock) < 0);
  if (!unpriced.length && !negative.length) return null;
  const rows = [
    ...unpriced.map((i) => ({ label: i.name, sub: "داخلة بوصفة وسعرها صفر", amount: 0 })),
    ...negative.map((i) => ({ label: i.name, sub: `رصيدها ${olvA2(i.current_stock)} ${i.unit || ""}`.trim(), amount: 0 })),
  ];
  return {
    id: "cost_data", area: "cost", sev: unpriced.length >= 10 ? "mid" : "low", title: "بيانات التكلفة ناقصة",
    why: `${unpriced.length} مادة داخلة بوصفات بدون سعر و${negative.length} مادة رصيدها بالسالب. هيك تكلفة الأصناف والربح تقديريين مش دقيقين.`,
    fix: { label: "صحة البيانات", href: "data-health.html" },
    count: unpriced.length + negative.length, amount: 0, unpriced: unpriced.length, negative: negative.length, rows,
  };
}

// ---------------------------------------------------------------
// التشغيل والدرجة
// ---------------------------------------------------------------
// مصروف رواتب مش مربوط بدفعة راتب ولا بسلفة موظف: ما بيظهر بحساب أي موظف وممكن ينخصم مرتين أو ما ينخصم أبداً
function olvAuditSalaryUnlinked({ expenses, salaryCategoryIds, advanceExpenseIds }) {
  const linked = advanceExpenseIds || new Set();
  const rows = (expenses || []).filter((e) => salaryCategoryIds.has(e.category_id) && !e.payroll_payment_id && !e.recurring_id && !linked.has(e.id) && olvANum(e.amount) > 0)
    .map((e) => ({ label: (e.description || "بدون وصف").slice(0, 50), sub: `مصروف رواتب بدون موظف ${olvADay(e.expense_date)}`, amount: olvA2(e.amount), date: olvADay(e.expense_date), ref: e.id }));
  if (!rows.length) return null;
  rows.sort(olvAByAmount);
  return {
    id: "salary_unlinked", area: "expenses", sev: "mid", title: "مصاريف رواتب مش مربوطة بموظف",
    why: "المصروف تحت «رواتب وأجور» لازم يكون دفعة راتب أو سلفة على موظف، حتى ينخصم من حسابه. بدونها الموظف ما بيعرف إنه أخد، وممكن ينحسب مرتين.",
    fix: { label: "الرواتب", href: "payroll.html" },
    count: rows.length, amount: olvA2(rows.reduce((t, r) => t + r.amount, 0)), rows,
  };
}

// d = كل البيانات اللي جابتها الصفحة. بيرجّع { findings (الأخطر أول), score, areas: {area: {score, n}} }
function olvRunAudit(d) {
  const today = d.today;
  const itemsBySale = olvAuditItemsBySale(d.items);
  const supplierNames = new Map((d.suppliers || []).map((s) => [s.id, s.name]));
  const categoryNames = new Map((d.categories || []).map((c) => [c.id, c.name]));
  const salaryCategoryIds = new Set((d.categories || []).filter((c) => /رواتب|أجور|اجور/.test(c.name || "")).map((c) => c.id));
  const expensesById = new Map((d.linkedExpenses || d.expenses || []).map((e) => [e.id, e]));
  const linkedExpenseIds = new Set((d.invoices || []).map((i) => i.expense_id).filter(Boolean));
  const safe = (fn, args) => { try { return fn(args); } catch (e) { return null; } };
  const findings = [
    safe(olvAuditOpenTabs, { sales: d.sales, itemsBySale, today }),
    safe(olvAuditUnderpaid, { sales: d.sales, itemsBySale }),
    safe(olvAuditDupSales, { sales: d.sales, items: d.items }),
    safe(olvAuditSaleDates, { sales: d.sales }),
    safe(olvAuditDrawerDiffs, { closings: d.closings }),
    safe(olvAuditUnclosedDays, { sales: d.sales, closings: d.closings, today }),
    safe(olvAuditDupSupplierPayments, { payments: d.payments, supplierNames }),
    safe(olvAuditNegativeBalances, { balances: d.balances, supplierNames }),
    safe(olvAuditInvoiceTotals, { invoices: d.invoices, lines: d.lines, supplierNames }),
    safe(olvAuditInvoiceExpense, { invoices: d.invoices, expensesById, supplierNames }),
    safe(olvAuditDupInvoices, { invoices: d.invoices, supplierNames }),
    safe(olvAuditDateTypos, { invoices: d.invoices, expenses: d.expenses, supplierNames }),
    safe(olvAuditSalaryDouble, { expenses: d.expenses, salaryCategoryIds }),
    safe(olvAuditSalaryUnlinked, { expenses: d.expenses, salaryCategoryIds, advanceExpenseIds: new Set(d.advanceExpenseIds || []) }),
    safe(olvAuditDupExpenses, { expenses: d.expenses, linkedExpenseIds, categoryNames }),
    safe(olvAuditUncategorized, { expenses: d.expenses }),
    safe(olvAuditCostData, { ingredients: d.ingredients, recipeLinks: d.recipeLinks }),
  ].filter(Boolean);
  olvAuditAttachFixes(findings);
  const rank = { high: 0, mid: 1, low: 2 };
  findings.sort((a, b) => rank[a.sev] - rank[b.sev] || b.amount - a.amount);
  return { findings, ...olvAuditScore(findings) };
}

// ---------------------------------------------------------------
// التصحيح لكل حالة: شو الغلط بالضبط وشو الحل، وزر بيصلّح (act) لما التصليح آمن ومحدد،
// أو رابط للصفحة اللي بتنصلّح منها (href). act أنواعه:
//   del_supplier_tx {ids}  حذف دفعات مورّد مكررة (بتضل وحدة)
//   del_expense {ids}      حذف مصروف مكرر/يدوي
//   invoice_date {id, to}  تصحيح تاريخ فاتورة مشتريات (مع مصروفها وقيد المورّد وسطورها) بدالة بالسيرفر
//   expense_date {id, to}  تصحيح تاريخ مصروف
// ---------------------------------------------------------------

// التاريخ الصح المرجّح لتاريخ انكتب غلط: أول شي جرّب قلب اليوم والشهر (12/02 بدل 02/12)، وبعدها نفس اليوم
// والشهر بسنة الإدخال؛ اللي بيطلع قريب من يوم الإدخال (أسبوع) بنقترحه، وإلا يوم الإدخال نفسه
function olvASuggestDate(date, entered) {
  const d = olvADay(date), e = olvADay(entered);
  const [y, m, dd] = d.split("-");
  const valid = (s) => { const t = Date.parse(s + "T00:00:00Z"); return /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(t) && new Date(t).toISOString().slice(0, 10) === s; };
  const cands = [`${y}-${dd}-${m}`, `${e.slice(0, 4)}-${m}-${dd}`, `${e.slice(0, 4)}-${dd}-${m}`].filter((c) => c !== d && valid(c));
  let best = null;
  cands.forEach((c) => { const g = Math.abs(olvADaysBetween(c, e)); if (g <= 7 && (!best || g < best.g)) best = { c, g }; });
  return best ? best.c : e;
}

function olvAuditAttachFixes(findings) {
  const money = (n) => olvA2(n).toFixed(2);
  const fixers = {
    open_tabs: (r) => ({ text: "افتح الطاولة واقبض حقها، أو الغيها إذا الطلب ما انطلع", href: "tables.html" }),
    underpaid: (r) => ({ text: `ناقص ${money(r.amount)}. إذا في خصم ما انسجّل فهو السبب، وإلا الغِ البيعة وأعد تسجيلها بالمبلغ الصح`, href: "sales.html" }),
    dup_sales: (r) => ({ text: "إذا الزبون طلب مرة وحدة، الغِ النسخة الزايدة من المبيعات (بدها رمز المدير)", href: "sales.html" }),
    sale_dates: (r) => ({ text: "مش غلط مصاري، بس اليوم غلط. راجع إذا ساعة الجهاز مظبوطة", href: "sales.html" }),
    drawer_diffs: () => ({ text: "راجع العدّ ورصيد أول الوردية ومصاريف الدرج لهاد التقفيل.", href: "cash-register.html" }),
    unclosed_days: (r) => ({ text: r.none ? `اعمل تقفيل درج ليوم ${r.date}` : `في كاش ${money(r.amount)} بعد آخر تقفيل ليوم ${r.date}: اعمل تقفيل جديد`, href: "cash-register.html" }),
    dup_supplier_payments: () => ({ text: "قارن المراجع بالحركات عند المورّد، وعدّل بس الدفعة اللي تأكدت إنها تكررت.", href: "suppliers.html" }),
    negative_balances: () => ({ text: "راجع كشف المورّد لتتأكد إذا إلك رصيد عنده أو في قيد ناقص.", href: "suppliers.html" }),
    invoice_totals: (r) => ({ text: `الفرق ${money(r.amount)}: افتح الفاتورة وصحّح سطر أو الضريبة وارجع احفظها`, href: "purchase-invoices.html?edit=" + encodeURIComponent(r.ref || "") }),
    invoice_expense: (r) => ({ text: "افتح الفاتورة واحفظها من جديد بدون تغيير، وبيتصلّح مصروفها لحاله", href: "purchase-invoices.html?edit=" + encodeURIComponent(r.ref || "") }),
    dup_invoices: (r) => ({ text: "إذا وحدة منهم نسخة، الغيها من فواتير المشتريات (الإلغاء بيرجّع المخزون وبيشيل قيدها)", href: "purchase-invoices.html" }),
    date_typos: (r) => {
      const to = olvASuggestDate(r.date, r.entered || r.date);
      return { text: `غيّر التاريخ من ${r.date} لـ ${to}`, act: r.ref ? { kind: r.kind === "invoice" ? "invoice_date" : "expense_date", id: r.ref, to, label: "صحّح التاريخ لـ " + to } : null, href: r.kind === "invoice" ? "purchase-invoices.html" : "expenses.html" };
    },
    salary_double: () => ({ text: "قارن سند الدفع مع سجل راتب الموظف قبل تعديل المصروف.", href: "payroll.html" }),
    salary_unlinked: (r) => ({ text: "سجّله كسلفة على الموظف من صفحة الرواتب (سلفة جديدة)، أو كدفعة راتب. بعدها احذف المصروف اليدوي حتى ما ينعد مرتين", act: r.ref ? { kind: "del_expense", ids: [r.ref], label: "احذف المصروف (بعد ما تسجّله بالرواتب)" } : null, href: "payroll.html" }),
    dup_expenses: (r) => ({ text: "إذا انصرف مرة وحدة، احذف النسخة الزايدة", act: r.dupIds && r.dupIds.length ? { kind: "del_expense", ids: r.dupIds, label: r.dupIds.length > 1 ? `احذف ${r.dupIds.length} نسخ زايدة` : "احذف النسخة الزايدة" } : null, href: "expenses.html" }),
    uncategorized: (r) => ({ text: "حطله تصنيف من المصروفات، أو كبسة «اقترح تصنيفات» تحت", href: "expenses.html" }),
    cost_data: (r) => ({ text: /رصيدها/.test(r.sub || "") ? "اعمل جرد للمادة وصحّح رصيدها" : "حط سعر شراء للمادة حتى تنحسب تكلفة الأصناف", href: "inventory.html" }),
  };
  findings.forEach((f) => {
    const fx = fixers[f.id];
    if (!fx) return;
    f.rows.forEach((r) => { try { r.fix = fx(r); } catch (e) { /* التصحيح مساعدة بس */ } });
  });
}

// ---------------------------------------------------------------
// «تجاهل هالحالة» و«أنا صح، مش غلط»: المالك بيعلّم حالة إنها مش غلط أو بدّه يتجاهلها.
// كل حالة إلها مفتاح ثابت (نوع الفحص + رقم السجل، أو المورّد/اليوم/المبلغ إذا ما في سجل)،
// فلو تغيّر المبلغ أو صارت حالة جديدة بترجع تطلع. والقائمة محفوظة بالسيرفر (app_settings: audit_ignores).
// ignores = [{ k, t: "ignore"|"right", label, at }]
// 3 مرات «أنا صح» لنفس نوع الفحص = بينزّل أهميته درجة (تعلّم من المالك).
// ---------------------------------------------------------------
function olvAuditRowKey(fid, r) {
  if (r.ref) return `${fid}:${r.ref}`;
  if (r.dupIds && r.dupIds.length) return `${fid}:${r.dupIds.slice().sort().join(",")}`;
  return `${fid}:${[r.supplierId, r.date, r.label, olvA2(r.amount || 0)].filter((x) => x != null && x !== "").join("|")}`;
}
// مفتاح التنبيه الحي المخزّن بالإصدارات السابقة.
function olvAuditLegacyLiveKey(id, row) {
  if (id === "open_tabs") return "open_tab:" + row.ref;
  const scope = row.dupIds && row.dupIds.length ? row.dupIds.join(",") : (row.ref || row.supplierId || "") + "|" + (row.date || "") + "|" + olvA2(row.amount);
  return id + ":" + scope;
}
function olvAuditApplyIgnores(audit, ignores) {
  const list = Array.isArray(ignores) ? ignores : [];
  const hide = new Set(list.map((x) => x && x.k).filter(Boolean));
  const rightBy = {};
  list.forEach((x) => { if (x && x.t === "right") { const id = String(x.k).split(":")[0]; rightBy[id] = (rightBy[id] || 0) + 1; } });
  const down = { high: "mid", mid: "low", low: "low" };
  let hidden = 0;
  const findings = (audit.findings || []).map((f) => {
    const rows = (f.rows || []).map((r) => ({ ...r, key: olvAuditRowKey(f.id, r) }));
    const keep = rows.filter((r) => !hide.has(r.key) && !hide.has("live:" + olvAuditLegacyLiveKey(f.id, r)));
    hidden += rows.length - keep.length;
    if (!keep.length) return null;
    const learned = (rightBy[f.id] || 0) >= 3 ? rightBy[f.id] : 0;
    const originalSeverity = f.originalSeverity || f.sev;
    const out = { ...f, rows: keep, count: keep.length === rows.length ? f.count : keep.length, originalSeverity, sev: learned ? down[originalSeverity] : originalSeverity, learned };
    if (keep.length !== rows.length && f.amount) out.amount = olvA2(keep.reduce((t, r) => t + (Number(r.amount) || 0), 0));
    return out;
  }).filter(Boolean);
  const rank = { high: 0, mid: 1, low: 2 };
  findings.sort((a, b) => rank[a.sev] - rank[b.sev] || b.amount - a.amount);
  return { ...audit, findings, ...olvAuditScore(findings), hidden };
}

// الدرجة: 100 ناقص وزن كل ملاحظة حسب خطورتها (+ شوي حسب العدد)، ولكل قسم درجته
function olvAuditScore(findings) {
  // العدد بيزيد الوزن شوي (لحد 3) للمهم والمتوسط بس
  const pen = (f) => OLV_AUDIT_WEIGHT[f.sev] + (f.sev === "low" ? 0 : Math.min(3, Math.floor(Math.log2(Math.max(1, f.count)))));
  const areas = {};
  Object.keys(OLV_AUDIT_AREAS).forEach((k) => { areas[k] = { score: 100, n: 0 }; });
  let total = 100;
  (findings || []).forEach((f) => {
    const p = pen(f);
    total -= p;
    if (areas[f.area]) { areas[f.area].score -= p * 2; areas[f.area].n++; }
  });
  Object.values(areas).forEach((a) => { a.score = Math.max(0, Math.min(100, a.score)); });
  return { score: Math.max(0, Math.min(100, Math.round(total))), areas };
}

// ملخص مختصر للملاحظات يتبعت للذكاء الاصطناعي (بدون معرفات، أول 6 أسطر بكل ملاحظة)
function olvAuditBrief(findings) {
  return (findings || []).map((f) => ({
    id: f.id, area: OLV_AUDIT_AREAS[f.area] || f.area, sev: f.sev, title: f.title, count: f.count, amount: olvA2(f.amount), why: f.why,
    examples: (f.rows || []).slice(0, 6).map((r) => [r.label, r.sub, r.amount ? olvA2(r.amount) : null, r.fix && r.fix.text ? "التصحيح: " + r.fix.text : null].filter((x) => x != null && x !== "").join(" — ")),
  }));
}

// «حقائق الفترة» اللي بيجاوب منها المساعد الذكي. كل رقم هون محسوب بنفس دوال البرنامج المختبرة
// (olvSummarizeSales، olvExpensesPaid)، فالمساعد ما بيحسب ولا بيخترع: بيقرا ويشرح.
//  sum       : نتيجة olvSummarizeSales للفترة
//  expenses  : صفوف olvExpensesPaid (amount, expense_date, expense_categories.name)
//  items     : أصناف البيعات (product_name, qty, unit_price, addons_total, status)
//  prev      : {total, count} لنفس طول الفترة اللي قبلها
function olvAuditFacts({ from, to, sum, expenses, items, closings, balances, prev, audit }) {
  const r = olvA2;
  const days = olvADaysBetween(from, to) + 1;
  const byDay = new Map();
  const dayRow = (d) => byDay.get(d) || byDay.set(d, { date: d, sales: 0, orders: 0, expenses: 0 }).get(d);
  (sum.done || []).forEach((s) => { const e = dayRow(olvADay(s.entry_date)); e.sales += olvAPaid(s); e.orders++; });
  const byCat = new Map();
  let expTotal = 0;
  (expenses || []).forEach((e) => {
    const a = olvANum(e.amount);
    expTotal += a;
    dayRow(olvADay(e.expense_date)).expenses += a;
    const c = (e.expense_categories && e.expense_categories.name) || "بدون تصنيف";
    byCat.set(c, (byCat.get(c) || 0) + a);
  });
  const pay = { cash: 0, card: 0, delivery: 0 };
  (sum.done || []).forEach((s) => { pay.cash += olvANum(s.cash_amount); pay.card += olvANum(s.card_amount); pay.delivery += olvANum(s.delivery_amount); });
  const prod = new Map();
  (items || []).forEach((i) => {
    if (i.status === "voided" || i.status === "void") return;
    const e = prod.get(i.product_name) || { name: i.product_name, qty: 0, revenue: 0 };
    e.qty += olvANum(i.qty); e.revenue += olvANum(i.qty) * (olvANum(i.unit_price) + olvANum(i.addons_total));
    prod.set(i.product_name, e);
  });
  const prodList = [...prod.values()].sort((a, b) => b.revenue - a.revenue);
  const weekday = ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];
  const wd = new Map();
  [...byDay.values()].forEach((d) => {
    const n = weekday[new Date(d.date + "T12:00:00Z").getUTCDay()];
    const e = wd.get(n) || { day: n, days: 0, sales: 0 };
    e.days++; e.sales += d.sales; wd.set(n, e);
  });
  const diffs = (closings || []).map((c) => olvANum(c.difference));
  const debt = (balances || []).reduce((t, b) => t + Math.max(0, olvANum(b.balance)), 0);
  return {
    period: { from, to, days },
    sales: { total: r(sum.total), orders: sum.count, avg_order: r(sum.avg), voided_count: (sum.voided || []).length, voided_amount: r(sum.voidAmt),
      staff_orders: (sum.staffRows || []).length + (sum.mealRows || []).length, by_payment: { cash: r(pay.cash), card: r(pay.card), delivery: r(pay.delivery) } },
    previous_period: prev ? { sales_total: r(prev.total), orders: prev.count, change_pct: prev.total > 0 ? Math.round(((sum.total - prev.total) / prev.total) * 100) : null } : null,
    expenses_paid: { total: r(expTotal), by_category: [...byCat.entries()].map(([name, amount]) => ({ name, amount: r(amount) })).sort((a, b) => b.amount - a.amount) },
    net_cash: r(sum.total - expTotal),
    daily: [...byDay.values()].sort((a, b) => a.date.localeCompare(b.date)).map((d) => ({ date: d.date, sales: r(d.sales), orders: d.orders, expenses: r(d.expenses) })),
    weekdays: [...wd.values()].map((e) => ({ day: e.day, avg_sales: r(e.sales / e.days), days: e.days })),
    top_items: prodList.slice(0, 15).map((p) => ({ name: p.name, qty: r(p.qty), revenue: r(p.revenue) })),
    weakest_items: prodList.filter((p) => p.qty > 0).slice(-8).map((p) => ({ name: p.name, qty: r(p.qty), revenue: r(p.revenue) })),
    drawer: { closings: diffs.length, shortage_total: r(-diffs.filter((d) => d < 0).reduce((t, d) => t + d, 0)), excess_total: r(diffs.filter((d) => d > 0).reduce((t, d) => t + d, 0)) },
    supplier_debt_total: r(debt),
    audit: audit ? { score: audit.score, findings: olvAuditBrief(audit.findings) } : null,
  };
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = { olvRunAudit, olvAuditScore, olvAuditBrief, olvAuditFacts, olvABusinessDay, olvASuggestDate, olvAuditAttachFixes };
}
