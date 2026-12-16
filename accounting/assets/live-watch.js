// «عين الرفيق»: الرقابة الحيّة اللي بيعملها رفيق المدقق (audit-bot.js) وهو قاعد بزاوية الصفحة، بدون ما حدا يكبس عليه:
//   1) تنبيهات هلأ: عجز بالدرج، دفعة أو فاتورة أو مصروف انسجّل مرتين، تاريخ انكتب غلط، راتب منحسب مرتين،
//      مورّد دينه عليك عدّى الحد، طاولة مفتوحة من مبارح، يوم مبارح ما انقفل درجه، موظف بصمته مفتوحة من 12 ساعة وأكتر.
//   2) مزاج اليوم: مبيعات اليوم لهلأ مقابل نفس الوقت بآخر 4 أسابيع (نفس يوم الأسبوع).
//   3) ملخص الصبح (جملتين) وتذكير تقفيل الدرج بآخر الليل.
// الفحوصات نفسها هي فحوصات المدقق (audit-checks.js) على آخر 3 أيام بس، فالأرقام وحدة بالمكانين.
// الدوال اللي بتبلّش بـ olvLive وما بتلمس قاعدة البيانات نقية ومختبرة (tests/live-watch.test.mjs).
// قراءة بس: ولا كتابة لقاعدة البيانات هون. التصليح (إذا في) بيمشي من olvAuditApplyFix بعد كبسة المالك.

const OLV_LIVE_DEBT_LIMIT = 300;  // دين مورّد فوقه بننبّه (بيتغيّر من إعدادات الرفيق)
const OLV_LIVE_SHIFT_H = 12;      // بصمة دخول مفتوحة أكتر من هيك = غالباً نسي يبصم خروج
const OLV_LIVE_DAYS = 3;          // الفحص الحي على آخر كم يوم

const olvL2 = (v) => Math.round((Number(v) + Number.EPSILON) * 100) / 100;
const olvLMoney = (v) => olvL2(v).toFixed(2);
const olvLShift = (s, n) => { const t = new Date(s + "T12:00:00Z"); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
const olvLSaleTotal = (s) => (Number(s.cash_amount) || 0) + (Number(s.card_amount) || 0) + (Number(s.delivery_amount) || 0);
// دقيقة من بداية يوم العمل (يوم العمل بيبدأ 03:00 عمّان = 00:00 UTC، نفس entry_date)
const olvLMinuteOf = (day, iso) => Math.round((Date.parse(iso) - Date.parse(day + "T00:00:00Z")) / 60000);

// ---------------------------------------------------------------
// 1) التنبيهات
// ---------------------------------------------------------------
// d = { today, closings, salesYesterday, payments, invoices, expenses, balances, supplierNames(Map), categoryNames(Map),
//       salaryCategoryIds(Set), linkedExpenseIds(Set), openTabs, openShifts:[{id,name,since}], now(ms), debtLimit }
// بيرجّع [{ key, sev, area, title, text, href, fix }] الأهم أول. key ثابت لنفس الحالة حتى ما نعيد نفس التنبيه.
function olvLiveAlerts(d) {
  const today = d.today;
  const now = d.now || Date.now();
  const from = olvLShift(today, -(OLV_LIVE_DAYS - 1));
  const safe = (fn, args) => { try { return fn(args); } catch (e) { return null; } };
  const latest = new Map();
  for (const closing of d.closings || []) {
    const day = String(closing.closing_date);
    const previous = latest.get(day);
    if (day >= olvLShift(today, -1) && (!previous || Date.parse(closing.created_at) > Date.parse(previous.created_at))) latest.set(day, closing);
  }
  const findings = [
    safe(olvAuditDrawerDiffs, { closings: [...latest.values()], minDiff: 3 }),
    safe(olvAuditUnclosedDays, { sales: d.salesYesterday || [], closings: d.closings || [], today, minCash: 5 }),
    safe(olvAuditDupSupplierPayments, { payments: d.payments || [], supplierNames: d.supplierNames }),
    safe(olvAuditDupInvoices, { invoices: d.invoices || [], supplierNames: d.supplierNames }),
    safe(olvAuditDateTypos, { invoices: d.invoices || [], expenses: d.expenses || [], supplierNames: d.supplierNames }),
    safe(olvAuditSalaryDouble, { expenses: d.expenses || [], salaryCategoryIds: d.salaryCategoryIds || new Set() }),
    safe(olvAuditDupExpenses, { expenses: (d.expenses || []).filter((e) => String(e.expense_date) >= from), linkedExpenseIds: d.linkedExpenseIds, categoryNames: d.categoryNames }),
  ].filter(Boolean);
  olvAuditAttachFixes(findings);
  const out = [];
  findings.forEach((f) => f.rows.forEach((r) => {
    out.push({ key: olvAuditLegacyLiveKey(f.id, r), auditKey: olvAuditRowKey(f.id, r), sev: f.sev, area: f.area, title: f.title, text: `${f.title}: ${r.label}${r.sub ? " (" + r.sub + ")" : ""}`, label: r.label, sub: r.sub, amount: r.amount, href: (r.fix && r.fix.href) || (f.fix && f.fix.href) || "audit.html", fix: r.fix || null });
  }));

  // طاولات مفتوحة من أيام سابقة
  (d.openTabs || []).filter((s) => String(s.entry_date) < today && s.status !== "voided").forEach((s) => {
    const label = (s.order_no ? `طلب #${s.order_no}` : "طلب") + (s.table_number ? ` · طاولة ${s.table_number}` : "");
    out.push({ key: "open_tab:" + s.id, auditKey: "open_tabs:" + s.id, sev: "high", area: "sales", title: "طاولة مفتوحة من يوم سابق", text: `طاولة مفتوحة من ${s.entry_date}: ${label}. يمكن الأكل انطلع وما انقبض حقه`, label, sub: "مفتوحة من " + s.entry_date, amount: 0, href: "tables.html", fix: { text: "افتح الطاولة واقبض حقها، أو الغيها إذا الطلب ما انطلع", href: "tables.html" } });
  });

  // دين مورّد عدّى الحد (المفتاح بيتغيّر كل ما الدين زاد 100 كمان، فبننبّه مرة ثانية)
  const limit = Number(d.debtLimit) > 0 ? Number(d.debtLimit) : OLV_LIVE_DEBT_LIMIT;
  (d.balances || []).filter((b) => Number(b.balance) > limit).forEach((b) => {
    const name = (d.supplierNames && d.supplierNames.get(b.supplier_id)) || "مورّد";
    const bal = olvL2(b.balance);
    out.push({ key: "debt:" + b.supplier_id + ":" + Math.floor(bal / 100), sev: "mid", area: "suppliers", title: "دين مورّد عالي", text: `دينك لـ ${name} صار ${olvLMoney(bal)}، فوق الحد (${olvLMoney(limit)})`, label: name, sub: `عليك ${olvLMoney(bal)}`, amount: bal, href: "dhamam.html", fix: { text: "إذا بدك تسدّد منه، سجّل دفعة من الذمم. وإذا الرقم غلط، راجع فواتيره", href: "dhamam.html" } });
  });

  // بصمة دخول مفتوحة من زمان: غالباً نسي يبصم خروج
  (d.openShifts || []).forEach((s) => {
    const h = (now - Date.parse(s.since)) / 3600000;
    if (!(h >= OLV_LIVE_SHIFT_H)) return;
    out.push({ key: "shift:" + s.id, sev: "mid", area: "expenses", title: "بصمة خروج ناقصة", text: `${s.name} بصمته مفتوحة من ${Math.floor(h)} ساعة. غالباً نسي يبصم خروج`, label: s.name, sub: `داخل من ${Math.floor(h)} ساعة`, amount: 0, href: "attendance.html", fix: { text: "سكّر ورديته من صفحة الحضور بوقت خروجه الحقيقي", href: "attendance.html" } });
  });

  const rank = { high: 0, mid: 1, low: 2 };
  return out.sort((a, b) => rank[a.sev] - rank[b.sev] || (b.amount || 0) - (a.amount || 0));
}

// التنبيهات الجديدة بس (اللي ما انحكت قبل) + تنظيف المحفوظ الأقدم من 7 أيام
// «الموضوع» ثابت لنفس الشغلة: بنشيل التاريخ والعدّاد من آخر المفتاح (مثلاً cashier_voids:2026-12-09:5 → cashier_voids)
// حتى ما يرجع يحكي نفس الشي كل ما زاد إلغاء واحد أو كل يوم جديد.
const OLV_LIVE_SLOW = /^(low_stock|restock|runout|drawer|debt|stock_daily)\b/; // أشياء بطيئة: مرة كل 3 أيام بيكفي
const OLV_LIVE_DATED = /:\d{4}-\d{2}-\d{2}/;
function olvLiveTopic(key) { return String(key).replace(/:\d{4}-\d{2}-\d{2}/g, "").replace(/:\d+$/, ""); }
// مفتاح «تمام شفته» و«أنا صح»: بدون العدّاد (وبدون التاريخ للأشياء البطيئة)، فما بترجع لما يزيد الرقم
function olvLiveStable(key) { const t = olvLiveTopic(key); return OLV_LIVE_SLOW.test(t) ? t : String(key).replace(/:\d+$/, ""); }
// قديش لازم يستنى قبل ما يعيد نفس الموضوع بصوت
function olvLiveHold(key, sev) {
  const t = olvLiveTopic(key);
  if (OLV_LIVE_SLOW.test(t)) return 3 * 864e5;
  if (!OLV_LIVE_DATED.test(key)) return 7 * 864e5; // غلط محدّد (دفعة مكررة، تاريخ غلط...): مرة بالأسبوع
  return sev === "high" ? 3 * 3600e3 : 20 * 3600e3; // شي بيخص اليوم: مرة باليوم (والمهم كل 3 ساعات)
}
function olvLiveFresh(alerts, seen, now = Date.now()) {
  const keep = {};
  Object.keys(seen || {}).forEach((k) => { if (now - seen[k] < 7 * 864e5) keep[k] = seen[k]; });
  const fresh = alerts.filter((a) => { const at = keep[olvLiveTopic(a.key)] || keep[a.key]; return !at || now - at > olvLiveHold(a.key, a.sev); });
  return { fresh, seen: keep };
}

// ---------------------------------------------------------------
// 2) مزاج اليوم
// ---------------------------------------------------------------
// todaySales: مبيعات اليوم، past: { "YYYY-MM-DD": [[دقيقة, مبلغ], ...] } لنفس يوم الأسبوع بآخر 4 أسابيع، nowMin: الدقيقة هلأ من بداية يوم العمل.
// بيرجّع { total, usual, ratio, best, state, text }: state = record | great | good | normal | slow | early
function olvLiveDayMood({ today, todaySales, past, nowMin }) {
  const total = olvL2((todaySales || []).filter((s) => s.status !== "voided").reduce((t, s) => t + olvLSaleTotal(s), 0));
  const days = Object.values(past || {}).filter((pts) => pts && pts.length);
  const soFar = days.map((pts) => pts.reduce((t, [m, v]) => t + (m <= nowMin ? v : 0), 0));
  const full = days.map((pts) => pts.reduce((t, [, v]) => t + v, 0));
  const usual = soFar.length ? olvL2(soFar.reduce((a, b) => a + b, 0) / soFar.length) : 0;
  const best = full.length ? olvL2(Math.max(...full)) : 0;
  const ratio = usual > 0 ? total / usual : null;
  const pct = ratio == null ? 0 : Math.round((ratio - 1) * 100);
  let state = "normal", text = "";
  if (!days.length || usual < 15) { state = "early"; text = total > 0 ? `مبيعات اليوم لهلأ ${olvLMoney(total)}` : ""; }
  else if (best > 0 && total > best && days.length >= 2) { state = "record"; text = `أحسن يوم من شهر! بعنا ${olvLMoney(total)} وأعلى يوم شبهه كان ${olvLMoney(best)}`; }
  else if (ratio >= 1.25) { state = "great"; text = `اليوم ماشي ممتاز: ${olvLMoney(total)} لهلأ، أعلى من العادة بـ ${pct}%`; }
  else if (ratio >= 1.08) { state = "good"; text = `اليوم أحسن من العادة بـ ${pct}%: ${olvLMoney(total)} لهلأ`; }
  else if (ratio <= 0.7) { state = "slow"; text = `اليوم أهدى من العادة: ${olvLMoney(total)} لهلأ والعادة ${olvLMoney(usual)} لهالوقت`; }
  else { text = `اليوم طبيعي: ${olvLMoney(total)} لهلأ (العادة ${olvLMoney(usual)})`; }
  return { today, total, usual, ratio, best, state, text };
}

// نقاط يوم (لحفظها مختصرة): [[دقيقة, مبلغ]] مجمّعة كل 15 دقيقة
function olvLivePoints(day, sales) {
  const m = new Map();
  (sales || []).forEach((s) => {
    if (s.status === "voided") return;
    const v = olvLSaleTotal(s);
    if (!v) return;
    const min = Math.max(0, Math.min(1440, olvLMinuteOf(day, s.settled_at || s.created_at)));
    const b = Math.floor(min / 15) * 15;
    m.set(b, (m.get(b) || 0) + v);
  });
  return [...m.entries()].sort((a, b) => a[0] - b[0]).map(([k, v]) => [k, olvL2(v)]);
}

// ---------------------------------------------------------------
// 3) ملخص الصبح وتذكير المسا
// ---------------------------------------------------------------
// جملتين: مبارح كيف كان، وشو أهم شي اليوم
function olvLiveBrief({ yesterdayTotal, lastWeekTotal, alerts, dayName }) {
  const y = olvL2(yesterdayTotal || 0), w = olvL2(lastWeekTotal || 0);
  let first = `مبارح بعنا ${olvLMoney(y)}`;
  if (w > 0) {
    const p = Math.round((y / w - 1) * 100);
    first += p >= 3 ? `، أعلى بـ ${p}% من ${dayName || "نفس اليوم"} الماضي` : p <= -3 ? `، أقل بـ ${-p}% من ${dayName || "نفس اليوم"} الماضي` : `، تقريباً نفس ${dayName || "نفس اليوم"} الماضي`;
  }
  const high = (alerts || []).filter((a) => a.sev === "high");
  const second = high.length
    ? `أهم شي اليوم: ${high[0].text}${high.length > 1 ? ` (و${high.length - 1} كمان)` : ""}`
    : (alerts || []).length ? `في ${(alerts || []).length} ملاحظات صغيرة، اكبس عليّ وبفرجيك` : "وكل الأرقام مظبوطة، يومك سعيد!";
  return first + ". " + second;
}

// تذكير تقفيل الدرج: من 11 بالليل لـ 3 الصبح، إذا في كاش 20 وفوق بعد آخر تقفيل لليوم
function olvLiveCloseReminder({ ammanHour, todaySales, closings, today, minCash = 20 }) {
  if (!(ammanHour >= 23 || ammanHour < 3)) return null;
  const last = (closings || []).filter((c) => String(c.closing_date) === today).map((c) => Date.parse(c.created_at)).sort((a, b) => b - a)[0] || 0;
  const cash = olvL2((todaySales || []).filter((s) => s.status !== "voided" && !s.tab_open && Date.parse(s.settled_at || s.created_at) > last)
    .reduce((t, s) => t + (Number(s.cash_amount) || 0), 0));
  if (cash < minCash) return null;
  return { cash, text: last ? `في ${olvLMoney(cash)} كاش بعد آخر تقفيل. لا تنسى تقفل الدرج قبل ما تروّح` : `لسا ما انقفل الدرج اليوم وفيه ${olvLMoney(cash)} كاش. لا تنسى تقفله قبل ما تروّح` };
}

// ساعة عمّان هلأ (0-23)
function olvLiveAmmanHour(now = Date.now()) {
  return Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Amman", hour: "2-digit", hour12: false }).format(new Date(now))) % 24;
}

// ---------------------------------------------------------------
// الجلب (قراءة بس، كمية صغيرة: آخر 3 أيام)
// ---------------------------------------------------------------
const OLV_LIVE_SALE = "id, entry_date, created_at, settled_at, status, tab_open, cash_amount, card_amount, delivery_amount, order_no, table_number, discount_amount, created_by, voided_by";

async function olvLiveLoad(db, opts = {}) {
  const today = olvToday();
  const from = olvLShift(today, -(OLV_LIVE_DAYS - 1));
  const yday = olvLShift(today, -1);
  const ok = (r) => { if (r.error) throw r.error; return r.data || []; };
  const all = async (build) => ok(await olvFetchAll(build));
  const EXP = "id, expense_date, created_at, amount, category_id, description, payroll_payment_id, recurring_id";
  const INV = "id, supplier_id, invoice_no, invoice_date, created_at, total_amount, status, expense_id";
  const cache = opts.cache || {};
  const needRef = !cache.at || Date.now() - cache.at > 30 * 60e3;
  const [todaySales, salesYesterday, closings, payments, invoices, expenses, balances, openTabs, punches, suppliers, categories, profiles] = await Promise.all([
    all(() => db.from("sales_entries").select(OLV_LIVE_SALE).eq("entry_date", today).order("id")),
    all(() => db.from("sales_entries").select(OLV_LIVE_SALE).eq("entry_date", yday).order("id")),
    db.from("cash_closings").select("closing_date, created_at, expected_closing, actual_closing, difference").gte("closing_date", yday).limit(200).then(ok),
    db.from("supplier_transactions").select("id, supplier_id, amount, transaction_date, payment_method, invoice_id").eq("type", "payment").gte("transaction_date", from).limit(1000).then(ok),
    db.from("purchase_invoices").select(INV).gte("created_at", from + "T00:00:00Z").limit(1000).then(ok),
    db.from("expenses").select(EXP).gte("created_at", from + "T00:00:00Z").limit(1000).then(ok),
    db.from("supplier_balances").select("supplier_id, balance").limit(1000).then(ok),
    db.from("sales_entries").select(OLV_LIVE_SALE).eq("tab_open", true).neq("status", "voided").lt("entry_date", today).limit(200).then(ok),
    db.from("employee_punches").select("id, profile_id, punched_at").gte("punched_at", new Date(Date.now() - 40 * 3600e3).toISOString()).order("punched_at").limit(1000).then(ok),
    needRef ? db.from("suppliers").select("id, name").limit(2000).then(ok) : null,
    needRef ? db.from("expense_categories").select("id, name").limit(500).then(ok) : null,
    needRef ? db.from("profiles").select("id, full_name").limit(500).then(ok) : null,
  ]);
  if (needRef) Object.assign(cache, { at: Date.now(), suppliers, categories, profiles });
  const supplierNames = new Map((cache.suppliers || []).map((s) => [s.id, s.name]));
  const categoryNames = new Map((cache.categories || []).map((c) => [c.id, c.name]));
  const salaryCategoryIds = new Set((cache.categories || []).filter((c) => /رواتب|أجور|اجور/.test(c.name || "")).map((c) => c.id));
  const linkedExpenseIds = new Set(invoices.map((i) => i.expense_id).filter(Boolean));
  const names = new Map((cache.profiles || []).map((p) => [p.id, p.full_name || "موظف"]));
  // ورديات مفتوحة (بصمة دخول بدون خروج) من آخر 40 ساعة
  const openShifts = (typeof olvComputeShifts === "function" ? olvComputeShifts(punches) : [])
    .filter((s) => !s.clockOut).map((s) => ({ id: s.clockIn.id, name: names.get(s.profile_id) || "موظف", since: s.clockIn.punched_at }));
  return { today, todaySales, salesYesterday, closings, payments, invoices, expenses, balances, openTabs, openShifts, supplierNames, categoryNames, salaryCategoryIds, linkedExpenseIds, names, suppliers: cache.suppliers || [], cache };
}

// مبيعات نفس يوم الأسبوع بآخر 4 أسابيع (للمزاج)، مختصرة ومحفوظة لليوم كله
async function olvLiveBaseline(db, today) {
  const KEY = "olv_live_base_v1";
  try {
    const c = JSON.parse(localStorage.getItem(KEY) || "null");
    if (c && c.today === today) return c;
  } catch (_) { /* بنجيبها من جديد */ }
  const days = [7, 14, 21, 28].map((n) => olvLShift(today, -n));
  const yLast = olvLShift(today, -8); // نفس يوم مبارح بالأسبوع الماضي (لملخص الصبح)
  const r = await olvFetchAll(() => db.from("sales_entries").select("id, entry_date, created_at, settled_at, status, cash_amount, card_amount, delivery_amount").in("entry_date", [...days, yLast]).order("id"));
  if (r.error) throw r.error;
  const past = {};
  days.forEach((d) => { past[d] = olvLivePoints(d, (r.data || []).filter((s) => s.entry_date === d)); });
  const yTotal = olvL2((r.data || []).filter((s) => s.entry_date === yLast && s.status !== "voided").reduce((t, s) => t + olvLSaleTotal(s), 0));
  const out = { today, past, yesterdayLastWeekTotal: yTotal };
  try { localStorage.setItem(KEY, JSON.stringify(out)); } catch (_) { /* */ }
  return out;
}

// ---------------------------------------------------------------
// 4) الفحص وإنت بتكتب (فاتورة مشتريات / مصروف): قبل الحفظ
// ---------------------------------------------------------------
// تاريخ بعيد عن اليوم (أكتر من 20 يوم لورا) أو بالمستقبل: { gap, suggest, text } أو null
function olvGuardDate(date, today, maxDays = 20) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(date || ""))) return null;
  const gap = olvADaysBetween(date, today); // موجب = التاريخ قبل اليوم
  if (gap < -1) {
    const suggest = olvASuggestDate(date, today);
    return { gap, suggest, text: `التاريخ ${date} بالمستقبل (بعد ${-gap} يوم). ${suggest !== date ? "يمكن قصدك " + suggest + "؟" : "متأكد؟"}` };
  }
  if (gap > maxDays) {
    const suggest = olvASuggestDate(date, today);
    return { gap, suggest, text: `التاريخ ${date} قبل ${gap} يوم، فالمبلغ رح يروح على شهر ثاني. يمكن قصدك ${suggest}${suggest === today ? " (اليوم)" : ""}؟` };
  }
  return null;
}

// مصروف بنفس المبلغ بنفس اليوم (والوصف إذا مكتوب): أول واحد شبهه أو null
function olvGuardDupExpense(list, { amount, description }) {
  const a = olvL2(amount);
  if (!(a > 0)) return null;
  const desc = olvANorm(description);
  const same = (list || []).filter((e) => olvL2(e.amount) === a);
  if (!same.length) return null;
  const exact = desc ? same.find((e) => olvANorm(e.description) === desc) : null;
  const hit = exact || same[0];
  return { hit, exact: !!exact, text: `في مصروف ${exact ? "بنفس الوصف و" : ""}بنفس المبلغ (${olvLMoney(a)}) بنفس اليوم: «${String(hit.description || "بدون وصف").slice(0, 40)}». تأكد إنه مش مكرر` };
}

// فاتورة لنفس المورّد بنفس اليوم: بنفس الرقم = أكيد مكررة، بنفس المجموع = غالباً مكررة، غير هيك تنبيه خفيف
function olvGuardDupInvoice(list, { invoice_no, total }) {
  const rows = (list || []).filter((i) => i.status !== "voided");
  if (!rows.length) return null;
  const no = String(invoice_no || "").trim();
  const byNo = no ? rows.find((i) => String(i.invoice_no || "").trim() === no) : null;
  if (byNo) return { sev: "high", hit: byNo, text: `فاتورة رقم ${no} لنفس المورّد مسجّلة قبل (${olvLMoney(byNo.total_amount)}). لا تحفظها مرتين` };
  const t = olvL2(total);
  const byTotal = t > 0 ? rows.find((i) => olvL2(i.total_amount) === t) : null;
  if (byTotal) return { sev: "high", hit: byTotal, text: `في فاتورة لنفس المورّد بنفس اليوم وبنفس المجموع (${olvLMoney(t)})${byTotal.invoice_no ? " رقمها " + byTotal.invoice_no : ""}. غالباً نفسها` };
  return { sev: "mid", hit: rows[0], text: `في ${rows.length === 1 ? "فاتورة" : rows.length + " فواتير"} لنفس المورّد بنفس اليوم (${rows.map((i) => olvLMoney(i.total_amount)).join("، ")}). تأكد إنها مش نفسها` };
}

async function olvGuardLoadExpenses(db, date) {
  const r = await db.from("expenses").select("id, amount, description, category_id, expense_date").eq("expense_date", date).limit(500);
  if (r.error) throw r.error;
  return r.data || [];
}
async function olvGuardLoadInvoices(db, supplierId, date) {
  const r = await db.from("purchase_invoices").select("id, invoice_no, total_amount, status, invoice_date").eq("supplier_id", supplierId).eq("invoice_date", date).limit(100);
  if (r.error) throw r.error;
  return r.data || [];
}

// ---------------------------------------------------------------
// 5) أوامر بالكلام: «سجّل مصروف غاز 12 من الدرج» و«افتح الرواتب»
// ---------------------------------------------------------------
// بيفهم الأمر محلياً (بدون ذكاء اصطناعي ولا نت) وبيرجّع شو لازم ينعبّى. الرفيق بيعبّي الخانات بس، والحفظ بإيد المالك.
const olvLDigits = (s) => String(s || "").replace(/[٠-٩]/g, (d) => "٠١٢٣٤٥٦٧٨٩".indexOf(d)).replace(/[۰-۹]/g, (d) => "۰۱۲۳۴۵۶۷۸۹".indexOf(d)).replace(/٫/g, ".");
const OLV_LIVE_PAGES = [
  [/طلبيه|طلبيات/, "purchase-orders.html", "تجهيز طلبية"],
  [/سعر|اسعار/, "price-history.html", "تاريخ الأسعار"],
  [/رواتب|راتب|معاشات/, "payroll.html", "الرواتب"],
  [/ذمم|ذمه|ديون/, "dhamam.html", "الذمم"],
  [/فواتير المشتريات|فاتوره مشتريات|فواتير الشراء|مشتريات/, "purchase-invoices.html", "فواتير المشتريات"],
  [/موردين|مورد/, "suppliers.html", "الموردين"],
  [/مصروفات|مصاريف|مصروف/, "expenses.html", "المصروفات"],
  [/خزينه|الدرج|تقفيل/, "cash-register.html", "الخزينة"],
  [/مبيعات/, "sales.html", "المبيعات"],
  [/تقارير|تقرير/, "reports.html", "التقارير"],
  [/حضور|بصمات|بصمه|دوام/, "attendance.html", "الحضور"],
  [/مخزون|جرد|مواد/, "inventory.html", "المخزون"],
  [/طاولات/, "tables.html", "الطاولات"],
  [/مدقق|الفحص الكامل/, "audit.html", "المدقق الذكي"],
  [/الرئيسيه|الصفحه الرئيسيه|البيت/, "index.html", "الرئيسية"],
];
function olvParseNavCommand(text) {
  const t = olvANorm(text);
  if (/^(قفل|قفلي|قفللي|سكر|سكرلي|سكري)( |$)/.test(t) && /درج|خزنه|خزينه|الصندوق|كاش/.test(t)) return { href: "cash-register.html", name: "تقفيل الخزينة" };
  if (/^(جهز|جهزلي|حضر|حضرلي|اعمل|اعملي)( |$)/.test(t) && /طلبيه|طلبيات/.test(t)) return { href: "purchase-orders.html", name: "تجهيز طلبية" };
  if (!/^(افتح|افتحلي|وديني|روح|روحلي|خذني|خدني|فرجيني|ورجيني|اعرض)( |$)/.test(t)) return null;
  const hit = OLV_LIVE_PAGES.find(([re]) => re.test(t));
  return hit ? { href: hit[1], name: hit[2] } : null;
}
// كلمات بتدل على تصنيف (لما اسم التصنيف نفسه مش مكتوب)
const OLV_LIVE_CAT_HINTS = [
  [/غاز|كهربا|كهرباء|مياه|(^| )مي( |$)|انترنت|(^| )نت( |$)|فاتوره|اشتراك/, /فواتير|خدمات|كهرب/],
  [/راتب|اجره|يوميه|سلفه|معاش/, /رواتب|اجور/],
  [/ايجار|اجار/, /ايجار/],
  [/تنظيف|منظفات|كلور|صابون|محارم/, /تنظيف|نظافه/],
  [/صيانه|تصليح|صلح|فني|مكيف|سباك|كهربجي/, /صيانه/],
  [/توصيل|بنزين|سياره|تكسي|تاكسي|مواصلات/, /توصيل|مواصلات|نقل/],
  [/ثلج|خضره|خضار|لحمه|خبز|حليب|بضاعه|مواد/, /مشتريات|مخزون|بضاعه/],
];
// كلمة مع بادئاتها الشائعة (و، ل، ب، لل، ال) — حدود الكلمات بـ RegExp ما بتشتغل عالعربي، فمنقسّم على المسافات
const olvLStem = (w) => w.replace(/^(و|ف)?(لل|ال|ل|ب|ع)?/, "");
function olvLHas(tokens, set) { return tokens.some((w) => set.has(w) || set.has(olvLStem(w))); }
const OLV_LIVE_STOP = new Set(["سجل", "سجللي", "سجلي", "اكتب", "اكتبلي", "ضيف", "ضيفلي", "اضف", "حط", "حطلي", "بدي", "لو", "سمحت", "مصروف", "مصاريف", "دفعت", "صرفت", "اشتريت",
  "دينار", "دنانير", "ليره", "ليرات", "قرش", "jd", "jod", "اليوم", "مبارح", "امبارح", "امس", "اول", "قبل", "من", "ع", "على", "في", "الى", "عن", "مع", "و", "ب", "ل", "يا"]);
const OLV_LIVE_CREDIT = new Set(["ذمه", "اجل", "دين", "حساب", "عالحساب"]);
const OLV_LIVE_CASH = new Set(["برا", "بره", "بنك", "جيبي", "جيب", "تحويل", "بطاقه", "فيزا"]);
const OLV_LIVE_DRAWER = new Set(["درج", "الدرج", "كاش", "الكاش"]);
function olvParseExpenseCommand(text, { today, categories } = {}) {
  const t = olvANorm(olvLDigits(text)).replace(/[؟?!،,:؛]/g, " ").replace(/\s+/g, " ").trim();
  const tokens = t.split(" ").filter(Boolean);
  if (!olvLHas(tokens, new Set(["مصروف", "مصاريف", "دفعت", "صرفت", "اشتريت", "سجل", "سجللي", "اكتب", "ضيف", "اضف"]))) return null;
  const m = t.match(/(\d+(?:\.\d+)?)/);
  if (!m) return null;
  const amount = Number(m[1]);
  if (!(amount > 0)) return null;
  let date = today || null;
  if (today && /(^| )(اول|قبل) (مبارح|امبارح)/.test(t)) date = olvLShift(today, -2);
  else if (today && olvLHas(tokens, new Set(["مبارح", "امبارح", "امس"]))) date = olvLShift(today, -1);
  const pay = olvLHas(tokens, OLV_LIVE_CREDIT) ? "credit" : olvLHas(tokens, OLV_LIVE_CASH) ? "cash" : "drawer";
  // التصنيف: اسم التصنيف مكتوب، وإلا كلمة بتدل عليه
  const cats = (categories || []).map((c) => ({ ...c, n: olvANorm(c.name) }));
  let cat = cats.find((c) => c.n && t.includes(c.n)) || null;
  if (!cat) {
    for (const [hint, catRe] of OLV_LIVE_CAT_HINTS) {
      if (!hint.test(t)) continue;
      cat = cats.find((c) => catRe.test(c.n)) || null;
      if (cat) break;
    }
  }
  // الوصف: اللي بيضل بعد ما نشيل كلمات الأمر والمبلغ والتاريخ وطريقة الدفع
  const skip = (w) => /^\d/.test(w) || OLV_LIVE_STOP.has(w) || OLV_LIVE_STOP.has(olvLStem(w)) || OLV_LIVE_CREDIT.has(olvLStem(w)) || OLV_LIVE_CASH.has(olvLStem(w)) || OLV_LIVE_DRAWER.has(w) || OLV_LIVE_DRAWER.has(olvLStem(w));
  const description = tokens.filter((w) => !skip(w)).join(" ").slice(0, 120);
  return { amount: olvL2(amount), date, pay, categoryId: cat ? cat.id : null, categoryName: cat ? cat.name : null, description };
}

// تصنيفات المصروفات (لفهم أمر «سجّل مصروف»)
async function olvLiveCategories(db) {
  const r = await db.from("expense_categories").select("id, name").order("name").limit(500);
  if (r.error) throw r.error;
  return r.data || [];
}
