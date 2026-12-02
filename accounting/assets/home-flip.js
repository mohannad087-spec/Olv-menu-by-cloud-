// قلب تايلات الرئيسية (2026-12): بالضغط على أي تايل بينقلب (زي غرفة المراقبة) وبيورّي تفاصيل رقمه من بيانات اليوم الحقيقية.
// البيانات بتجي من window.__homeBack اللي بتعبّيه صفحة الرئيسية، وتايلات المراقبة (mtile) إلها قلبها الخاص من monitor-tiles.js.
(function () {
  const esc = (t) => olvEsc(String(t == null ? "" : t));
  const money = (v) => olvFormatMoney(v);
  const row = (k, v, tone) => '<div class="r"><span>' + esc(k) + "</span><b" + (tone ? ' class="tn-' + tone + '"' : "") + ">" + esc(v) + "</b></div>";
  const clock = (ms) => new Date(ms).toLocaleTimeString("ar", { hour: "numeric", minute: "2-digit", numberingSystem: "latn" });
  const link = (href, text) => '<a class="go" href="' + href + '">' + text + " ‹</a>";
  const hint = '<div class="hint">اضغط للرجوع</div>';
  const none = (msg) => '<div class="r"><span>' + esc(msg) + "</span></div>";

  function hourBars(sales) {
    const v = new Array(24).fill(0);
    sales.forEach((r) => { v[new Date(r.created_at).getHours()] += r._total; });
    const mx = Math.max(1, ...v);
    return '<div class="bars">' + v.map((x, h) => '<i style="height:' + Math.max(5, Math.round((x / mx) * 100)) + '%" title="' + h + ':00 · ' + money(x) + '"></i>').join("") + '</div><div class="ax"><span>12 ص</span><span>12 م</span><span>11 م</span></div>';
  }
  function cmpBack(title, label, d) {
    if (!d) return "<h4>" + title + "</h4>" + none("لسا ما اكتملت المقارنة") + hint;
    const diff = d.today - d.prev, pct = d.prev > 0 ? Math.round((diff / d.prev) * 100) : null;
    return "<h4>" + title + "</h4>" + row("اليوم (لحد الآن)", money(d.today)) + row(label, money(d.prev)) +
      row("الفرق", (diff >= 0 ? "+" : "-") + money(Math.abs(diff)), diff >= 0 ? "ok" : "bad") + (pct == null ? "" : row("النسبة", "‎" + (pct > 0 ? "+" : "") + pct + "%", pct >= 0 ? "ok" : "bad")) + hint;
  }
  const BACKS = {
    "hero-tile": (d) => {
      const s = d.sales || [], paid = s.filter((r) => r._total > 0);
      const sum = (f) => s.reduce((a, r) => a + Number(r[f] || 0), 0);
      const big = paid.reduce((a, r) => Math.max(a, r._total), 0);
      return "<h4>مبيعات اليوم</h4>" + row("الإجمالي", money(d.totalSales || 0)) + row("عدد الفواتير", paid.length) + row("كاش", money(sum("cash_amount"))) + row("شبكة", money(sum("card_amount"))) + row("توصيل", money(sum("delivery_amount"))) +
        (big ? row("أكبر فاتورة", money(big)) : "") + hourBars(s) + link("sales.html", "كل المبيعات") + hint;
    },
    "net-tile": (d) => {
      const ts = d.totalSales || 0, te = d.totalExpenses || 0, n = d.net || 0;
      return "<h4>صافي اليوم</h4>" + row("المبيعات", money(ts)) + row("المصروفات المدفوعة", money(te)) + row("الصافي", money(n), n >= 0 ? "ok" : "bad") + row("نسبة المصروفات", ts > 0 ? Math.round((te / ts) * 100) + "%" : "—") + row("الباقي من المبيعات", ts > 0 ? Math.max(0, Math.round((n / ts) * 100)) + "%" : "—") + hint;
    },
    "exp-tile": (d) => {
      const c = d.catsAll || [];
      return "<h4>مصروفات اليوم</h4>" + (c.length ? c.slice(0, 7).map((x) => row(x[0], money(x[1]))).join("") + row("المجموع", money(d.totalExpenses || 0)) : none("ما في مصروفات اليوم")) + link("expenses.html", "كل المصروفات") + hint;
    },
    "cmp-tile": (d) => cmpBack("مقارنة بأمس", "أمس (لنفس الساعة)", d.cmp),
    "cmpw-tile": (d) => cmpBack("مقارنة بالأسبوع الماضي", "الأسبوع الماضي (لنفس الساعة)", d.cmpw),
    "low-tile": (d) => {
      const l = d.low;
      return "<h4>مخزون منخفض</h4>" + (!l ? none("لسا بيتحمّل...") : l.length ? l.slice(0, 7).map((x) => row(x.name, x.reason || "ناقص")).join("") + (l.length > 7 ? none("و" + (l.length - 7) + " غيرهم") : "") : none("كل المواد تمام")) + link(window.olvRole !== "staff" ? "purchase-orders.html#low" : "inventory.html", "افتح") + hint;
    },
    "k-best": (d) => {
      const t = d.top;
      return "<h4>الأكثر مبيعاً اليوم</h4>" + (!t ? none("لسا بيتحمّل...") : t.length ? t.slice(0, 6).map((x) => row(x[0], Math.round(x[1].q) + " · " + money(x[1].m))).join("") : none("لسا ما في مبيعات اليوم")) + hint;
    },
    "k-ord": (d) => {
      const p = d.pending;
      const mins = (o) => Math.max(0, Math.round((Date.now() - new Date(o.created_at)) / 60000));
      return "<h4>قيد التحضير</h4>" + (!p ? none("لسا بيتحمّل...") : p.length ? p.slice(0, 7).map((o) => row(o.table_number ? "طاولة " + o.table_number : (o.order_type || "طلب") + (o.order_no ? " #" + o.order_no : ""), "من " + mins(o) + " د", mins(o) > 15 ? "bad" : "")).join("") : none("ما في طلبات بتستنى")) + link("kitchen.html", "شاشة المطبخ") + hint;
    },
    "k-avg": (d) => {
      const paid = (d.sales || []).filter((r) => r._total > 0), v = paid.map((r) => r._total);
      return "<h4>متوسط الفاتورة</h4>" + (v.length ? row("المتوسط", money(d.totalSales / v.length)) + row("أكبر فاتورة", money(Math.max(...v))) + row("أصغر فاتورة", money(Math.min(...v))) + row("عدد الفواتير", v.length) : none("لسا ما في مبيعات اليوم")) + hint;
    },
    "k-pay": (d) => {
      const s = d.sales || [], ts = d.totalSales || 0, sum = (f) => s.reduce((a, r) => a + Number(r[f] || 0), 0);
      const p = (x) => (ts > 0 ? " · " + Math.round((x / ts) * 100) + "%" : "");
      return "<h4>طرق الدفع اليوم</h4>" + row("كاش", money(sum("cash_amount")) + p(sum("cash_amount"))) + row("شبكة", money(sum("card_amount")) + p(sum("card_amount"))) + row("توصيل", money(sum("delivery_amount")) + p(sum("delivery_amount"))) + row("الإجمالي", money(ts)) + hint;
    },
    "k-count": (d) => {
      const s = (d.sales || []).filter((r) => r._total > 0), t = s.map((r) => new Date(r.created_at).getTime());
      if (!s.length) return "<h4>عدد الفواتير</h4>" + none("لسا ما في مبيعات اليوم") + hint;
      const byH = {}; t.forEach((x) => { const h = new Date(x).getHours(); byH[h] = (byH[h] || 0) + 1; });
      const pk = Object.entries(byH).sort((a, b) => b[1] - a[1])[0];
      return "<h4>عدد الفواتير</h4>" + row("الفواتير", s.length) + row("أول فاتورة", clock(Math.min(...t))) + row("آخر فاتورة", clock(Math.max(...t))) + row("أكثر ساعة", pk[0] + ":00 (" + pk[1] + " فاتورة)") + hint;
    },
  };
  const tidOf = (t, i) => t.id || ((t.className.match(/\bk-[a-z]+/) || [])[0]) || "t" + i;
  const reduce = () => window.matchMedia && matchMedia("(prefers-reduced-motion:reduce)").matches;

  // قلب سريع بتلاشي + تكبير خفيف (transform/opacity بس)، والتايل برجع لحاله بعد ٧ ثواني أو بكبسة
  function flip(t) {
    const toBack = !t.classList.contains("back");
    clearTimeout(t._tm);
    const swap = () => {
      t.classList.toggle("back", toBack);
      t.setAttribute("aria-pressed", String(toBack));
      if (toBack) {
        const f = BACKS[t.dataset.tid], bk = t.querySelector(":scope > .hk-bk");
        if (bk) bk.innerHTML = f ? f(window.__homeBack || {}) : "<h4>تفاصيل</h4>" + hint;
        t._tm = setTimeout(() => { if (t.classList.contains("back") && !document.getElementById("bento").classList.contains("lay-on")) flip(t); }, 7000);
      }
    };
    if (reduce() || !t.animate) { swap(); return; }
    t._fl = (t._fl || 0) + 1; const id = t._fl;
    t.animate([{ opacity: 1, transform: "scale(1)" }, { opacity: 0, transform: "scale(.96)" }], { duration: 110, easing: "cubic-bezier(.23,1,.32,1)", fill: "forwards" }).finished.then(() => {
      if (id !== t._fl) return;
      swap();
      t.getAnimations().forEach((x) => x.cancel());
      t.animate([{ opacity: 0, transform: "scale(.96)" }, { opacity: 1, transform: "scale(1)" }], { duration: 180, easing: "cubic-bezier(.23,1,.32,1)" });
    }).catch(() => {});
  }

  function init() {
    const bento = document.getElementById("bento");
    if (!bento) return;
    [...bento.querySelectorAll(":scope > .t:not(.mtile)")].forEach((t, i) => {
      t.dataset.tid = tidOf(t, i);
      const bk = document.createElement("div");
      bk.className = "hk-bk"; t.appendChild(bk);
      t.setAttribute("aria-pressed", "false");
      t.addEventListener("click", (e) => {
        if (bento.classList.contains("lay-on") || e.defaultPrevented) return;
        if (e.target.closest(".hk-bk a, .lay-ctl")) return;
        if (!t.classList.contains("back") && e.target.closest(".hmk, .hcard")) return; // نقاط ورسائل التيل الكبير ليها شغلها
        if (t.tagName === "A") e.preventDefault(); // تايلات الروابط: القلب أول، والرابط ورا
        flip(t);
      });
    });
  }
  window.OlvHomeFlip = { init, flip };
  document.addEventListener("DOMContentLoaded", init);
})();
