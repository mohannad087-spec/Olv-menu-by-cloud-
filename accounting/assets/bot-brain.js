// «عقل الرفيق» (الدفعة الثانية): حسابات نقية بيستعملها رفيق المدقق (audit-bot.js) فوق «العين الحيّة» (live-watch.js):
//   عين على الكاشير (إلغاءات وخصومات أكتر من العادة)، سعر مورّد غلي، مخزون تحت حد التنبيه، مهام اليوم،
//   تقرير الأسبوع، توقّع بكرا، أهداف المبيعات، أجوبة سريعة بدون نت (قديش بعنا، مين داخل، قديش علينا)،
//   أمر دفعة مورّد، تعلّم من «تمام، شفته»، ومظهر المناسبات (رمضان، العيد، الشتا، الصيف).
// كل الدوال اللي بتبلّش بـ olvBrain نقية ومختبرة (tests/bot-brain.test.mjs). الجلب (olvBrainLoad*) قراءة بس.

const olvB2 = (v) => Math.round((Number(v) + Number.EPSILON) * 100) / 100;
const olvBMoney = (v) => olvB2(v).toFixed(2);
const olvBShift = (s, n) => { const t = new Date(s + "T12:00:00Z"); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
const olvBTotal = (s) => (Number(s.cash_amount) || 0) + (Number(s.card_amount) || 0) + (Number(s.delivery_amount) || 0);
const OLV_BRAIN_DAYS = ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];
const olvBDayName = (d) => OLV_BRAIN_DAYS[new Date(d + "T12:00:00Z").getUTCDay()];

// ---------------------------------------------------------------
// أرقام كل يوم (مجمّعة): { "YYYY-MM-DD": { total, n, voids, voidAmt, disc } }
// ---------------------------------------------------------------
function olvBrainDayStats(sales) {
  const out = {};
  (sales || []).forEach((s) => {
    const d = String(s.entry_date || "").slice(0, 10);
    if (!d) return;
    const e = out[d] || (out[d] = { total: 0, n: 0, voids: 0, voidAmt: 0, disc: 0 });
    if (s.status === "voided") { e.voids++; e.voidAmt = olvB2(e.voidAmt + olvBTotal(s)); return; }
    e.total = olvB2(e.total + olvBTotal(s)); e.n++;
    e.disc = olvB2(e.disc + (Number(s.discount_amount) || 0));
    // نمط الساعات (للتوقّع): ساعة اليوم التجاري = ساعة UTC (اليوم بيبلّش 3 الفجر بعمّان = 00:00 UTC)
    if (s.created_at) {
      const hr = new Date(s.created_at).getUTCHours();
      if (!e.h) { e.h = Array(24).fill(0); e.c = Array(24).fill(0); }
      e.h[hr] = olvB2(e.h[hr] + olvBTotal(s)); e.c[hr]++;
    }
  });
  return out;
}
// نفس يوم الأسبوع بآخر 4 أسابيع (اللي إلها أرقام)
function olvBSameWeekday(days, day) {
  return [7, 14, 21, 28].map((n) => days[olvBShift(day, -n)]).filter((x) => x && (x.n > 0 || x.voids > 0));
}
const olvBAvg = (list, k) => (list.length ? list.reduce((t, x) => t + (Number(x[k]) || 0), 0) / list.length : 0);

// ---------------------------------------------------------------
// 1) عين على الكاشير: إلغاءات أو خصومات اليوم أكتر من العادة بكتير
// ---------------------------------------------------------------
function olvBrainCashier({ todaySales, days, today, names }) {
  const sales = todaySales || [];
  const voided = sales.filter((s) => s.status === "voided");
  const disc = olvB2(sales.filter((s) => s.status !== "voided").reduce((t, s) => t + (Number(s.discount_amount) || 0), 0));
  const past = olvBSameWeekday(days || {}, today);
  const uVoids = olvBAvg(past, "voids"), uDisc = olvBAvg(past, "disc");
  const top = (list, key) => {
    const m = new Map();
    list.forEach((s) => { const k = s[key] || "—"; m.set(k, (m.get(k) || 0) + 1); });
    const [id, n] = [...m.entries()].sort((a, b) => b[1] - a[1])[0] || [];
    return id && id !== "—" ? { name: (names && names.get(id)) || "حساب غير معروف", n } : null;
  };
  const out = [];
  if (voided.length >= 3 && voided.length >= 2 * uVoids + 1) {
    const t = top(voided, "voided_by") || top(voided, "created_by");
    out.push({ key: `cashier_voids:${today}:${voided.length}`, sev: "mid", area: "sales", title: "إلغاءات أكتر من العادة",
      text: `انلغى اليوم ${voided.length} طلبات (${olvBMoney(voided.reduce((s, x) => s + olvBTotal(x), 0))}) والعادة ${Math.round(uVoids)}${t ? `، أكترهم من حساب ${t.name} (${t.n})` : ""}`,
      label: `${voided.length} إلغاءات`, sub: `العادة ${Math.round(uVoids)} بنفس اليوم${t ? ` · أكترهم من ${t.name}` : ""}`, amount: olvB2(voided.reduce((s, x) => s + olvBTotal(x), 0)), href: "leakage.html",
      fix: { text: "راجع سبب كل إلغاء بصفحة الهدر والرقابة. إذا مش مقنع، اسأل الكاشير", href: "leakage.html" } });
  }
  if (disc >= 10 && disc >= 2 * uDisc + 5) {
    const t = top(sales.filter((s) => Number(s.discount_amount) > 0 && s.status !== "voided"), "created_by");
    out.push({ key: `cashier_disc:${today}:${Math.floor(disc / 10)}`, sev: "mid", area: "sales", title: "خصومات أكتر من العادة",
      text: `خصومات اليوم ${olvBMoney(disc)} والعادة ${olvBMoney(uDisc)}${t ? `، أكترها من حساب ${t.name}` : ""}`,
      label: `خصومات ${olvBMoney(disc)}`, sub: `العادة ${olvBMoney(uDisc)}${t ? ` · أكترها من ${t.name}` : ""}`, amount: disc, href: "leakage.html",
      fix: { text: "شوف مين عمل الخصومات وليش من صفحة الهدر والرقابة", href: "leakage.html" } });
  }
  return out;
}

// ---------------------------------------------------------------
// 2) سعر مورّد غلي: آخر شراء أغلى من اللي قبله بـ 10% وفوق، ومورّد ثاني كان أرخص
// ---------------------------------------------------------------
// recent: مشتريات آخر 3 أيام، history: مشتريات آخر 120 يوم لنفس المواد (فيها recent كمان)
function olvBrainPriceJumps({ recent, history, supplierNames, minPct = 10 }) {
  const key = (p) => (p.ingredient_id || p.supply_id) + "|" + String(p.unit || "");
  const byItem = new Map();
  (history || []).forEach((p) => { if (Number(p.unit_price) > 0) (byItem.get(key(p)) || byItem.set(key(p), []).get(key(p))).push(p); });
  byItem.forEach((l) => l.sort((a, b) => String(a.created_at).localeCompare(String(b.created_at))));
  const sup = (id) => (supplierNames && supplierNames.get(id)) || "مورّد";
  const out = [], seen = new Set();
  (recent || []).forEach((p) => {
    const k = key(p);
    if (seen.has(k) || !(Number(p.unit_price) > 0)) return;
    const list = (byItem.get(k) || []).filter((x) => String(x.created_at) < String(p.created_at) && x.id !== p.id);
    const prev = list[list.length - 1];
    if (!prev) return;
    const pct = Math.round((Number(p.unit_price) / Number(prev.unit_price) - 1) * 100);
    if (pct < minPct) return;
    seen.add(k);
    // أرخص سعر عند مورّد ثاني (آخر سعر لكل مورّد)
    const lastBy = new Map();
    list.forEach((x) => { if (x.supplier_id && x.supplier_id !== p.supplier_id) lastBy.set(x.supplier_id, x); });
    const cheaper = [...lastBy.values()].filter((x) => Number(x.unit_price) < Number(p.unit_price)).sort((a, b) => a.unit_price - b.unit_price)[0];
    const name = p.item_name || "مادة";
    out.push({ key: `price:${p.id}`, sev: pct >= 20 ? "mid" : "low", area: "suppliers", title: "سعر مورّد غلي",
      text: `${name} من ${sup(p.supplier_id)} صار ${olvBMoney(p.unit_price)} بدل ${olvBMoney(prev.unit_price)} (+${pct}%)${cheaper ? `. آخر مرة جبته من ${sup(cheaper.supplier_id)} بـ ${olvBMoney(cheaper.unit_price)}` : ""}`,
      label: `${name}: +${pct}%`, sub: `${olvBMoney(prev.unit_price)} ← ${olvBMoney(p.unit_price)} لكل ${p.unit || "وحدة"} · ${sup(p.supplier_id)}`, amount: olvB2((Number(p.unit_price) - Number(prev.unit_price)) * (Number(p.quantity) || 0)),
      href: "price-history.html", fix: { text: cheaper ? `فاوض ${sup(p.supplier_id)} أو جرّب ${sup(cheaper.supplier_id)} (كان أرخص)` : `اسأل ${sup(p.supplier_id)} عن سبب الزيادة، أو قارن بمورّد ثاني`, href: "price-history.html" } });
  });
  return out;
}

// ---------------------------------------------------------------
// 3) مخزون تحت حد التنبيه (من «حد التنبيه» بالمخزون)
// ---------------------------------------------------------------
function olvBrainLowStock({ items, today }) {
  const low = (items || []).filter((i) => Number(i.low_stock_threshold) > 0 && Number(i.current_stock) <= Number(i.low_stock_threshold))
    .sort((a, b) => (Number(a.current_stock) / Number(a.low_stock_threshold)) - (Number(b.current_stock) / Number(b.low_stock_threshold)));
  if (!low.length) return null;
  const names = low.slice(0, 3).map((i) => i.name).join("، ");
  return { key: `low_stock:${today}:${low.length}`, sev: "low", area: "cost", title: "مواد قربت تخلص",
    text: `${low.length === 1 ? "مادة" : low.length + " مواد"} تحت حد التنبيه: ${names}${low.length > 3 ? "…" : ""}. بدك أجهزلك طلبية؟`,
    label: `${low.length} مواد تحت الحد`, sub: names + (low.length > 3 ? "…" : ""), amount: 0, href: "purchase-orders.html",
    fix: { text: "جهّز طلبية من «تجهيز طلبية»، الناقص بيطلع فوق لحاله", href: "purchase-orders.html" }, items: low };
}

// ---------------------------------------------------------------
// 6) مهام اليوم: تلقائية (من الأرقام) + يدوية. التلقائية بتنشطب لحالها لما تخلص
// ---------------------------------------------------------------
function olvBrainTasks({ today, ammanHour, todaySales, closings, alerts, lowStock, manual }) {
  const tasks = [];
  const closedToday = (closings || []).some((c) => String(c.closing_date) === today);
  const cashSales = (todaySales || []).some((s) => s.status !== "voided" && Number(s.cash_amount) > 0);
  if (cashSales || closedToday) tasks.push({ id: "auto:close", text: "قفّل الدرج آخر الشفت", done: closedToday, href: "cash-register.html", auto: true });
  (alerts || []).filter((a) => a.sev === "high").slice(0, 3).forEach((a) => tasks.push({ id: "auto:" + a.key, text: a.title + ": " + a.label, done: false, href: a.href, auto: true }));
  if (lowStock) tasks.push({ id: "auto:order", text: `جهّز طلبية (${lowStock.items.length} مواد قربت تخلص)`, done: false, href: "purchase-orders.html", auto: true });
  (manual || []).forEach((m) => tasks.push({ id: m.id, text: m.text, done: !!m.done, auto: false }));
  return tasks;
}

// ---------------------------------------------------------------
// 7) تقرير الأسبوع (آخر 7 أيام كاملة قبل اليوم)
// ---------------------------------------------------------------
function olvBrainWeekly({ days, today, topItems, expenseByCat }) {
  const last = [...Array(7)].map((_, i) => olvBShift(today, -(i + 1)));
  const prev = [...Array(7)].map((_, i) => olvBShift(today, -(i + 8)));
  const sum = (list) => olvB2(list.reduce((t, d) => t + ((days[d] && days[d].total) || 0), 0));
  const total = sum(last), before = sum(prev);
  const withSales = last.filter((d) => days[d] && days[d].n > 0);
  if (!withSales.length) return null;
  const best = withSales.slice().sort((a, b) => days[b].total - days[a].total)[0];
  const worst = withSales.slice().sort((a, b) => days[a].total - days[b].total)[0];
  const pct = before > 0 ? Math.round((total / before - 1) * 100) : null;
  const exp = Object.entries(expenseByCat || {}).sort((a, b) => b[1] - a[1]);
  const expTotal = olvB2(exp.reduce((t, [, v]) => t + v, 0));
  const lines = [
    `المبيعات: ${olvBMoney(total)}${pct == null ? "" : pct >= 0 ? ` (أعلى بـ ${pct}% من الأسبوع اللي قبله)` : ` (أقل بـ ${-pct}% من الأسبوع اللي قبله)`}`,
    `أحسن يوم: ${olvBDayName(best)} ${best} (${olvBMoney(days[best].total)})، وأضعف يوم: ${olvBDayName(worst)} ${worst} (${olvBMoney(days[worst].total)})`,
  ];
  if (topItems && topItems.length) lines.push(`أكتر صنف جاب مصاري: ${topItems[0].name} (${olvBMoney(topItems[0].amount)})`);
  if (exp.length) lines.push(`المصروفات: ${olvBMoney(expTotal)}، أكبرها ${exp[0][0]} (${olvBMoney(exp[0][1])})`);
  let tip;
  if (pct != null && pct <= -10) tip = `المبيعات نزلت. جرّب عرض خفيف يوم ${olvBDayName(worst)} لأنه أضعف يوم.`;
  else if (expTotal > 0 && total > 0 && expTotal / total > 0.6) tip = `المصروفات ${Math.round(expTotal / total * 100)}% من المبيعات، راجع ${exp[0][0]} أول.`;
  else if (topItems && topItems.length > 1) tip = `${topItems[0].name} نجم الأسبوع، خلّيه دايماً متوفر وبمكان واضح بالمنيو.`;
  else tip = "أسبوع ثابت، كمّل هيك وقفّل الدرج كل يوم.";
  return { from: last[6], to: last[0], total, before, pct, best, worst, lines, tip };
}

// ---------------------------------------------------------------
// 8) توقّع بكرا: معدل نفس يوم الأسبوع بآخر 4 أسابيع، مقارنة بمعدل كل الأيام
// ---------------------------------------------------------------
function olvBrainForecast({ days, today, bias = 1 }) {
  const tom = olvBShift(today, 1);
  const same = [7, 14, 21, 28].map((n) => days[olvBShift(tom, -n)]).filter((x) => x && x.n > 0).map((x) => x.total);
  if (same.length < 2) return null;
  const all = [...Array(28)].map((_, i) => days[olvBShift(today, -(i + 1))]).filter((x) => x && x.n > 0).map((x) => x.total);
  const raw = same.reduce((a, b) => a + b, 0) / same.length;
  const avg = olvB2(raw * bias); // bias: تصحيح بيتعلّمه الرفيق من غلطه بالتوقّعات الماضية (bot-predict.js)
  const base = all.length ? all.reduce((a, b) => a + b, 0) / all.length : raw;
  const pct = base > 0 ? Math.round((raw / base - 1) * 100) : 0;
  const name = olvBDayName(tom);
  const text = pct >= 10 ? `بكرا ${name}، عادةً أعلى من باقي الأيام بـ ${pct}% (حوالي ${olvBMoney(avg)}). جهّز بضاعة وموظفين أكتر.`
    : pct <= -10 ? `بكرا ${name}، عادةً أهدى بـ ${-pct}% (حوالي ${olvBMoney(avg)}). خفّف التحضير.`
    : `بكرا ${name}، يوم عادي (حوالي ${olvBMoney(avg)}).`;
  return { day: tom, name, avg, raw: olvB2(raw), pct, text };
}

// ---------------------------------------------------------------
// 9) الأهداف: نسبة الوصول لهدف اليوم والشهر
// ---------------------------------------------------------------
function olvBrainGoals({ days, today, todayTotal, goals }) {
  const g = goals || {};
  const month = today.slice(0, 7);
  const monthTotal = olvB2(Object.entries(days || {}).filter(([d]) => d.startsWith(month) && d < today).reduce((t, [, x]) => t + x.total, 0) + (Number(todayTotal) || 0));
  const out = { monthTotal };
  if (Number(g.day) > 0) out.day = { target: Number(g.day), total: olvB2(todayTotal), pct: Math.min(999, Math.round((todayTotal / g.day) * 100)) };
  if (Number(g.month) > 0) out.month = { target: Number(g.month), total: monthTotal, pct: Math.min(999, Math.round((monthTotal / g.month) * 100)) };
  return out;
}

// ---------------------------------------------------------------
// 10) بيتعلّم: نوع تنبيه انكبس عليه «تمام، شفته» 3 مرات بآخر 14 يوم = ما بيحكيه بصوت (بس بيضل بالقائمة)
// ---------------------------------------------------------------
const olvBrainType = (key) => String(key || "").split(":")[0];
function olvBrainMuted(log, now = Date.now()) {
  const counts = {};
  (log || []).forEach((x) => { if (now - x.at < 14 * 864e5) counts[x.type] = (counts[x.type] || 0) + 1; });
  return new Set(Object.keys(counts).filter((t) => counts[t] >= 3));
}

// ---------------------------------------------------------------
// 11) المناسبات (من التقويم الهجري بالمتصفح): رمضان، عيد الفطر، عيد الأضحى، الشتا، الصيف
// ---------------------------------------------------------------
function olvBrainSeason(date) {
  const d = new Date((date || new Date().toISOString().slice(0, 10)) + "T12:00:00Z");
  try {
    const parts = new Intl.DateTimeFormat("en-u-ca-islamic-umalqura", { month: "numeric", day: "numeric", timeZone: "UTC" }).formatToParts(d);
    const hm = Number((parts.find((p) => p.type === "month") || {}).value);
    const hd = Number((parts.find((p) => p.type === "day") || {}).value);
    if (hm === 9) return "ramadan";
    if ((hm === 10 && hd <= 3) || (hm === 12 && hd >= 10 && hd <= 13)) return "eid";
  } catch (_) { /* متصفح بدون التقويم الهجري */ }
  const m = d.getUTCMonth() + 1, day = d.getUTCDate();
  if ((m === 12 && day >= 20) || (m === 1 && day <= 2)) return "winter";
  if (m >= 6 && m <= 8) return "summer";
  return null;
}

// ---------------------------------------------------------------
// 5) أجوبة سريعة وأوامر إضافية (بدون ذكاء اصطناعي)
// ---------------------------------------------------------------
// «سجّل دفعة 50 لنستليه» / «ادفع لنستليه 50 كليك»
function olvBrainParsePayment(text, suppliers) {
  const t = olvANorm(olvLDigits(text)).replace(/[؟?!،,]/g, " ").replace(/\s+/g, " ").trim();
  if (!/(^| )(دفعه|دفعة|ادفع|سدد|سددت|دفعت لل?|سجل دفعه)( |$)/.test(t) && !/(^| )(دفعه|سدد|ادفع)/.test(t)) return null;
  const m = t.match(/(\d+(?:\.\d+)?)/);
  if (!m) return null;
  const words = t.split(" ").map((w) => w.replace(/^(و|ف)?(لل|ل|ع|ال)/, ""));
  let best = null;
  (suppliers || []).forEach((s) => {
    const n = olvANorm(s.name);
    if (!n) return;
    const parts = n.split(" ").filter((w) => w.length >= 3);
    const hit = t.includes(n) ? 100 : parts.filter((p) => words.includes(p) || words.includes(p.replace(/^ال/, ""))).length;
    if (hit > 0 && (!best || hit > best.hit)) best = { s, hit };
  });
  if (!best) return null;
  const method = /بنك|تحويل/.test(t) ? "bank" : /كليك|click/.test(t) ? "click" : "cash";
  return { supplierId: best.s.id, supplierName: best.s.name, amount: olvB2(Number(m[1])), method };
}
// الصياغات الواضحة إلها جواب مباشر من دوال التقارير. السؤال المفتوح بيكمّل للمحادثة.
function olvBrainMetricQuestion(question, today, previousKind = null) {
  const text = olvANorm(question)
    .replace(/[٠-٩۰-۹]/g, (digit) => String(digit.charCodeAt(0) & 15))
    .replace(/[؟?!.,،؛]+/g, " ").replace(/\s+/g, " ").trim()
    .replace(/^و\s*(?=اليوم|مبارح|امس|البارح|هلا|لهلا|لهلق|اخر|هال|هذا|\d)/, "");
  const period = /(?:^|\s)(?:(?:في|عن|يوم)\s+)?(اليوم|هلا|لهلا|لهلق|مبارح|امس|البارح|اخر 7 ايام|هالاسبوع|هذا الاسبوع|هالشهر|هذا الشهر|\d{4}-\d{2}-\d{2})$/.exec(text);
  const phrase = (period ? text.slice(0, period.index) : text).replace(/^(?:قديش|كم|شو|ايش)(?:\s+|$)/, "").trim();
  let kind = null;
  if (/^(?:بعنا|المبيعات|مبيعات|اجمالي المبيعات|مجموع المبيعات|كانت المبيعات)$/.test(phrase)) kind = "sales";
  else if (/^(?:دفعنا|صرفنا|المصاريف|مصاريف|المصروفات|مصروفات|المصروف المدفوع|اجمالي المصروفات)$/.test(phrase)) kind = "expenses";
  else if (/^(?:عدد )?(?:الطلبات|طلبات|طلب|طلب انباع)$/.test(phrase)) kind = "orders";
  else if (/^(?:متوسط الفاتوره|معدل الفاتوره|متوسط الطلب)$/.test(phrase)) kind = "average";
  else if (/^(?:طرق الدفع|المبيعات حسب الدفع|تفصيل الدفع)$/.test(phrase)) kind = "payments";
  else if (!phrase && period) kind = previousKind;
  if (!kind) return null;
  let from = today, to = today;
  const value = period?.[1] || "";
  if (/^(مبارح|امس|البارح)$/.test(value)) from = to = olvBShift(today, -1);
  else if (/^(اخر 7 ايام|هالاسبوع|هذا الاسبوع)$/.test(value)) from = olvBShift(today, -6);
  else if (/^(هالشهر|هذا الشهر)$/.test(value)) from = today.slice(0, 8) + "01";
  else if (/^\d/.test(value)) {
    const date = olvAccountingDate(value);
    if (!date || date > today) return null;
    from = to = date;
  }
  return { kind, from, to };
}

async function olvBrainLoadMetric(db, { kind, from, to }, date) {
  const period = from === to ? from + (to === date ? " · لحد هلأ" : "") : `من ${from} إلى ${to}`;
  const jd = (n) => olvFormatMoney(n) + " د.أ";
  const query = `?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`;
  if (kind === "expenses") {
    const { data, error } = await olvExpensesPaid(db, "amount", from, to, { strict: true });
    if (error) throw error;
    const total = data.reduce((sum, row) => sum + Number(row.amount), 0);
    return { text: `المصروف المدفوع ${jd(total)}\n${period}`, href: "reports.html" + query, label: "افتح تقرير المصروفات" };
  }
  const { data, error } = await olvFetchAll(() => db.from("sales_entries")
    .select("status, cash_amount, card_amount, delivery_amount, order_type, notes")
    .gte("entry_date", from).lte("entry_date", to).order("id"));
  if (error) throw error;
  const { total, count, avg, done } = olvSummarizeSales(data || []);
  let answer = `المبيعات ${jd(total)} · ${count} طلب`;
  if (kind === "orders") answer = `عدد الطلبات ${count}`;
  if (kind === "average") answer = count ? `متوسط الفاتورة ${jd(avg)} من ${count} طلب` : "ما في طلبات مسجّلة لحساب المتوسط";
  if (kind === "payments") {
    const sum = (key) => done.reduce((n, sale) => n + Number(sale[key] || 0), 0);
    answer = `كاش ${jd(sum("cash_amount"))}\nبطاقة ${jd(sum("card_amount"))}\nتوصيل ${jd(sum("delivery_amount"))}`;
  }
  return { text: answer + "\n" + period, href: "sales.html" + query, label: "افتح المبيعات لنفس الفترة" };
}

// أسئلة جوابها جاهز بالأرقام اللي عند الرفيق: بيرجّع نص الجواب أو null
function olvBrainQuickAnswer(text, d) {
  const t = olvANorm(text);
  if (/مين (داخل|موجود|بالدوام|شغال|بيشتغل)|مين بصم/.test(t)) {
    const open = (d.openShifts || []).filter((s) => (Date.now() - Date.parse(s.since)) / 3600e3 < 16);
    if (!open.length) return "ما في حدا بصم دخول هلأ.";
    return "داخلين هلأ: " + open.map((s) => `${s.name} (من ${new Date(s.since).toLocaleTimeString("ar-JO-u-nu-latn", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Amman" })})`).join("، ");
  }
  if (/(قديش|كم) .*(علينا|ديون|ذمم|دين).*(مورد|الموردين)|(ديون|ذمم) الموردين/.test(t)) {
    const owe = (d.balances || []).filter((b) => Number(b.balance) > 0.004).sort((a, b) => b.balance - a.balance);
    const total = olvB2(owe.reduce((a, b) => a + Number(b.balance), 0));
    if (!owe.length) return "ما علينا ولا قرش للموردين.";
    const nm = (id) => (d.supplierNames && d.supplierNames.get(id)) || "مورّد";
    return `علينا للموردين ${olvBMoney(total)} ${owe.length === 1 ? "لمورّد واحد" : `لـ ${owe.length} موردين`}. ${owe.length === 1 ? "" : "أكبرهم: "}${owe.slice(0, 3).map((b) => `${nm(b.supplier_id)} ${olvBMoney(b.balance)}`).join("، ")}.`;
  }
  return null;
}

// ---------------------------------------------------------------
// الجلب (قراءة بس)
// ---------------------------------------------------------------
// أرقام آخر 35 يوم مجمّعة، محفوظة لليوم كله (الأيام الماضية ما بتتغيّر كتير)
async function olvBrainLoadDays(db, today) {
  const KEY = "olv_brain_days_v2";
  try { const c = JSON.parse(localStorage.getItem(KEY) || "null"); if (c && c.today === today) return c.days; } catch (_) { /* */ }
  const from = olvBShift(today, -35);
  const r = await olvFetchAll(() => db.from("sales_entries").select("id, entry_date, created_at, status, cash_amount, card_amount, delivery_amount, discount_amount").gte("entry_date", from).lt("entry_date", today).order("id"));
  if (r.error) throw r.error;
  const days = olvBrainDayStats(r.data || []);
  try { localStorage.setItem(KEY, JSON.stringify({ today, days })); } catch (_) { /* */ }
  return days;
}
async function olvBrainLoadPrices(db, today) {
  const from3 = olvBShift(today, -2) + "T00:00:00Z";
  const ok = (r) => { if (r.error) throw r.error; return r.data || []; };
  const COLS = "*";
  // بعد دمج مادتين: الكمية والسعر بوحدة المخزون الحالية (stock_factor) حتى ما يطلع تنبيه غلاء كاذب
  const conv = (p) => { const f = Number(p.stock_factor) || 1; return f === 1 ? p : { ...p, unit: p.stock_unit || p.unit, quantity: Number(p.quantity) * f, unit_price: Number(p.unit_price) / f }; };
  const recent = ok(await db.from("purchases").select(COLS).gte("created_at", from3).limit(500));
  const ids = [...new Set(recent.map((p) => p.ingredient_id).filter(Boolean))];
  const sids = [...new Set(recent.map((p) => p.supply_id).filter(Boolean))];
  const since = olvBShift(today, -120) + "T00:00:00Z";
  const [h1, h2] = await Promise.all([
    ids.length ? db.from("purchases").select(COLS).in("ingredient_id", ids.slice(0, 150)).gte("created_at", since).limit(3000).then(ok) : [],
    sids.length ? db.from("purchases").select(COLS).in("supply_id", sids.slice(0, 150)).gte("created_at", since).limit(3000).then(ok) : [],
  ]);
  return { recent: recent.map(conv), history: [...h1, ...h2].map(conv) };
}
async function olvBrainLoadStock(db) {
  const ok = (r) => { if (r.error) throw r.error; return r.data || []; };
  const [a, b] = await Promise.all([
    db.from("ingredients").select("id, name, unit, current_stock, low_stock_threshold").gt("low_stock_threshold", 0).limit(1000).then(ok),
    db.from("supplies").select("id, name, unit, current_stock, low_stock_threshold").gt("low_stock_threshold", 0).limit(1000).then(ok),
  ]);
  return [...a, ...b];
}
// لتقرير الأسبوع: أكتر الأصناف دخل + المصروفات حسب التصنيف (آخر 7 أيام)
async function olvBrainLoadWeek(db, today) {
  const from = olvBShift(today, -7), to = olvBShift(today, -1);
  const [items, exps] = await Promise.all([
    olvFetchAll(() => db.from("sale_items").select("product_name, qty, unit_price, addons_total, status").gte("created_at", from + "T00:00:00Z").lt("created_at", today + "T00:00:00Z").order("id")),
    olvExpensesPaid(db, "amount, expense_categories(name)", from, to),
  ]);
  for (const r of [items, exps]) if (r.error) throw r.error;
  const byName = new Map();
  (items.data || []).forEach((i) => { if (i.status === "voided" || i.status === "void") return; const v = (Number(i.qty) || 0) * ((Number(i.unit_price) || 0) + (Number(i.addons_total) || 0)); byName.set(i.product_name || "صنف", (byName.get(i.product_name || "صنف") || 0) + v); });
  const topItems = [...byName.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([name, amount]) => ({ name, amount: olvB2(amount) }));
  const expenseByCat = {};
  for (const expense of exps.data || []) {
    const category = expense.expense_categories?.name || "بدون تصنيف";
    expenseByCat[category] = (expenseByCat[category] || 0) + (Number(expense.amount) || 0);
  }
  for (const category of Object.keys(expenseByCat)) expenseByCat[category] = olvB2(expenseByCat[category]);
  return { topItems, expenseByCat };
}
