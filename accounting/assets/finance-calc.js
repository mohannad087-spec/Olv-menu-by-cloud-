// دوال حساب نقية (بدون شاشة ولا قاعدة بيانات) للمبيعات والمصروفات والرواتب.
// مفصولة عن الصفحات حتى نختبرها آلياً (tests/*.test.mjs) ويضل الحساب ثابت لما نعدّل التصميم.
// ما في هون أي تغيير بالسلوك: هاي نفس المعادلات اللي كانت جوّا sales.html / payroll.html / index.html.

// ---------------------------------------------------------------
// جلب كل الصفوف (الخادم بيقطع الرد عند 1000 صف مهما كان limit، فالتقارير الطويلة كانت تنقص أرقامها)
// ---------------------------------------------------------------

// build: دالة بترجّع استعلام جديد كل مرة (مع ترتيب ثابت .order("id") عشان الصفحات ما تتكرر ولا تضيع صفوف).
// بترجّع {data, error} زي supabase، وبتجمع الصفحات لحد ما تخلص.
async function olvFetchAll(build, pageSize = 1000, batch = 6) {
  // الصفحة الأولى لحالها (أغلب الاستعلامات أقل من 1000 صف)، وإذا طلعت مليانة منجيب الصفحات اللي بعدها
  // دفعات متوازية (6 مع بعض) بدل وحدة ورا وحدة: نفس الصفوف ونفس الترتيب، بس أسرع بكتير للشهر الكامل
  const first = await build().range(0, pageSize - 1);
  if (first.error) return { data: null, error: first.error };
  const out = [...(first.data || [])];
  if (!first.data || first.data.length < pageSize) return { data: out, error: null };
  for (let page = 1; ; page += batch) {
    const res = await Promise.all(Array.from({ length: batch }, (_, i) => {
      const from = (page + i) * pageSize;
      return build().range(from, from + pageSize - 1);
    }));
    for (const r of res) {
      if (r.error) return { data: null, error: r.error };
      out.push(...(r.data || []));
      if (!r.data || r.data.length < pageSize) return { data: out, error: null };
    }
  }
}

// ---------------------------------------------------------------
// المبيعات
// ---------------------------------------------------------------

// تاريخ صالح لرابط الفترة، مع التحقق من الأيام اللي التقويم برفضها.
function olvAccountingDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(value + "T00:00:00Z");
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value ? value : null;
}

function olvAccountingRange(params) {
  const from = olvAccountingDate(params.get("from"));
  const to = olvAccountingDate(params.get("to"));
  if (!from || !to || from > to || Date.parse(to) - Date.parse(from) > 366 * 864e5) return null;
  return { from, to };
}

// مجموع البيعة = كاش + بطاقة + توصيل
function olvSaleTotal(r) {
  return Number(r.cash_amount) + Number(r.card_amount) + Number(r.delivery_amount);
}

// طلب «على حساب موظف»: مبلغه صفر بالمبيعات، والذمة (بالتكلفة) مكتوبة بالملاحظات: «على حساب الموظف <اسم> — <مبلغ>»
const OLV_STAFF_RE = /على حساب الموظف\s+(.+?)\s+—\s+([\d.]+)/;
function olvStaffAcct(r) {
  if (olvSaleTotal(r) !== 0) return null;
  const m = OLV_STAFF_RE.exec(r.notes || "");
  return m ? { name: m[1], amount: Number(m[2]) } : null;
}

// وجبة موظف: بيعة صفرية بنوع «وجبة موظف»
function olvIsMeal(r) {
  return r.order_type === "وجبة موظف" && olvSaleTotal(r) === 0;
}

// ملخص مبيعات فترة: طلبات الموظفين (على الحساب + الوجبات) والملغية ما بتنعدّ بالعدد ولا بالمتوسط ولا بالمجموع
function olvSummarizeSales(rows) {
  const staffRows = rows.filter((r) => r.status !== "voided" && olvStaffAcct(r));
  const mealRows = rows.filter((r) => r.status !== "voided" && olvIsMeal(r));
  const done = rows.filter((r) => r.status !== "voided" && !olvStaffAcct(r) && !olvIsMeal(r));
  const voided = rows.filter((r) => r.status === "voided");
  const total = done.reduce((s, r) => s + olvSaleTotal(r), 0);
  return {
    staffRows, mealRows, done, voided,
    total,
    count: done.length,
    avg: done.length ? total / done.length : 0,
    voidAmt: voided.reduce((s, r) => s + olvSaleTotal(r), 0),
  };
}

// نسبة العمالة % و Prime cost % (تكلفة المواد + العمالة) من المبيعات. الهدف بالمطاعم: العمالة ~25-35%، والـ prime cost ≤ 60-65%.
// labor = مصروفات «رواتب وأجور» المدفوعة بالفترة. بدون مبيعات بترجع null.
function olvPrimeCost({ sales, cogs, labor }) {
  const s = Number(sales) || 0;
  if (s <= 0) return { laborPct: null, primePct: null, prime: (Number(cogs) || 0) + (Number(labor) || 0) };
  const prime = (Number(cogs) || 0) + (Number(labor) || 0);
  return { laborPct: ((Number(labor) || 0) / s) * 100, primePct: (prime / s) * 100, prime };
}

// ---------------------------------------------------------------
// تقارير الأرباح (reports.html) — حسابات نقية عليها اختبارات
// ---------------------------------------------------------------

// كميات وإيراد كل صنف من سطور البيع (تقرير تكلفة الطعام): بدون السطور الملغية ولا سطور الفواتير الملغية، والإيراد مع الإضافات.
// كل سطر معه حالة فاتورته: sales_entries: { status }. المبالغ قبل خصم الفاتورة.
function olvSoldByProduct(lines) {
  const byP = new Map();
  (lines || []).forEach((s) => {
    if (!s.product_id || s.status === "voided" || (s.sales_entries && s.sales_entries.status === "voided")) return;
    const o = byP.get(s.product_id) || { name: s.product_name, q: 0, rev: 0 };
    const q = Number(s.qty) || 0;
    o.q += q;
    o.rev += q * ((Number(s.unit_price) || 0) + (Number(s.addons_total) || 0));
    byP.set(s.product_id, o);
  });
  return byP;
}

// تكلفة وحدة كل صنف: منطق واحد لكل الشاشات والتقارير.
// اليدوية بتغلب؛ ولو صاحب المحل حدّد إنها «بدون تغليف» (cost_manual_has_pack=false) بينضاف التغليف مرة وحدة.
// المحسوبة = الوصفة (كمية × سعر المادة) + المستلزم المربوط (supply_qty × سعر وحدته) حسب معرّفه، مش اسمه.
// سعر ناقص ما بينحسب صفر بصمت: complete=false والأسماء بـ missing. صنف بدون وصفة ولا تكلفة يدوية مش بالخريطة.
function olvProductCosts({ products, lines, ingredients, supplies }) {
  const ing = new Map((ingredients || []).map((i) => [i.id, i]));
  const sup = new Map((supplies || []).map((s) => [s.id, s]));
  const byP = new Map();
  (lines || []).forEach((l) => { if (!byP.has(l.product_id)) byP.set(l.product_id, []); byP.get(l.product_id).push(l); });
  const out = new Map();
  (products || []).forEach((p) => {
    const man = Number(p.cost_manual) > 0 ? Number(p.cost_manual) : 0;
    const recipe = byP.get(p.id) || [];
    if (!man && !recipe.length) return;
    const missing = [];
    const price = (item, fallback) => {
      const u = Number((item || {}).unit_price) || 0;
      if (!(u > 0)) missing.push((item && item.name) || fallback);
      return u;
    };
    let pack = 0;
    if (p.cup_supply_id && (!man || p.cost_manual_has_pack === false)) {
      const qty = p.supply_qty == null ? 1 : Number(p.supply_qty);
      pack = qty * price(sup.get(p.cup_supply_id), "المستلزم");
    }
    const base = man || recipe.reduce((t, l) => t + (Number(l.quantity) || 0) * price(ing.get(l.ingredient_id), "مادة"), 0);
    out.set(p.id, { cost: base + pack, pack, complete: !missing.length, missing, hasRecipe: true,
      src: man ? "manual" : p.cost_source === "ai" ? "ai" : "recipe" });
  });
  return out;
}

// هامش كل صنف: الإيراد الحقيقي (سعر البيع وقت العملية + الإضافات) − تكلفة الوصفة التقديرية. الأصناف الملغاة فرادى بتنتجاهل.
// costById: Map(product_id -> {cost, complete?}) . صنف بدون وصفة تكلفته صفر وhasRecipe=false.
// complete=false يعني الوصفة فيها مادة بدون سعر (التكلفة ناقصة فالهامش أعلى من الحقيقي): ما بنعتبره صنف مكتمل البيانات.
function olvProfitability(sales, costById) {
  const byProduct = new Map();
  (sales || []).forEach((sale) => {
    (sale.sale_items || []).forEach((item) => {
      if (item.status === "voided" || !item.product_id) return;
      if (!byProduct.has(item.product_id)) byProduct.set(item.product_id, { name: item.product_name, qty: 0, revenue: 0 });
      const e = byProduct.get(item.product_id);
      e.qty += Number(item.qty);
      e.revenue += Number(item.qty) * (Number(item.unit_price) + Number(item.addons_total || 0));
    });
  });
  return [...byProduct.entries()].map(([id, e]) => {
    const info = costById.get(id);
    const cost = (info ? info.cost : 0) * e.qty;
    const margin = e.revenue - cost;
    return { name: e.name, qty: e.qty, revenue: e.revenue, cost, margin, marginPct: e.revenue > 0 ? (margin / e.revenue) * 100 : null, hasRecipe: !!info, complete: !!info && info.complete !== false };
  }).sort((a, b) => b.margin - a.margin);
}

// الربح التقديري = المبيعات − تكلفة المواد − المصروفات غير المخزنية (مشتريات المخزون ما بتنطرح مرتين).
// التكلفة المعروفة بس من الأصناف «المكتملة» (وصفة + أسعار كل المواد). غير المكتمل (بدون وصفة أو مادة بدون سعر)
// بياخد نفس نسبة التكلفة للمكتمل، وcovPct بيقول كم % من الإيراد بياناته مكتملة.
function olvEstimateProfit({ prof, totalSales, totalExpenses, stockBuys }) {
  const done = prof.filter((r) => r.complete);
  const cogsKnown = done.reduce((s, r) => s + r.cost, 0);
  const itemsRev = prof.reduce((s, r) => s + r.revenue, 0);
  const covRev = done.reduce((s, r) => s + r.revenue, 0);
  const covPct = itemsRev > 0 ? Math.round((covRev / itemsRev) * 100) : 0;
  const cogs = covRev > 0 ? cogsKnown * (itemsRev / covRev) : 0;
  return { cogs, covPct, itemsDone: done.length, itemsTotal: prof.length, est: totalSales - cogs - (totalExpenses - stockBuys) };
}

// حركة الدرج: مصروفات الكاش المسجلة «من الدرج». فواتير الشراء (invIds = مجموعة id المصروفات المرتبطة بفاتورة غير ملغاة) لحالها.
// exp = مصروفات الدرج الحقيقية، buy = مشتريات طلعت من الدرج، invAll = كل الفواتير الكاش
function olvDrawerSplit(rows, invIds) {
  let exp = 0, buy = 0, invAll = 0;
  (rows || []).forEach((r) => {
    const a = Number(r.amount) || 0;
    if (invIds.has(r.id)) { if (r.from_drawer) buy += a; else invAll += a; }
    else if (r.from_drawer) exp += a;
  });
  return { exp, buy, invAll, total: exp + buy };
}

// «صافي اليوم» = المبيعات − مصروفات الدرج بس (قرار المالك 2026-12-08).
// اللي اندفع من خارج الدرج (رواتب، موردين، فواتير) مصروف عادي بتاريخه وما بينزل من صافي اليوم.
function olvDayNet(totalSales, drawerExpenses) {
  return totalSales - drawerExpenses;
}

// مجموع الصفوف اللي طلعت من الدرج (from_drawer) من المصروفات المنحسبة
function olvDrawerTotal(rows) {
  return (rows || []).reduce((s, r) => s + (r.from_drawer ? Number(r.amount) || 0 : 0), 0);
}

// ---------------------------------------------------------------
// المصروفات المنحسبة فعلياً (قاعدة المالك 2026-11-16)
// ---------------------------------------------------------------

// يجمّع نتائج الاستعلامات (من olvExpensesPaid بـ auth-guard.js) بدون ما يلمس قاعدة البيانات:
//  cash        : مصروفات payment_type=cash غير مسدّدة بالفترة (بتاريخ المصروف)
//  settled     : مصروفات انسدّدت بالفترة (بتاريخ settled_at)
//  invoices    : فواتير الشراء غير النقدية المرتبطة بالمصروفات {expense_id, status, payment_type, paid_amount}
//  payments    : دفعات المورّدين اللاحقة {id, amount, transaction_date, description}
// القاعدة: الفاتورة الآجلة/الجزئية بتنحسب بس بقدر اللي اندفع (paid_amount) بتاريخ الفاتورة، والدفعات اللاحقة بتاريخ الدفعة.
function olvCombineExpensesPaid({ cash, settled, invoices, payments }) {
  const settledRows = (settled || []).map((r) => ({ ...r, expense_date: String(r.settled_at).slice(0, 10) }));
  const cashRows = (cash || []).map((r) => ({ ...r }));
  const paidAt = {};
  (invoices || []).forEach((x) => { paidAt[x.expense_id] = x.status === "voided" ? null : Number(x.paid_amount) || 0; });
  cashRows.forEach((r) => { if (r.id in paidAt && paidAt[r.id] !== null) r.amount = Math.min(Number(r.amount), paidAt[r.id]); });
  const extra = (payments || []).map((x) => ({
    id: "sp-" + x.id, amount: Number(x.amount), expense_date: x.transaction_date,
    description: x.description || "دفعة مورّد", expense_categories: { name: "مشتريات ومخزون" },
  }));
  return [...cashRows, ...settledRows, ...extra];
}

// ---------------------------------------------------------------
// الرواتب
// ---------------------------------------------------------------

// مكافأة يوم العطلة الأسبوعي المدفوع: 10 دنانير عن كل أسبوع خلص (جمعة). ما في خصم للغياب (قرار المالك 2026-11-07)
const OLV_WEEKLY_BONUS = 10;

// عدد أيام الجمعة بين تاريخين (شامل الطرفين، YYYY-MM-DD)
function olvCountFridays(from, to) {
  let n = 0;
  for (let d = new Date(from + "T00:00:00Z"), end = new Date(to + "T00:00:00Z"); d <= end; d = new Date(d.getTime() + 864e5)) {
    if (d.getUTCDay() === 5) n++;
  }
  return n;
}

// أسابيع المكافأة: من أول يوم دوام فعلي للموظف (أو بداية الفترة لو بعده) لآخر يوم مكتمل. بدون يوم دوام = صفر
function olvBonusWeeks(periodFrom, periodTo, firstWorkDay) {
  if (!firstWorkDay) return 0;
  const from = firstWorkDay > periodFrom ? firstWorkDay : periodFrom;
  return from <= periodTo ? olvCountFridays(from, periodTo) : 0;
}

// مكافأة أسبوعية لكل أسبوع لحاله (قرار المالك 2026-12-27): الجمعة بتنحسب إذا الموظف داوم يوم واحد على الأقل بالأسبوع (السبت-الجمعة)،
// بغض النظر عن موعد الدفعة أو انقسام الفترة. workedDays = Set تواريخ الدوام (YYYY-MM-DD) اللي بالفترة.
function olvBonusWeeksWorked(periodFrom, periodTo, workedDays) {
  const worked = workedDays instanceof Set ? workedDays : new Set(workedDays || []);
  let n = 0;
  for (let d = new Date(periodFrom + "T00:00:00Z"), end = new Date(periodTo + "T00:00:00Z"); d <= end; d = new Date(d.getTime() + 864e5)) {
    if (d.getUTCDay() !== 5) continue;
    for (let k = 0; k < 7; k++) {
      if (worked.has(new Date(d.getTime() - k * 864e5).toISOString().slice(0, 10))) { n++; break; }
    }
  }
  return n;
}

// المكافأة تنحسب بس لو الموظف اشتغل ساعات بالفترة
function olvWeeklyBonus(hours, weeks, perWeek = OLV_WEEKLY_BONUS) {
  return hours > 0 ? perWeek * weeks : 0;
}

// مجموع الساعات اللي فوق الحد اليومي (اختياري لكل موظف): بتضل ظاهرة بس ما بتنحسب مصاري
function olvCapCut(dayHours, cap) {
  if (!cap) return 0;
  return (dayHours || []).reduce((s, h) => s + (Number(h) > cap ? Number(h) - cap : 0), 0);
}
function olvCappedHours(totalHours, dayHours, cap) {
  return Math.max(0, totalHours - olvCapCut(dayHours, cap));
}

// تقريب لقرشين (بنقرّب كل رقم مالي مرة وحدة حتى ما يتراكم فرق القروش بين الصفحات والدفعات)
function olvRound2(v) {
  return Math.round((Number(v) + Number.EPSILON) * 100) / 100;
}

// تصحيح الساعات بعد الدفع: الدفعات من هالتاريخ وطالع بتتراجع تلقائياً مع البصمات الحالية.
// قبله انراجعت يدوي وفروقها متعوّضة ببنود «تسوية» (ما بنرجع نعدّها حتى ما تنحسب مرتين).
const OLV_RECON_FROM = "2026-11-13";

// بصمة انضافت/انعدلت/انحذفت بعد ما انحسبت الدفعة (مثال: خروج منسي انكتب بعد الدفع) بتغيّر ساعات الفترة المدفوعة.
// الفرق = ساعات البصمات الحالية بين أول دفعة بعد التاريخ وآخر يوم مدفوع − مجموع الساعات اللي انسجلت بالدفعات.
// بيتحسب تراكمياً: لما الفرق ينندفع بدفعة (hours_worked بتشمله) بيرجع صفر لحاله، فما في تسوية يدوية ولا حساب مرتين.
// pays: دفعات الموظف (paid_at, period_start, period_end, hours_worked) | days: [{ date, hours, status }] من attendance_daily
function olvReconcileHours({ pays, days, cap = null, fromPaid = OLV_RECON_FROM }) {
  const list = (pays || []).filter((p) => String(p.paid_at).slice(0, 10) >= fromPaid);
  if (!list.length) return { hours: 0, from: null, to: null };
  const day = (v) => String(v).slice(0, 10);
  const from = list.reduce((m, p) => (day(p.period_start) < m ? day(p.period_start) : m), day(list[0].period_start));
  const to = list.reduce((m, p) => (day(p.period_end) > m ? day(p.period_end) : m), day(list[0].period_end));
  const paid = list.reduce((t, p) => t + (Number(p.hours_worked) || 0), 0);
  const now = (days || []).reduce((t, d) => {
    const wd = day(d.date), h = Number(d.hours) || 0;
    return d.status === "ok" && wd >= from && wd <= to ? t + (cap && h > cap ? cap : h) : t;
  }, 0);
  const diff = olvRound2(now - paid);
  return { hours: Math.abs(diff) < 0.02 ? 0 : diff, from, to };
}

// صف الراتب: المكتسب = ساعات×أجر + تصحيح ساعات سابقة + مكافأة + تسويات (إضافات/خصومات HR)، والصافي = المكتسب + الباقي من دفعة سابقة − السلف.
// hourlyWage = null (ما إله أجر) بيعني الساعات ما بتنحسب مصاري. كل الأرقام مقرّبة لقرشين.
function olvPayrollRow({ hours, hourlyWage, weeks, adjTotal = 0, carry = 0, advancesTotal = 0, reconHours = 0 }) {
  const bonus = olvWeeklyBonus(hours, weeks);
  const w = hourlyWage != null ? hourlyWage : 0;
  const reconAmt = olvRound2(reconHours * w);
  const earned = olvRound2(olvRound2(hours * w) + reconAmt + bonus + adjTotal);
  return { bonus, reconAmt, earned, net: olvRound2(earned + carry - advancesTotal) };
}

// الباقي (له/عليه) بعد دفعة: الإجمالي المسجّل − السلف − المدفوع، مقرّب لقرشين
function olvPayrollCarry(p) {
  return Math.round((Number(p.gross_amount) - Number(p.advances_deducted) - Number(p.net_amount)) * 100) / 100;
}

// قسط السلفة المستحق من الدفعة الجاية: لو للسلفة قسط ثابت بنخصم القسط بس (أو الباقي لو أقل)، وإلا السلفة كاملة
function olvAdvanceDue(a) {
  const amt = Number(a && a.amount) || 0;
  const inst = Number(a && a.installment) || 0;
  if (inst > 0 && inst < amt) return olvRound2(inst);
  return olvRound2(amt);
}

// مبيعات مادة: كل سطر بيع لصنف اسمه فيه الكلمة المطلوبة (تاريخ، كمية، سعر، ربح) + مجاميع.
// rows = الطلبات الفعّالة وبكل طلب sale_items. السطر الملغى ما بينحسب. السعر = سعر الوحدة + الإضافات وقت البيع.
// الربح = مبلغ السطر − (تكلفة الوحدة من وصفة الصنف أو التكلفة اليدوية × الكمية)؛ costById نفس خريطة التقارير (cost, complete).
// صنف بلا وصفة ولا تكلفة: profit = null (مجهول)، وما بيدخل بمجموع الربح. complete=false = تكلفة ناقصة (مادة بالوصفة بدون سعر شراء).
function olvItemSaleLines(rows, query, costById) {
  const q = String(query || "").trim().toLowerCase();
  const lines = [];
  if (q) (rows || []).forEach((r) => (r.sale_items || []).forEach((it) => {
    if (it.status === "voided") return;
    const name = it.product_name || "—";
    if (!name.toLowerCase().includes(q)) return;
    const qty = Number(it.qty);
    const price = Number(it.unit_price) + Number(it.addons_total || 0);
    const total = olvRound2(price * qty);
    const info = costById && it.product_id != null ? costById.get(it.product_id) : null;
    lines.push({
      date: r.entry_date, at: r.created_at, orderId: r.id, orderNo: r.order_no, name, qty, price: olvRound2(price), total,
      profit: info ? olvRound2(total - info.cost * qty) : null, complete: !!info && info.complete !== false,
    });
  }));
  lines.sort((a, b) => String(b.at || b.date).localeCompare(String(a.at || a.date)));
  const known = lines.filter((l) => l.profit !== null);
  return {
    lines,
    qty: lines.reduce((s, l) => s + l.qty, 0),
    total: olvRound2(lines.reduce((s, l) => s + l.total, 0)),
    profit: olvRound2(known.reduce((s, l) => s + l.profit, 0)),
    knownCount: known.length,
    knownTotal: olvRound2(known.reduce((s, l) => s + l.total, 0)),
  };
}

// بداية الأسبوع (السبت) لتاريخ YYYY-MM-DD، بصيغة YYYY-MM-DD. الأسبوع سبت ← جمعة.
function olvWeekStart(ds) {
  const d = new Date(ds + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 1) % 7));
  return d.toISOString().slice(0, 10);
}

// مقارنة شهرية (أو أسبوعية بتمرير keyOf = olvWeekStart وقائمة بدايات الأسابيع) لمادة: بتجمّع أسطر olvItemSaleLines حسب الشهر (YYYY-MM). months = قائمة الأشهر بالترتيب القديم ← الجديد
// (الأشهر الفاضية بتطلع بصفر). كل شهر بيجي معه التغيّر % عن الشهر اللي قبله (null إذا ما في أساس للمقارنة).
// الربح بيحسب من الأسطر المعروفة التكلفة بس (knownTotal = مبيعاتها)، ونسبة الهامش = ربح ÷ knownTotal.
function olvItemMonthly(lines, months, keyOf = (d) => String(d).slice(0, 7)) {
  const by = new Map(months.map((m) => [m, { month: m, qty: 0, total: 0, profit: 0, knownCount: 0, knownTotal: 0, count: 0 }]));
  (lines || []).forEach((l) => {
    const e = by.get(keyOf(l.date));
    if (!e) return;
    e.qty += l.qty; e.total += l.total; e.count++;
    if (l.profit !== null) { e.profit += l.profit; e.knownCount++; e.knownTotal += l.total; }
  });
  const chg = (cur, prev) => (prev > 0 ? olvRound2(((cur - prev) / prev) * 100) : null);
  let prev = null;
  return months.map((m) => {
    const e = by.get(m);
    const out = {
      month: m, qty: e.qty, total: olvRound2(e.total), profit: olvRound2(e.profit), count: e.count,
      knownCount: e.knownCount, avgPrice: e.qty > 0 ? olvRound2(e.total / e.qty) : null,
      marginPct: e.knownTotal > 0 ? olvRound2((e.profit / e.knownTotal) * 100) : null,
      qtyChg: prev ? chg(e.qty, prev.qty) : null,
      totalChg: prev ? chg(e.total, prev.total) : null,
      profitChg: prev && prev.knownCount && e.knownCount ? chg(e.profit, prev.profit) : null,
    };
    prev = e;
    return out;
  });
}

// خصم التأخير (قرار المالك 2026-12-17): الدقائق من ساعة دوام الموظف نفسه بعد فترة السماح (late_min من attendance_report،
// بتبدأ تنحسب بس لو تعدّى السماح، وبتنعدّ كلها من ساعة الدوام)، والخصم = دقائق ÷ 60 × أجر ساعة هالموظف.
// تأخر أكتر من ساعتين غالباً يوم مجاز أو نسي يبصم دخول، فما بينخصم لحاله وبينعرض للمراجعة.
const OLV_LATE_MAX_MIN = 120;
// القانون بيسري من 2026-12-01 (قرار المالك، كان 17/12 وتعدّل)، وأي يوم قبله ما بينخصم عليه تأخير
const OLV_LATE_FROM = "2026-12-01";
// مهلة السماح (قرار المالك 2026-12-27): الخصم بس عن الدقائق اللي بعد أول 15 دقيقة، مش من بداية الشفت
const OLV_LATE_GRACE_MIN = 15;
function olvLateBillable(min) {
  return Math.max(0, (Number(min) || 0) - OLV_LATE_GRACE_MIN);
}
function olvLateDeduction(min, wage) {
  const m = olvLateBillable(min), w = Number(wage);
  if (!Number.isFinite(m) || !Number.isFinite(w) || m <= 0 || w <= 0) return 0;
  return olvRound2((m / 60) * w);
}
// rows: صفوف attendance_report لموظف واحد { work_date, late_min }؛ done: تواريخ انخصمت أصلاً (Set)
function olvLatePlan({ rows, wage, from, to, done = new Set(), maxMin = OLV_LATE_MAX_MIN, since = OLV_LATE_FROM }) {
  const items = [], review = [];
  if (since && from < since) from = since;
  (rows || []).forEach((r) => {
    const d = String(r.work_date).slice(0, 10), min = Math.floor(Number(r.late_min) || 0);
    if (min <= 0 || d < from || d > to || done.has(d)) return;
    if (min > maxMin) { review.push({ date: d, min }); return; }
    const amount = olvLateDeduction(min, wage);
    if (amount > 0) items.push({ date: d, min, bill: olvLateBillable(min), amount });
  });
  const byDate = (a, b) => a.date.localeCompare(b.date);
  items.sort(byDate); review.sort(byDate);
  return { items, review, total: olvRound2(items.reduce((t, i) => t + i.amount, 0)), minutes: items.reduce((t, i) => t + i.bill, 0) };
}

// كشف التأخير لموظف (للإرسال له): كل يوم تأخر فيه مع حالته. adjs = بنود الخصم المعتمدة (late_date, amount)، waived = Set أيام مسامحة،
// unpaidFrom = أول يوم لسا ما اندفع (الأيام الأقدم بدون خصم معتمد انحسبت بدفعة قبل التفعيل)
function olvLateStatement({ rows, wage, from, to, adjs = [], waived = new Set(), unpaidFrom = from, maxMin = OLV_LATE_MAX_MIN }) {
  const adjBy = new Map((adjs || []).map((a) => [String(a.late_date).slice(0, 10), a]));
  const list = [];
  (rows || []).forEach((r) => {
    const d = String(r.work_date).slice(0, 10), min = Math.floor(Number(r.late_min) || 0);
    if (min <= 0 || d < from || d > to) return;
    let status, amount = 0;
    if (adjBy.has(d)) { status = "deducted"; amount = olvRound2(Math.abs(Number(adjBy.get(d).amount))); }
    else if (waived.has(d)) status = "waived";
    else if (min > maxMin) status = "review";
    else if (d >= unpaidFrom) { status = "pending"; amount = olvLateDeduction(min, wage); }
    else status = "before";
    list.push({ date: d, min, status, amount, sched: r.sched_start || null, punch: r.first_punch || null });
  });
  list.sort((a, b) => a.date.localeCompare(b.date));
  const sum = (st) => olvRound2(list.filter((x) => x.status === st).reduce((t, x) => t + x.amount, 0));
  return { list, deducted: sum("deducted"), pending: sum("pending"), minutes: list.filter((x) => x.status === "deducted").reduce((t, x) => t + x.min, 0) };
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = {
    olvSaleTotal, olvStaffAcct, olvIsMeal, olvSummarizeSales, olvItemSaleLines, olvItemMonthly, olvWeekStart, olvDayNet, olvDrawerTotal, olvCombineExpensesPaid,
    OLV_WEEKLY_BONUS, olvCountFridays, olvBonusWeeks, olvWeeklyBonus, olvCapCut, olvCappedHours, olvPayrollRow, olvPayrollCarry, olvRound2, olvReconcileHours, OLV_RECON_FROM,
    olvProductCosts, olvSoldByProduct, olvProfitability, OLV_LATE_MAX_MIN, OLV_LATE_FROM, OLV_LATE_GRACE_MIN, olvLateBillable, olvBonusWeeksWorked, olvLateDeduction, olvLatePlan, olvLateStatement,
  };
}
