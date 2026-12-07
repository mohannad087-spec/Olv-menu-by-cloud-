// «الرفيق بيتعلّم وبيتوقّع»: الرفيق بيتعلّم لحاله شو الطبيعي عندكم (من أرقامكم الحقيقية) وبينبّه قبل ما المشكلة تصير:
//   - اليوم ماشي أضعف (أو أقوى) من العادة: من نمط الساعات لنفس يوم الأسبوع
//   - هدوء غريب: ما في ولا طلب من فترة، وعادةً بهالوقت في طلبات (الكاشير؟ النت؟)
//   - مادة غالباً قربت تخلص: من إيقاع شرائك إلها (كل كم يوم بتشتريها)
//   - الدرج غالباً رح يطلع ناقص: من آخر التقفيلات
//   - مصروف أكبر من العادة لنفس التصنيف
//   - بيصحّح حاله: بيحفظ توقّعاته وبيقارنها باللي صار فعلاً، وبيعدّل توقّعاته الجاية حسب غلطه
//   - بيتعلّم منك: كل ما تتجاهل نوع تنبيه، بيصير أصعب يطلّعه (حساسية أقل)
// كل الدوال olvPred* نقية ومختبرة (tests/bot-predict.test.mjs). الجلب (olvPredLoad*) قراءة بس، ولا إشي بينكتب على القاعدة.

const olvP2 = (v) => Math.round((Number(v) + Number.EPSILON) * 100) / 100;
const olvPMoney = (v) => olvP2(v).toFixed(2);
const olvPShift = (s, n) => { const t = new Date(s + "T12:00:00Z"); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
const olvPDiff = (a, b) => Math.round((Date.parse(a + "T12:00:00Z") - Date.parse(b + "T12:00:00Z")) / 864e5);
const olvPMedian = (arr) => { const a = arr.filter((x) => Number.isFinite(x)).sort((x, y) => x - y); if (!a.length) return null; const m = a.length >> 1; return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2; };
const olvPMean = (arr) => (arr.length ? arr.reduce((t, x) => t + x, 0) / arr.length : 0);
const OLV_PRED_DAYS = ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];
const olvPDayName = (d) => OLV_PRED_DAYS[new Date(d + "T12:00:00Z").getUTCDay()];
// ساعة اليوم التجاري (0 = 3 الفجر بعمّان) لنص مفهوم: «11 الصبح»
function olvPHourLabel(bh) {
  const h = (Number(bh) + 3) % 24, h12 = h % 12 || 12;
  return `${h12} ${h < 12 ? (h < 5 ? "بالليل" : "الصبح") : h < 17 ? "الظهر" : h < 19 ? "العصر" : "المسا"}`;
}

// أيام المرجع: نفس يوم الأسبوع بآخر 4 أسابيع (إذا أقل من 2، آخر 14 يوم) واللي إلها نمط ساعات
function olvPRefDays(days, today) {
  const ok = (x) => x && x.n > 0 && Array.isArray(x.h) && x.total > 0;
  let ref = [7, 14, 21, 28].map((n) => days[olvPShift(today, -n)]).filter(ok);
  if (ref.length < 2) ref = [...Array(14)].map((_, i) => days[olvPShift(today, -(i + 1))]).filter(ok);
  return ref;
}
// قديش انباع لحد دقيقة معيّنة من اليوم التجاري (من نمط الساعات)
function olvPCum(h, nowMin) {
  const H = Math.floor(nowMin / 60), part = (nowMin % 60) / 60;
  let t = 0;
  for (let i = 0; i < Math.min(H, 24); i++) t += Number(h[i]) || 0;
  if (H < 24) t += (Number(h[H]) || 0) * part;
  return t;
}

// ---------------------------------------------------------------
// الحساسية: كل ما تتجاهل نوع تنبيه بآخر 30 يوم، الحد بيكبر 15% (لحد 1.6 ضعف)
// ---------------------------------------------------------------
function olvPredSens(log, type, now = Date.now()) {
  const n = (log || []).filter((x) => x.type === type && now - x.at < 30 * 864e5).length;
  return Math.min(1.6, 1 + 0.15 * n);
}

// ---------------------------------------------------------------
// 1) وتيرة اليوم: «اليوم ماشي ينتهي حوالي X بدل Y المعتاد»
// ---------------------------------------------------------------
function olvPredPace({ days, today, nowMin, soFar, sens = 1, bias = 1 }) {
  if (!days || !(nowMin >= 6 * 60 && nowMin <= 19 * 60)) return null; // من 9 الصبح لـ 10 المسا بعمّان
  const ref = olvPRefDays(days, today);
  if (ref.length < 2) return null;
  const typRaw = olvPMean(ref.map((x) => x.total));
  const cumAvg = olvPMean(ref.map((x) => olvPCum(x.h, nowMin)));
  const frac = typRaw > 0 ? cumAvg / typRaw : 0;
  if (!(frac >= 0.25 && frac < 0.98)) return null; // بكّير كتير ع الحكم
  const typical = olvP2(typRaw * bias);
  // المتوقع = اللي انباع + الباقي المعتاد، معدّل بالجذر حسب وتيرة اليوم (جرّبناها على أرقامكم: أدق وأقل إنذارات غلط من القسمة)
  const ratio = Math.min(2, Math.max(0.3, cumAvg > 0 ? (Number(soFar) || 0) / cumAvg : 1));
  const expected = olvP2((Number(soFar) || 0) + (typRaw - cumAvg) * Math.sqrt(ratio));
  const pct = typical > 0 ? Math.round((expected / typical - 1) * 100) : 0;
  const out = { expected, typical, pct, frac: Math.round(frac * 100), soFar: olvP2(soFar), name: olvPDayName(today) };
  const lowCut = -Math.round(22 * sens), highCut = Math.round(25 * sens);
  if (pct <= lowCut) {
    out.alert = { key: `pace:${today}:low`, sev: "mid", area: "sales", title: "اليوم ماشي أضعف من العادة",
      text: `لحد هلأ ${olvPMoney(soFar)}. حسب نمط أيام ${out.name}، اليوم ماشي ينتهي حوالي ${olvPMoney(expected)} بدل ${olvPMoney(typical)} المعتاد (أقل بـ ${-pct}%). لسا في وقت: عرض سريع أو ستوري ع الإنستا بيفرق.`,
      label: `متوقع ${olvPMoney(expected)} بدل ${olvPMoney(typical)}`, sub: `أقل بـ ${-pct}% من أيام ${out.name}`, amount: olvP2(typical - expected), href: "sales.html",
      fix: { text: "جرّب عرض سريع للساعات الجاية، أو انشر ستوري عن صنف مميز", href: "sales.html" } };
  } else if (pct >= highCut) {
    out.alert = { key: `pace:${today}:high`, sev: "low", area: "sales", title: "اليوم ماشي أقوى من العادة",
      text: `اليوم ماشي قوي: متوقع ينتهي حوالي ${olvPMoney(expected)} بدل ${olvPMoney(typical)} (أعلى بـ ${pct}%). تأكد إنه البضاعة والموظفين بيكفّوا لآخر الليل.`,
      label: `متوقع ${olvPMoney(expected)}`, sub: `أعلى بـ ${pct}% من العادة`, amount: 0, href: "inventory.html",
      fix: { text: "شوف المواد اللي بتخلص بسرعة وجهّز احتياط", href: "inventory.html" } };
  }
  return out;
}

// ---------------------------------------------------------------
// 2) هدوء غريب: ما في ولا بيعة من فترة، وعادةً بهالساعة في طلبات كتير
// ---------------------------------------------------------------
function olvPredQuiet({ days, today, nowMin, lastSaleMin, soldToday, sens = 1 }) {
  if (!days || !soldToday || lastSaleMin == null) return null; // المحل لسا ما فتح
  const gap = nowMin - lastSaleMin;
  if (gap < Math.round(40 * sens)) return null;
  const ref = olvPRefDays(days, today);
  if (ref.length < 2) return null;
  const H = Math.floor(nowMin / 60);
  // معدل الطلبات بالساعة الحالية والساعة اللي قبلها
  const perHour = olvPMean(ref.map((x) => ((Number(x.c && x.c[H]) || 0) + (Number(x.c && x.c[H - 1]) || 0)) / 2));
  const expectedInGap = perHour * gap / 60;
  if (perHour < 5 || expectedInGap < 6 * sens) return null; // 6 طلبات متوقعة وما إجا ولا واحد = نادر جداً بالصدفة
  return { key: `quiet:${today}:${H}`, sev: "high", area: "sales", title: "هدوء غريب",
    text: `ما في ولا طلب من ${gap} دقيقة، وعادةً بهالوقت (${olvPHourLabel(H)}) في حوالي ${Math.round(perHour)} طلبات بالساعة. الكاشير شغّال؟ النت والطابعة تمام؟`,
    label: `ولا طلب من ${gap} دقيقة`, sub: `العادة ${Math.round(perHour)} بالساعة`, amount: 0, href: "pos.html",
    fix: { text: "افتح البيع السريع وتأكد إنه الطلبات عم تنحفظ، وشوف النت والطابعة", href: "pos.html" } };
}

// ---------------------------------------------------------------
// 3) إيقاع الشراء: «البطاطا بتشتريها كل 3 أيام، آخر مرة قبل 4 أيام»
// ---------------------------------------------------------------
function olvPredRestock({ buys, today, sens = 1 }) {
  const by = new Map();
  (buys || []).forEach((b) => {
    const k = b.ingredient_id || b.supply_id || String(b.item_name || "").trim();
    const d = String(b.created_at || "").slice(0, 10);
    if (!k || !d || d > today) return;
    const e = by.get(k) || { key: k, name: String(b.item_name || "").split("—")[0].trim() || "مادة", dates: new Set(), qty: [] };
    e.dates.add(d); e.qty.push(Number(b.quantity) || 0);
    by.set(k, e);
  });
  const rhythm = [];
  by.forEach((e) => {
    const ds = [...e.dates].sort();
    if (ds.length < 4) return; // بدنا 4 مرات شراء ع الأقل لنعرف الإيقاع
    const gaps = ds.slice(1).map((d, i) => olvPDiff(d, ds[i])).filter((g) => g > 0);
    const gap = olvPMedian(gaps);
    if (!gap || gap > 21) return;
    const since = olvPDiff(today, ds[ds.length - 1]);
    rhythm.push({ key: e.key, name: e.name, gap: Math.round(gap * 10) / 10, since, last: ds[ds.length - 1], times: ds.length, ratio: since / gap });
  });
  rhythm.sort((a, b) => b.ratio - a.ratio);
  // «قرّب»: مرق وقته (أو باقي يوم)، بس مش لدرجة إنك بطّلت تشتريه
  const due = rhythm.filter((r) => r.since >= Math.max(1, r.gap * sens - 1) && r.since <= r.gap * 2.5 + 2);
  const out = { rhythm, due };
  if (due.length) {
    const top = due.slice(0, 3);
    const line = (r) => `${r.name} (كل ${Math.round(r.gap)} أيام تقريباً، آخر مرة قبل ${r.since})`;
    out.alert = { key: `restock:${today}:${due.length}`, sev: "low", area: "cost", title: "مواد غالباً قربت تخلص",
      text: `حسب عادتك بالشراء: ${top.map(line).join("، ")}${due.length > 3 ? ` و${due.length - 3} كمان` : ""}. شيّك عليهم قبل ما يخلصوا.`,
      label: `${due.length} ${due.length === 1 ? "مادة" : "مواد"} وقت شرائها`, sub: top.map((r) => r.name).join("، "), amount: 0, href: "purchase-orders.html",
      fix: { text: "شيّك عالرف، وإذا ناقص جهّز طلبية", href: "purchase-orders.html" }, items: due };
  }
  return out;
}

// ---------------------------------------------------------------
// 4) الدرج: من آخر 10 تقفيلات، إذا أغلبها ناقص = غالباً الليلة كمان
// ---------------------------------------------------------------
function olvPredDrawer({ closings, today, nowMin, sens = 1 }) {
  const list = (closings || []).filter((c) => String(c.closing_date) < today && c.difference != null)
    .sort((a, b) => String(b.created_at || b.closing_date).localeCompare(String(a.created_at || a.closing_date))).slice(0, 10);
  if (list.length < 5) return null;
  const diffs = list.map((c) => Number(c.difference) || 0);
  const short = diffs.filter((x) => x < -1);
  const rate = short.length / list.length;
  const avgShort = short.length ? olvP2(olvPMean(short)) : 0;
  const out = { n: list.length, short: short.length, rate: Math.round(rate * 100), avgShort, avg: olvP2(olvPMean(diffs)) };
  const closedToday = (closings || []).some((c) => String(c.closing_date) === today);
  if (!closedToday && nowMin >= 12 * 60 && rate >= Math.min(0.9, 0.5 * sens) && avgShort <= -5 * sens) {
    out.alert = { key: `drawer:${today}`, sev: "mid", area: "cash", title: "الدرج غالباً رح يطلع ناقص",
      text: `آخر ${list.length} تقفيلات، ${short.length} منهم طلعوا ناقص (معدل النقص ${olvPMoney(-avgShort)}). لتمسكها قبل آخر الليل: عدّ الدرج هلأ نص الشفت وقارنه بالمتوقع، وتأكد إنه كل مصروف من الدرج مسجّل.`,
      label: `${short.length} من ${list.length} تقفيلات ناقص`, sub: `معدل النقص ${olvPMoney(-avgShort)}`, amount: olvP2(-avgShort), href: "cash-register.html",
      fix: { text: "عدّ الدرج نص الشفت، وسجّل أي مصروف طلع منه", href: "cash-register.html" } };
  }
  return out;
}

// ---------------------------------------------------------------
// 5) مصروف أكبر من العادة لنفس التصنيف (الرواتب والمتكرر برّا الحسبة)
// ---------------------------------------------------------------
function olvPredExpense({ hist, todayExp, today, catNames, sens = 1 }) {
  const skip = (e) => e.payroll_payment_id || e.recurring_id || /رواتب|أجور|اجور|إيجار|ايجار/.test((catNames && catNames.get(e.category_id)) || "");
  const daily = new Map(); // تصنيف ← يوم ← مجموع
  (hist || []).forEach((e) => {
    if (skip(e) || !e.category_id || String(e.expense_date) >= today) return;
    const m = daily.get(e.category_id) || new Map();
    m.set(e.expense_date, (m.get(e.expense_date) || 0) + (Number(e.amount) || 0));
    daily.set(e.category_id, m);
  });
  const now = new Map();
  (todayExp || []).forEach((e) => { if (skip(e) || !e.category_id || String(e.expense_date) !== today) return; now.set(e.category_id, (now.get(e.category_id) || 0) + (Number(e.amount) || 0)); });
  const out = [];
  now.forEach((amt, cat) => {
    const vals = [...((daily.get(cat) || new Map()).values())];
    if (vals.length < 4) return; // لسا ما تعلّمنا العادة
    const typ = olvPMedian(vals);
    const cut = Math.max(typ * 3 * sens, typ + 10 * sens);
    if (amt < cut) return;
    const name = (catNames && catNames.get(cat)) || "تصنيف";
    out.push({ key: `exp_spike:${today}:${cat}`, sev: "mid", area: "expense", title: "مصروف أكبر من العادة",
      text: `مصروف «${name}» اليوم ${olvPMoney(amt)}، وعادةً بيكون حوالي ${olvPMoney(typ)} باليوم. متأكد إنه الرقم صح؟ (ممكن صفر زيادة أو مكرر)`,
      label: `${name}: ${olvPMoney(amt)}`, sub: `العادة حوالي ${olvPMoney(typ)}`, amount: olvP2(amt - typ), href: "expenses.html",
      fix: { text: "راجع مصروفات اليوم بهالتصنيف وتأكد من الرقم", href: "expenses.html" } });
  });
  return out.sort((a, b) => b.amount - a.amount);
}

// ---------------------------------------------------------------
// 6) بيصحّح حاله: بيحفظ توقّعاته وبيقارنها بالحقيقة
//    model = { preds: { "YYYY-MM-DD": { fc, pace } }, bias, acc, n }
// ---------------------------------------------------------------
function olvPredRecord(model, date, kind, value) {
  const m = { preds: {}, ...(model || {}) };
  m.preds = { ...m.preds, [date]: { ...(m.preds[date] || {}), [kind]: olvP2(value) } };
  // بنخلّي آخر 45 يوم بس
  const keep = Object.keys(m.preds).sort().slice(-45);
  m.preds = Object.fromEntries(keep.map((k) => [k, m.preds[k]]));
  return m;
}
function olvPredLearn(model, { days, today }) {
  const m = { preds: {}, bias: 1, acc: null, n: 0, ...(model || {}) };
  const ratios = [], errs = [];
  Object.keys(m.preds).sort().filter((d) => d < today && d >= olvPShift(today, -21)).forEach((d) => {
    const act = days && days[d] && days[d].total;
    if (!(act > 0)) return;
    const p = m.preds[d];
    const base = p.fc > 0 ? p.fc : p.pace > 0 ? p.pace : 0;
    if (!base) return;
    ratios.push(act / base);
    // دقة التوقّع: أقرب توقّع عملناه لهاليوم (وتيرة اليوم أدق من توقّع امبارح)
    const best = p.pace > 0 ? p.pace : p.fc;
    errs.push(Math.abs(act - best) / act);
  });
  m.n = ratios.length;
  // التصحيح بيشتغل بعد 3 أيام ع الأقل، ومحصور (±25%) ليضل محترم
  m.bias = ratios.length >= 3 ? Math.round(Math.min(1.25, Math.max(0.8, olvPMedian(ratios))) * 100) / 100 : 1;
  m.acc = errs.length ? Math.max(0, Math.round(100 - olvPMean(errs) * 100)) : null;
  return m;
}

// ---------------------------------------------------------------
// 7) «شو تعلّمت عنكم»: ملخص الأنماط اللي الرفيق تعلّمها
// ---------------------------------------------------------------
function olvPredInsights({ days, today, rhythm, drawer, model }) {
  const lines = [];
  const list = [...Array(28)].map((_, i) => olvPShift(today, -(i + 1))).filter((d) => days && days[d] && days[d].n > 0);
  if (list.length >= 7) {
    const hours = Array(24).fill(0);
    list.forEach((d) => (days[d].h || []).forEach((v, i) => { hours[i] += Number(v) || 0; }));
    const peak = hours.map((v, i) => [v, i]).sort((a, b) => b[0] - a[0]).slice(0, 2).map(([, i]) => i).sort((a, b) => a - b);
    if (hours.some((v) => v > 0)) lines.push(`أقوى وقت عندكم: ${peak.map(olvPHourLabel).join(" و")}`);
    const byDay = {};
    list.forEach((d) => { const n = olvPDayName(d); (byDay[n] = byDay[n] || []).push(days[d].total); });
    const avgs = Object.entries(byDay).map(([n, v]) => [n, olvPMean(v)]).sort((a, b) => b[1] - a[1]);
    if (avgs.length >= 3) lines.push(`أقوى يوم: ${avgs[0][0]} (حوالي ${olvPMoney(avgs[0][1])})، وأهداه: ${avgs[avgs.length - 1][0]} (حوالي ${olvPMoney(avgs[avgs.length - 1][1])})`);
  }
  if (rhythm && rhythm.length) lines.push(`حفظت إيقاع شراء ${rhythm.length} ${rhythm.length === 1 ? "مادة" : "مواد"} (مثلاً ${rhythm.slice().sort((a, b) => b.times - a.times)[0].name} كل ${Math.round(rhythm.slice().sort((a, b) => b.times - a.times)[0].gap)} أيام)`);
  if (drawer) lines.push(drawer.short ? `الدرج: ${drawer.short} من آخر ${drawer.n} تقفيلات طلعوا ناقص (معدل ${olvPMoney(-drawer.avgShort)})` : `الدرج: آخر ${drawer.n} تقفيلات مضبوطة`);
  if (model && model.acc != null && model.n >= 3) lines.push(`دقة توقّعاتي آخر ${model.n} أيام: ${model.acc}%${model.bias !== 1 ? `، وصحّحت حالي ${model.bias > 1 ? "لفوق" : "لتحت"} ${Math.round(Math.abs(model.bias - 1) * 100)}%` : ""}`);
  else lines.push("لسا عم بتعلّم من توقّعاتي، بعد كم يوم بقلّك قديش دقيق.");
  return lines;
}

// ---------------------------------------------------------------
// الجلب (قراءة بس)
// ---------------------------------------------------------------
// المشتريات آخر 90 يوم (لإيقاع الشراء)، محفوظة لليوم
async function olvPredLoadBuys(db, today) {
  const KEY = "olv_pred_buys_v1";
  try { const c = JSON.parse(localStorage.getItem(KEY) || "null"); if (c && c.today === today) return c.buys; } catch (_) { /* */ }
  const r = await olvFetchAll(() => db.from("purchases").select("id, ingredient_id, supply_id, item_name, quantity, created_at").gte("created_at", olvPShift(today, -90) + "T00:00:00Z").order("id"));
  if (r.error) throw r.error;
  const buys = (r.data || []).map((b) => ({ ingredient_id: b.ingredient_id, supply_id: b.supply_id, item_name: b.item_name, quantity: b.quantity, created_at: String(b.created_at).slice(0, 10) }));
  try { localStorage.setItem(KEY, JSON.stringify({ today, buys })); } catch (_) { /* */ }
  return buys;
}
// تقفيلات الدرج آخر 30 يوم + مصروفات آخر 35 يوم (للعادة)
async function olvPredLoadHabits(db, today) {
  const KEY = "olv_pred_habits_v1";
  try { const c = JSON.parse(localStorage.getItem(KEY) || "null"); if (c && c.today === today) return c.h; } catch (_) { /* */ }
  const [cl, ex] = await Promise.all([
    db.from("cash_closings").select("closing_date, created_at, difference").gte("closing_date", olvPShift(today, -30)).lt("closing_date", today).limit(500),
    olvFetchAll(() => db.from("expenses").select("id, expense_date, amount, category_id, payroll_payment_id, recurring_id").gte("expense_date", olvPShift(today, -35)).lt("expense_date", today).order("id")),
  ]);
  for (const r of [cl, ex]) if (r.error) throw r.error;
  const h = { closings: cl.data || [], expenses: (ex.data || []).map((e) => ({ expense_date: e.expense_date, amount: e.amount, category_id: e.category_id, payroll_payment_id: e.payroll_payment_id, recurring_id: e.recurring_id })) };
  try { localStorage.setItem(KEY, JSON.stringify({ today, h })); } catch (_) { /* */ }
  return h;
}
