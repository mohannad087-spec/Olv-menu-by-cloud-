// «الرفيق أذكى» (بيحمّله audit-bot.js وقت الحاجة). قراءة بس: ما بيعدّل ولا شي بالقاعدة.
// 1) «ليش؟»: ليش مبيعات اليوم أقل/أكتر من العادة (عدد الطلبات ولا متوسط الطلب، أي أصناف، أي ساعات، أي حساب كاشير)
// 3) هندسة المنيو: نجوم (مطلوب + ربحه عالي)، أحصنة شغل (مطلوب + ربحه قليل: غلّيه)، ألغاز (ربحه عالي + قليل الطلب: روّجله)،
//    وأصناف ضعيفة (قليل الطلب + ربحه قليل). من التكلفة الحقيقية (الوصفة أو التكلفة اليدوية)
// 5) خطة الصبح: أهم 3 أشياء اليوم من كل اللي بيعرفه
// 6) متى بتخلص كل مادة: الرصيد الحالي ÷ الاستهلاك اليومي من الوصفات × البيع (آخر 14 يوم)
//    + تقرير مخزون يومي لأهم المواد (انصرف/انشرى/باقي/آخر جرد) وجرد سريع، وبيتعلّم من فروقات الجرد
// 9) كشف التلاعب: حسابات الكاشير مشتركة، فبيربط الإلغاءات وعجز الدرج والخصومات بمين كان بالدوام (البصمة)
//    وبيقارن: لما فلان موجود، قديش بتصير أكتر من لما مش موجود. مش اتهام: إشارة بتستاهل نظرة.
// الدوال النقية مختبرة بـ tests/bot-smart.test.mjs. الجلب عن طريق 3 دوال قراءة بالسيرفر (schema-bot-smart.sql).

const olvSMoney = (n) => (Math.round((Number(n) || 0) * 100) / 100).toFixed(2);
const olvSR = (n, d = 1) => Math.round((Number(n) || 0) * 10 ** d) / 10 ** d;
// ساعة العمل (بتبلّش 3 الفجر بعمّان = 0 UTC) → ساعة عمّان
const olvSHourLabel = (h) => { const a = (h + 3) % 24; const f = (x) => (x % 12 || 12); return `${f(a)}-${f(a + 1)}${a >= 12 && a < 24 ? " م" : " ص"}`; };

// ---------- 1) ليش؟ ----------
// today/past: { total, orders, hours:[24 مبلغ], items:{ name: {qty, rev} }, cashiers:{ name: total } } لحد نفس الساعة
function olvSmartWhy({ today, past, nowHour }) {
  if (!today || !past || !past.length) return null;
  const n = past.length;
  const avg = (f) => past.reduce((t, p) => t + (f(p) || 0), 0) / n;
  const usual = avg((p) => p.total), orders = avg((p) => p.orders);
  const diff = today.total - usual, pct = usual > 0 ? Math.round((diff / usual) * 100) : 0;
  const down = diff < 0;
  const out = { usual, total: today.total, diff, pct, down, lines: [], items: [], hours: [], cashiers: [] };
  if (usual < 10) { out.text = "لسا ما في أرقام كفاية لهالوقت من اليوم عشان أقارن."; return out; }
  if (Math.abs(pct) < 8) {
    out.normal = true;
    out.text = `اليوم طبيعي: ${olvSMoney(today.total)} لهلأ، والعادة ${olvSMoney(usual)} لهالوقت (${pct >= 0 ? "+" : ""}${pct}%).`;
    return out;
  }
  const ticketU = orders > 0 ? usual / orders : 0, ticketT = today.orders > 0 ? today.total / today.orders : 0;
  const effOrders = (today.orders - orders) * ticketU, effTicket = (ticketT - ticketU) * today.orders;
  const head = `مبيعات اليوم ${olvSMoney(today.total)} لهلأ، والعادة ${olvSMoney(usual)} لهالوقت (${pct > 0 ? "+" : ""}${pct}%).`;
  const ordersLine = `عدد الطلبات ${today.orders} والعادة ${Math.round(orders)}، ومتوسط الطلب ${olvSMoney(ticketT)} والعادة ${olvSMoney(ticketU)}.`;
  const why = Math.abs(effOrders) >= Math.abs(effTicket)
    ? (down ? "السبب الأكبر: إجا ناس أقل (طلبات أقل)." : "السبب الأكبر: إجا ناس أكتر (طلبات أكتر).")
    : (down ? "السبب الأكبر: الطلب الواحد صار أصغر (الناس بتطلب أقل أو أرخص)." : "السبب الأكبر: الطلب الواحد صار أكبر.");
  out.lines.push(head, why, ordersLine);
  // الأصناف
  const names = new Set([...Object.keys(today.items || {}), ...past.flatMap((p) => Object.keys(p.items || {}))]);
  const items = [...names].map((name) => {
    const uq = past.reduce((t, p) => t + ((p.items || {})[name] ? p.items[name].qty : 0), 0) / n;
    const ur = past.reduce((t, p) => t + ((p.items || {})[name] ? p.items[name].rev : 0), 0) / n;
    const t = (today.items || {})[name] || { qty: 0, rev: 0 };
    return { name, qty: t.qty, usualQty: uq, rev: t.rev, usualRev: ur, d: t.rev - ur };
  }).filter((x) => Math.abs(x.d) >= 2);
  items.sort((a, b) => (down ? a.d - b.d : b.d - a.d));
  out.items = items.slice(0, 4).filter((x) => (down ? x.d < 0 : x.d > 0));
  if (out.items.length) out.lines.push((down ? "أكتر أصناف نزلت: " : "أكتر أصناف طلعت: ") + out.items.map((x) => `${x.name} (${olvSR(x.qty, 0)} بدل ${olvSR(x.usualQty, 0)}، ${x.d > 0 ? "+" : ""}${olvSMoney(x.d)})`).join("، ") + ".");
  const gone = items.filter((x) => x.qty === 0 && x.usualQty >= 4).slice(0, 2);
  if (down && gone.length) out.lines.push(`ما انباع ولا ${gone.map((x) => x.name).join(" ولا ")} مع إنه العادة بينباع ${gone.map((x) => Math.round(x.usualQty)).join(" و")} لهالوقت: خلصت المادة؟ ولا مش ظاهر بالمنيو؟`);
  // الساعات (اللي خلصت بس)
  const hrs = [];
  for (let h = 0; h < Math.min(24, nowHour); h++) {
    const u = past.reduce((t, p) => t + ((p.hours || [])[h] || 0), 0) / n;
    const t = (today.hours || [])[h] || 0;
    if (u > 0 || t > 0) hrs.push({ h, label: olvSHourLabel(h), today: t, usual: u, d: t - u });
  }
  hrs.sort((a, b) => (down ? a.d - b.d : b.d - a.d));
  out.hours = hrs.slice(0, 2).filter((x) => (down ? x.d < -2 : x.d > 2));
  if (out.hours.length) out.lines.push((down ? "أهدى ساعات من العادة: " : "أقوى ساعات من العادة: ") + out.hours.map((x) => `${x.label} (${olvSMoney(x.today)} بدل ${olvSMoney(x.usual)})`).join("، ") + ".");
  // حسابات الكاشير
  const cn = new Set([...Object.keys(today.cashiers || {}), ...past.flatMap((p) => Object.keys(p.cashiers || {}))]);
  const cs = [...cn].map((name) => ({ name, today: (today.cashiers || {})[name] || 0, usual: past.reduce((t, p) => t + ((p.cashiers || {})[name] || 0), 0) / n }))
    .map((x) => ({ ...x, d: x.today - x.usual })).filter((x) => Math.abs(x.d) >= 5);
  cs.sort((a, b) => (down ? a.d - b.d : b.d - a.d));
  out.cashiers = cs.slice(0, 1).filter((x) => (down ? x.d < 0 : x.d > 0));
  if (out.cashiers.length) { const c = out.cashiers[0]; out.lines.push(`على حساب «${c.name}»: ${olvSMoney(c.today)} بدل ${olvSMoney(c.usual)} العادة.`); }
  out.text = out.lines.join("\n");
  return out;
}

// ---------- 3) هندسة المنيو ----------
// sales: [{product_id, product_name, qty, revenue}] (30 يوم)، costs: Map(id → {cost, complete})، prices: Map(id → سعر حالي)
function olvSmartMenu({ sales, costs, prices, names }) {
  const rows = [], noCost = [], suspect = [];
  (sales || []).forEach((s) => {
    const qty = Number(s.qty) || 0, rev = Number(s.revenue) || 0;
    if (qty <= 0 || !s.product_id) return;
    const c = costs && costs.get(s.product_id);
    const name = (names && names.get(s.product_id)) || s.product_name || "صنف";
    if (!c || !c.complete || !(c.cost > 0)) { noCost.push({ id: s.product_id, name, qty, rev }); return; }
    const unit = rev / qty, price = (prices && prices.get(s.product_id)) || unit;
    // تكلفة أعلى من السعر بمرة ونص: غالباً الوصفة أو سعر مادة غلط، فما بندخّلها بالتحليل
    if (c.cost > Math.max(price, unit) * 1.5) { suspect.push({ id: s.product_id, name, qty, price, cost: c.cost }); return; }
    rows.push({ id: s.product_id, name, qty, rev, unit, price, cost: c.cost, margin: unit - c.cost, fc: unit > 0 ? c.cost / unit : 1 });
  });
  const loss = rows.filter((r) => r.cost > r.price).sort((a, b) => (b.cost - b.price) * b.qty - (a.cost - a.price) * a.qty);
  if (rows.length < 4) return { rows, noCost, suspect, loss, stars: [], horses: [], puzzles: [], dogs: [], few: true };
  const totQ = rows.reduce((t, r) => t + r.qty, 0);
  const popLine = (totQ / rows.length) * 0.7; // قاعدة الـ 70% المعروفة بهندسة المنيو
  const avgM = rows.reduce((t, r) => t + r.margin * r.qty, 0) / totQ;
  rows.forEach((r) => {
    const pop = r.qty >= popLine, rich = r.margin >= avgM;
    r.cls = pop && rich ? "star" : pop ? "horse" : rich ? "puzzle" : "dog";
    if (r.cls === "horse" && r.fc > 0.35) {
      // سعر مقترح: تكلفة المواد 32% من السعر، بس ما بنزيد أكتر من 25% مرة وحدة.
      // بنقرّب لتحت لربع دينار (أسعار المحل) وإذا ما زبط لـ 5 قروش
      const target = Math.min(r.price * 1.25, r.cost / 0.32);
      let sug = Math.floor(target * 4 + 1e-9) / 4;
      if (r.price < 1 || sug < r.price + 0.25) sug = Math.floor(target * 20 + 1e-9) / 20;
      if (sug >= r.price + 0.05) { r.suggest = Math.round(sug * 100) / 100; r.gain = (r.suggest - r.price) * r.qty; }
    }
  });
  const by = (cls, key) => rows.filter((r) => r.cls === cls).sort((a, b) => b[key] - a[key]);
  return { rows, noCost, suspect, loss, popLine, avgMargin: avgM, stars: by("star", "rev"), horses: by("horse", "qty"),
    puzzles: by("puzzle", "margin").filter((r) => r.qty >= 5), dogs: by("dog", "qty").reverse() };
}
function olvSmartMenuText(m, max = 3) {
  if (!m) return "";
  if (m.few) return `لسا أقل من 4 أصناف إلها تكلفة كاملة (وصفة + أسعار المواد)، فما بقدر أحلّل المنيو. في ${m.noCost.length} صنف انباع بدون تكلفة: كمّل وصفاتهم من «بطاقة المادة».`;
  const L = [];
  const nm = (r) => `${r.name} (${Math.round(r.qty)} حبة، ربح الحبة ${olvSMoney(r.margin)})`;
  if (m.stars.length) L.push("⭐ نجوم (مطلوبة وربحها عالي، خلّيها زي ما هي): " + m.stars.slice(0, max).map(nm).join("، ") + ".");
  const hs = m.horses.filter((r) => r.suggest);
  if (hs.length) L.push("💰 مطلوبة بس ربحها قليل، غلّيها شوي: " + hs.slice(0, max).map((r) => `${r.name} من ${olvSMoney(r.price)} لـ ${olvSMoney(r.suggest)} (+${olvSMoney(r.gain)} بالشهر)`).join("، ") + ".");
  else if (m.horses.length) L.push("💰 مطلوبة بس ربحها أقل من المعدل: " + m.horses.slice(0, max).map(nm).join("، ") + ". جرّب تحطها بكومبو مع صنف ربحه عالي.");
  if (m.puzzles.length) L.push("📣 ربحها عالي بس قليلة الطلب، روّجلها (أول المنيو، الكاشير يقترحها): " + m.puzzles.slice(0, max).map(nm).join("، ") + ".");
  if (m.loss && m.loss.length) L.push("🚨 بتخسر فيها (تكلفتها أعلى من سعرها): " + m.loss.slice(0, max).map((r) => `${r.name} سعرها ${olvSMoney(r.price)} وتكلفتها ${olvSMoney(r.cost)}، انباع ${Math.round(r.qty)}`).join("، ") + ". غلّيها أو صغّر الكمية.");
  if (m.dogs.length) L.push("🔻 قليلة الطلب وربحها قليل، فكّر تشيلها أو تغيّر وصفتها: " + m.dogs.slice(0, max).map(nm).join("، ") + ".");
  if (m.suspect && m.suspect.length) L.push("⚠️ تكلفتها بالبرنامج أكبر من سعرها بكتير، غالباً الوصفة أو سعر مادة غلط (راجع «بطاقة المادة»): " + m.suspect.slice(0, max).map((r) => `${r.name} (${olvSMoney(r.cost)} مقابل ${olvSMoney(r.price)})`).join("، ") + ".");
  if (m.noCost.length) L.push(`في ${m.noCost.length} صنف انباع بدون تكلفة كاملة، ما دخلوا بالتحليل.`);
  return L.join("\n");
}

// ---------- 6) متى بتخلص كل مادة ----------
// ingredients: [{id,name,unit,current_stock}], recipes: [{product_id, ingredient_id, quantity}], sales: [{product_id, qty}] لآخر `days` يوم
function olvSmartRunout({ ingredients, recipes, sales, days = 14 }) {
  const sold = new Map();
  (sales || []).forEach((s) => sold.set(s.product_id, (sold.get(s.product_id) || 0) + (Number(s.qty) || 0)));
  const use = new Map();
  (recipes || []).forEach((r) => {
    const q = sold.get(r.product_id);
    if (!q) return;
    use.set(r.ingredient_id, (use.get(r.ingredient_id) || 0) + q * (Number(r.quantity) || 0));
  });
  const soon = [], negative = [];
  (ingredients || []).forEach((g) => {
    const per = (use.get(g.id) || 0) / days;
    if (!(per > 0)) return;
    const stock = Number(g.current_stock);
    if (!Number.isFinite(stock)) return;
    if (stock <= 0) { negative.push({ id: g.id, name: g.name, unit: g.unit, stock, perDay: per }); return; }
    const left = stock / per;
    if (left <= 7) soon.push({ id: g.id, name: g.name, unit: g.unit, stock, perDay: per, daysLeft: olvSR(left, 1) });
  });
  soon.sort((a, b) => a.daysLeft - b.daysLeft);
  negative.sort((a, b) => b.perDay - a.perDay);
  return { soon, negative };
}
function olvSmartRunoutText(r, max = 6) {
  if (!r) return "";
  const q = (x) => `${olvSR(x, x < 10 ? 1 : 0)}`;
  const L = [];
  if (r.soon.length) L.push("رح يخلصوا قريب (حسب البيع آخر أسبوعين):\n" + r.soon.slice(0, max).map((x) => `• ${x.name}: باقي ${q(x.stock)} ${x.unit || ""}، بيكفي ${x.daysLeft < 1 ? "أقل من يوم" : x.daysLeft + " يوم"}`).join("\n"));
  else L.push("ما في ولا مادة رح تخلص خلال أسبوع حسب الرصيد المسجّل.");
  if (r.negative.length) L.push(`و${r.negative.length} مادة رصيدها بالسالب أو صفر بالبرنامج وهي بتنباع (مثل ${r.negative.slice(0, 3).map((x) => x.name).join("، ")}): يعني ما انعملها جرد أو مشتريات ما انسجّلت. جردهم مرة وبصير التوقّع دقيق.`);
  return L.join("\n");
}

// ---------- 6ب) تقرير المخزون اليومي: أكتر المواد استهلاكاً، المبيع مقابل الموجود ----------
// البيع بيخصم من المخزون لحاله (record_sale حسب الوصفة)، والمشتريات بتزيد. الرفيق بيقارن الاستهلاك بالموجود،
// وبيطلب جرد سريع لأهم المواد كل يوم. من فروقات الجرد بيتعلّم: إذا المادة دايماً بتنقص أكتر من الوصفة (هدر أو وصفة ناقصة).
// counts: حركات الجرد [{item_id, delta, stock_after, created_at}] (delta = المعدود − اللي بالنظام)
function olvSmartStockDaily({ ingredients, recipes, sales7, salesY, buysY, counts, today, top = 12 }) {
  const usage = (sales) => {
    const sold = new Map(), out = new Map();
    (sales || []).forEach((s) => sold.set(s.product_id, (sold.get(s.product_id) || 0) + (Number(s.qty) || 0)));
    (recipes || []).forEach((r) => { const q = sold.get(r.product_id); if (q) out.set(r.ingredient_id, (out.get(r.ingredient_id) || 0) + q * (Number(r.quantity) || 0)); });
    return out;
  };
  const u7 = usage(sales7), uY = usage(salesY);
  const bought = new Map();
  (buysY || []).forEach((b) => { if (b.ingredient_id) bought.set(b.ingredient_id, (bought.get(b.ingredient_id) || 0) + (Number(b.quantity) || 0)); });
  const cBy = new Map();
  (counts || []).forEach((c) => { if (!cBy.has(c.item_id)) cBy.set(c.item_id, []); cBy.get(c.item_id).push(c); });
  cBy.forEach((l) => l.sort((a, b) => String(a.created_at).localeCompare(String(b.created_at))));
  const dayOf = (t) => String(t).slice(0, 10);
  const daysBetween = (a, b) => Math.max(0.5, (Date.parse(b) - Date.parse(a)) / 864e5);
  const items = (ingredients || []).map((g) => {
    const used7 = u7.get(g.id) || 0;
    if (!(used7 > 0)) return null;
    const perDay = used7 / 7, price = Number(g.unit_price) || 0, stock = Number(g.current_stock);
    const list = cBy.get(g.id) || [];
    // كل جرد: الناقص ÷ الاستهلاك المتوقع من الجرد اللي قبله (أو أسبوع إذا ما في قبله)
    const checks = list.map((c, i) => {
      const prev = list[i - 1];
      const theo = perDay * (prev ? daysBetween(prev.created_at, c.created_at) : 7);
      return { date: dayOf(c.created_at), delta: Number(c.delta) || 0, theo, pct: theo > 0 ? Math.round((-(Number(c.delta) || 0) / theo) * 100) : 0 };
    });
    const last = checks[checks.length - 1] || null;
    const recent = checks.filter((c) => c.date >= olvSDay(today, -30) && c.theo > 0);
    const drift = recent.length >= 2 ? Math.round(recent.reduce((t, c) => t + c.pct, 0) / recent.length) : null;
    return {
      id: g.id, name: g.name, unit: g.unit || "", perDay, usedY: uY.get(g.id) || 0, boughtY: bought.get(g.id) || 0,
      stock: Number.isFinite(stock) ? stock : null, value7: used7 * (price || 0), price,
      daysLeft: Number.isFinite(stock) && stock > 0 ? olvSR(stock / perDay, 1) : 0,
      bad: !Number.isFinite(stock) || stock < 0, lastCount: last, countedToday: !!last && last.date === today, drift,
    };
  }).filter(Boolean);
  items.sort((a, b) => (b.value7 - a.value7) || (b.perDay - a.perDay));
  const pick = items.slice(0, top);
  const due = pick.filter((x) => !x.countedToday);
  // أصناف بتنباع بس ما إلها وصفة: ما بتنخصم من المخزون أبداً
  const withRecipe = new Set((recipes || []).map((r) => r.product_id));
  const noRecipe = (sales7 || []).filter((s) => s.product_id && !withRecipe.has(s.product_id) && Number(s.qty) > 0)
    .sort((a, b) => Number(b.qty) - Number(a.qty)).map((s) => ({ name: s.product_name || "صنف", qty: Number(s.qty) }));
  return { today, items: pick, due, noRecipe, countKeys: pick.map((x) => "ingredient:" + x.id) };
}
function olvSmartStockText(r) {
  if (!r || !r.items.length) return "ما لقيت مواد إلها وصفات انباعت آخر أسبوع، فما بقدر أعمل تقرير مخزون. حطّ وصفات للأصناف من «بطاقة المادة».";
  const q = (x) => olvSR(x, Math.abs(x) < 10 ? 2 : 0);
  const L = [`تقرير المخزون (أهم ${r.items.length} مواد بتنصرف عنا):`];
  r.items.forEach((x) => {
    let t = `• ${x.name}: انصرف مبارح ${q(x.usedY)} ${x.unit}${x.boughtY ? `، وانشرى ${q(x.boughtY)}` : ""}. `;
    if (x.bad) t += `بالنظام ${x.stock == null ? "؟" : q(x.stock)}: سالب، يعني لازم ينعدّ.`;
    else t += `باقي ${q(x.stock)} ${x.unit} = ${x.daysLeft < 1 ? "أقل من يوم" : x.daysLeft + " يوم"}.`;
    if (x.lastCount) {
      const d = x.lastCount.delta;
      t += x.countedToday ? ` انعدّ اليوم: ${Math.abs(d) < 1e-6 ? "مطابق" : (d < 0 ? "ناقص " : "زايد ") + q(Math.abs(d))}.`
        : ` آخر جرد ${x.lastCount.date.slice(5).split("-").reverse().join("/")}${Math.abs(x.lastCount.pct) >= 5 ? ` (${x.lastCount.pct > 0 ? "ناقص" : "زايد"} ${Math.abs(x.lastCount.pct)}% من المبيع)` : " (مطابق تقريباً)"}.`;
    }
    if (x.drift != null && Math.abs(x.drift) >= 10) t += x.drift > 0 ? ` ⚠️ بالعادة بتنقص ${x.drift}% أكتر من الوصفة: يا في هدر، يا الوصفة أقل من الحقيقة.` : ` الوصفة غالباً أكبر من الحقيقة بـ ${-x.drift}%.`;
    L.push(t);
  });
  if (r.noRecipe.length) L.push(`⚠️ في ${r.noRecipe.length} صنف انباع آخر أسبوع بدون وصفة، فما بينخصم من المخزون: ${r.noRecipe.slice(0, 4).map((x) => `${x.name} (${Math.round(x.qty)})`).join("، ")}${r.noRecipe.length > 4 ? "…" : ""}.`);
  const bad = r.items.filter((x) => x.bad).length;
  if (r.due.length) L.push(`عدّ هدول ${r.due.length} اليوم (5 دقايق) من «جرد هالمواد»${bad ? `، وأولهم السالبين (${bad})` : ""}. كل ما تعدّ أكتر بصير أدق بالحساب وبكشف الهدر لحالي.`);
  else L.push("كلهم انعدّوا اليوم، يعطيك العافية.");
  return L.join("\n");
}
async function olvSmartLoadStock(db, today) {
  const ok = (r) => { if (r.error) throw r.error; return r.data || []; };
  const yd = olvSDay(today, -1);
  const [sales7, salesY, recipes, ingredients, buysY, counts] = await Promise.all([
    db.rpc("bot_item_sales", { p_from: olvSDay(today, -7) + "T00:00:00Z", p_to: today + "T00:00:00Z" }).then(ok),
    db.rpc("bot_item_sales", { p_from: yd + "T00:00:00Z", p_to: today + "T00:00:00Z" }).then(ok),
    db.from("product_ingredients").select("product_id, ingredient_id, quantity").limit(5000).then(ok),
    db.from("ingredients").select("id, name, unit, unit_price, current_stock").limit(3000).then(ok),
    db.from("purchases").select("ingredient_id, quantity, created_at").gte("created_at", yd + "T00:00:00Z").lt("created_at", today + "T00:00:00Z").limit(2000).then(ok).catch(() => []),
    db.from("stock_movements").select("item_id, delta, stock_after, created_at").eq("reason", "count").eq("item_kind", "ingredient").gte("created_at", olvSDay(today, -45) + "T00:00:00Z").limit(3000).then(ok).catch(() => []),
  ]);
  return olvSmartStockDaily({ ingredients, recipes, sales7, salesY, buysY, counts, today });
}

// ---------- 9) كشف التلاعب ----------
// exposure: صفوف bot_staff_exposure (profile_id null = المجموع)، profiles: [{id, full_name, role}]
const OLV_SMART_KIND = { short: "عجز الدرج", late_void: "إلغاء طلبات بعد ما اندفعت", item_void: "إلغاء أصناف من الطلبات", discount: "الخصومات" };
function olvSmartFraud({ exposure, profiles, minLift = 2.5 }) {
  const tot = {}, per = new Map();
  (exposure || []).forEach((r) => {
    if (!r.profile_id) { tot[r.kind] = { n: Number(r.n) || 0, amount: Number(r.amount) || 0 }; return; }
    if (!per.has(r.profile_id)) per.set(r.profile_id, { hours: Number(r.hours) || 0 });
    per.get(r.profile_id)[r.kind] = { n: Number(r.n) || 0, amount: Number(r.amount) || 0 };
  });
  const prof = new Map((profiles || []).map((p) => [p.id, p]));
  const allSales = (tot.sales && tot.sales.amount) || 0;
  const rows = [];
  per.forEach((x, id) => {
    const p = prof.get(id) || {};
    if (p.role === "owner" || p.role === "manager") return; // المالك والمدير بيسكّروا الدرج بنفسهم: مش هدف هالفحص
    const sp = (x.sales && x.sales.amount) || 0, sa = allSales - sp;
    if (x.hours < 30 || sp <= 0 || sa <= 0) return;
    Object.keys(OLV_SMART_KIND).forEach((k) => {
      const e = x[k]; const t = tot[k];
      if (!e || !t) return;
      const rp = e.n / sp, ra = (t.n - e.n) / sa;
      const min = k === "short" ? 5 : 8;
      const lift = ra > 0 ? rp / ra : (e.n >= min ? 9 : 0);
      // نوع مجموعه كله أقل من 50 دينار بالشهر (مثلاً إلغاءات طلبات صفرية) مش مادي: بينعرض بس ما بينبّه عليه
      rows.push({ id, name: p.full_name || "موظف", kind: k, label: OLV_SMART_KIND[k], n: e.n, of: t.n, amount: e.amount, lift: olvSR(lift, 1), flag: e.n >= min && lift >= minLift && t.amount >= 50 });
    });
  });
  rows.sort((a, b) => b.lift - a.lift);
  return { rows, flags: rows.filter((r) => r.flag) };
}
function olvSmartFraudText(f, max = 5) {
  if (!f || !f.rows.length) return "ما في بصمات دوام كفاية آخر 30 يوم عشان أربط الإلغاءات والعجز بالموظفين.";
  const L = [];
  const by = new Map();
  f.flags.forEach((r) => { if (!by.has(r.id)) by.set(r.id, []); by.get(r.id).push(r); });
  if (by.size) {
    L.push("حسابات الكاشير مشتركة، فربطت كل إلغاء وعجز بمين كان بالدوام (البصمة) آخر 30 يوم. هاد مش اتهام، بس بيستاهل تنتبه:");
    by.forEach((rs) => L.push(`• لما ${rs[0].name} بالدوام: ` + rs.map((r) => `${r.label} ${r.lift}× أكتر من باقي الأوقات (${r.n} من ${r.of}${r.kind === "short" || r.kind === "item_void" ? "، " + olvSMoney(r.amount) + " دينار" : ""})`).join("، ") + "."));
    L.push("اقتراح: خلّي كل موظف يفتح حسابه الخاص على الكاشير، أو اطلب رقم المدير للإلغاء، وعدّ الدرج قدامه آخر الشفت.");
  } else {
    L.push("ما لقيت ولا موظف بيرتفع معه الإلغاء أو العجز بشكل واضح آخر 30 يوم.");
    const top = f.rows.slice(0, 2).filter((r) => r.lift >= 1.5);
    if (top.length) L.push("أعلى شي (لسا طبيعي): " + top.map((r) => `${r.name}: ${r.label} ${r.lift}×`).join("، ") + ".");
  }
  return L.join("\n");
}

// ---------- 5) خطة الصبح: أهم 3 ----------
// كل مصدر بيعطي اقتراحات بعلامة أهمية، وبناخد أعلى 3 (واحد من كل نوع)
function olvSmartPlan({ highAlerts = 0, runout, fraud, menu, drawerShortYesterday = 0, dues = [], forecast, stock } = {}) {
  const c = [];
  if (highAlerts > 0) c.push({ s: 85, t: "alerts", text: `راجع ${highAlerts} ${highAlerts === 1 ? "تنبيه مهم" : "تنبيهات مهمة"} عندي (اكبس عليّ).`, href: "" });
  if (runout && runout.soon.length) {
    const x = runout.soon[0];
    c.push({ s: x.daysLeft <= 1 ? 92 : x.daysLeft <= 3 ? 72 : 45, t: "stock", text: `اطلب ${x.name} اليوم: بيكفي ${x.daysLeft < 1 ? "أقل من يوم" : x.daysLeft + " يوم"}${runout.soon.length > 1 ? ` (و${runout.soon.length - 1} مواد كمان قربت)` : ""}.`, href: "purchase-orders.html" });
  }
  if (stock && stock.due && stock.due.length) c.push({ s: stock.due.some((x) => x.bad) ? 64 : 52, t: "count", text: `عدّ أهم ${stock.due.length} مواد اليوم (5 دقايق): ${stock.due.slice(0, 3).map((x) => x.name).join("، ")}${stock.due.length > 3 ? "…" : ""}.`, href: "stock-count.html?only=" + stock.due.map((x) => "ingredient:" + x.id).join(",") });
  if (drawerShortYesterday >= 3) c.push({ s: 78, t: "drawer", text: `الدرج مبارح كان ناقص ${olvSMoney(drawerShortYesterday)} دينار: عدّه اليوم قدام الكاشير آخر الشفت.`, href: "cash-register.html" });
  if (fraud && fraud.flags.length) { const r = fraud.flags[0]; c.push({ s: 70, t: "fraud", text: `انتبه للإلغاءات والعجز لما ${r.name} بالدوام (${r.label} ${r.lift}× أكتر).`, href: "leakage.html" }); }
  (dues || []).slice(0, 1).forEach((d) => c.push({ s: d.days <= 0 ? 66 : 58, t: "due", text: `«${d.name}» ${olvSMoney(d.amount)} مستحق ${d.days <= 0 ? "اليوم" : d.days === 1 ? "بكرا" : "بعد " + d.days + " أيام"}.`, href: "expenses.html" }));
  if (forecast && forecast.busy) c.push({ s: 55, t: "busy", text: forecast.text, href: "" });
  if (menu && !menu.few) {
    const lo = (menu.loss || [])[0];
    if (lo) c.push({ s: 62, t: "loss", text: `${lo.name} بتخسر فيها: سعرها ${olvSMoney(lo.price)} وتكلفتها ${olvSMoney(lo.cost)}. غلّيها أو صغّر الكمية.`, href: "item-cards.html" });
    const h = menu.horses.find((r) => r.suggest);
    if (h) c.push({ s: 48, t: "price", text: `غلّي ${h.name} من ${olvSMoney(h.price)} لـ ${olvSMoney(h.suggest)}: بيزيد ربحك ${olvSMoney(h.gain)} بالشهر.`, href: "item-cards.html" });
    const p = menu.puzzles[0];
    if (p) c.push({ s: 40, t: "promo", text: `روّج لـ ${p.name} اليوم: ربح الحبة ${olvSMoney(p.margin)} بس قليل الطلب.`, href: "" });
  }
  const seen = new Set();
  return c.sort((a, b) => b.s - a.s).filter((x) => (seen.has(x.t) ? false : seen.add(x.t))).slice(0, 3);
}
// المصاريف الشهرية الجاية خلال يومين
function olvSmartDues(recurring, today) {
  const d0 = new Date(today + "T12:00:00Z");
  const out = [];
  (recurring || []).filter((r) => r.is_active !== false && r.day_of_month).forEach((r) => {
    for (let k = 0; k <= 2; k++) {
      const d = new Date(d0.getTime() + k * 864e5);
      const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
      if (d.getUTCDate() === Math.min(r.day_of_month, last)) { out.push({ name: r.name, amount: Number(r.amount) || 0, days: k }); break; }
    }
  });
  return out.sort((a, b) => a.days - b.days || b.amount - a.amount);
}

// ---------- الجلب (قراءة بس) ----------
const olvSDay = (d, n) => { const t = new Date(d + "T12:00:00Z"); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
async function olvSmartLoad(db, today) {
  const ok = (r) => { if (r.error) throw r.error; return r.data || []; };
  const from30 = olvSDay(today, -30) + "T00:00:00Z", from14 = olvSDay(today, -14) + "T00:00:00Z", to = today + "T00:00:00Z";
  const [sales30, sales14, products, recipes, ingredients, exposure, profiles, recurring] = await Promise.all([
    db.rpc("bot_item_sales", { p_from: from30, p_to: to }).then(ok),
    db.rpc("bot_item_sales", { p_from: from14, p_to: to }).then(ok),
    db.from("products").select("id, name, price, cost_manual, is_active").limit(2000).then(ok),
    db.from("product_ingredients").select("product_id, ingredient_id, quantity").limit(5000).then(ok),
    db.from("ingredients").select("id, name, unit, unit_price, current_stock").limit(3000).then(ok),
    db.rpc("bot_staff_exposure", { p_from: from30, p_to: to }).then(ok).catch(() => []),
    db.from("profiles").select("id, full_name, role").limit(500).then(ok),
    db.from("recurring_expenses").select("name, amount, day_of_month, is_active").limit(200).then(ok).catch(() => []),
  ]);
  // تكلفة الصنف: الوصفة × سعر المادة (ناقصة إذا مادة بلا سعر)، والتكلفة اليدوية بتغلب (نفس قاعدة reports.html)
  const priceBy = new Map(ingredients.map((i) => [i.id, Number(i.unit_price) || 0]));
  const costs = new Map();
  recipes.forEach((r) => {
    if (!costs.has(r.product_id)) costs.set(r.product_id, { cost: 0, complete: true });
    const e = costs.get(r.product_id), p = priceBy.get(r.ingredient_id) || 0;
    if (!(p > 0)) e.complete = false;
    e.cost += (Number(r.quantity) || 0) * p;
  });
  products.forEach((p) => { if (Number(p.cost_manual) > 0) costs.set(p.id, { cost: Number(p.cost_manual), complete: true }); });
  const prices = new Map(products.map((p) => [p.id, Number(p.price) || 0]));
  const names = new Map(products.map((p) => [p.id, p.name]));
  return {
    at: Date.now(), today,
    menu: olvSmartMenu({ sales: sales30, costs, prices, names }),
    runout: olvSmartRunout({ ingredients, recipes, sales: sales14, days: 14 }),
    fraud: olvSmartFraud({ exposure, profiles }),
    dues: olvSmartDues(recurring, today),
  };
}
// أرقام «ليش؟»: اليوم لحد هلأ + نفس اليوم من آخر 4 أسابيع لنفس الساعة
async function olvSmartLoadWhy(db, { today, nowMin, todaySales, days, names }) {
  const ok = (r) => { if (r.error) throw r.error; return r.data || []; };
  const cut = (d) => new Date(Date.parse(d + "T00:00:00Z") + nowMin * 60000).toISOString();
  const pastDays = [7, 14, 21, 28].map((k) => olvSDay(today, -k)).filter((d) => days && days[d]);
  const asItems = (rows) => { const o = {}; rows.forEach((r) => { const k = r.product_name || "صنف"; o[k] = { qty: (o[k] ? o[k].qty : 0) + Number(r.qty || 0), rev: (o[k] ? o[k].rev : 0) + Number(r.revenue || 0) }; }); return o; };
  const asCash = (rows) => { const o = {}; rows.forEach((r) => { const k = (names && names.get && names.get(r.user_id)) || "حساب"; o[k] = (o[k] || 0) + Number(r.total || 0); }); return o; };
  const [ti, tc, ...pp] = await Promise.all([
    db.rpc("bot_item_sales", { p_from: today + "T00:00:00Z", p_to: cut(today) }).then(ok),
    db.rpc("bot_cashier_stats", { p_from: today + "T00:00:00Z", p_to: cut(today) }).then(ok),
    ...pastDays.flatMap((d) => [db.rpc("bot_item_sales", { p_from: d + "T00:00:00Z", p_to: cut(d) }).then(ok), db.rpc("bot_cashier_stats", { p_from: d + "T00:00:00Z", p_to: cut(d) }).then(ok)]),
  ]);
  const nowHour = Math.floor(nowMin / 60);
  const sumH = (h, upto) => (h || []).slice(0, upto + 1).reduce((t, x) => t + (x || 0), 0);
  const past = pastDays.map((d, i) => {
    const st = days[d], frac = (nowMin % 60) / 60;
    const hours = (st.h || []).map((x, h) => (h < nowHour ? x : h === nowHour ? x * frac : 0));
    const ords = (st.c || []).reduce((t, x, h) => t + (h < nowHour ? x : h === nowHour ? x * frac : 0), 0);
    return { total: hours.reduce((t, x) => t + x, 0) || sumH(st.h, nowHour), orders: ords, hours, items: asItems(pp[i * 2]), cashiers: asCash(pp[i * 2 + 1]) };
  });
  const sold = (todaySales || []).filter((s) => s.status !== "voided");
  const amt = (s) => (Number(s.cash_amount) || 0) + (Number(s.card_amount) || 0) + (Number(s.delivery_amount) || 0);
  const hours = Array(24).fill(0);
  sold.forEach((s) => { const h = new Date(s.created_at).getUTCHours(); hours[h] += amt(s); });
  const t = { total: sold.reduce((a, s) => a + amt(s), 0), orders: sold.length, hours, items: asItems(ti), cashiers: asCash(tc) };
  return olvSmartWhy({ today: t, past, nowHour });
}
