// «روبوت المدقق»: راس روبوت صغير بزاوية كل صفحة (للمالك والمدير بس). كبسة عليه = بيفحص أرقام آخر 30 يوم
// وبيعرض ملاحظات الصفحة اللي إنت فيها (الموردين ← ملاحظات الموردين، المصروفات ← المصروفات...) مع التصحيح
// وأزرار «صلّحها»، وفيه «اسألني» للذكاء الاصطناعي. بدل رابط «المدقق الذكي» بقائمة «المزيد».
// - الفحص نفسه (نفس الأرقام والاختبارات) من audit-checks.js + audit-load.js، بيتحمّلوا بس أول كبسة.
// - ما بيجيب ولا صف بالخلفية (حتى ما يزيد استهلاك النت): الشارة من آخر فحص صار (هون أو بصفحة المدقق).
// - حركاته: طفو، رمش، عيون بتلحق الماوس، ميلان عند التمرير، تفكير وقت الفحص، فرح لما الأرقام نظيفة،
//   هزّة خفيفة لما في ملاحظات مهمة. بينسحب لأي مكان وبيلزق عالطرف. كله بيتوقف مع reduced-motion.
// - مش على البيع السريع والمطبخ والطلبات (لازم يضلوا سريعين) ولا الدخول.
(function () {
  const page = (location.pathname.split("/").pop() || "index.html").toLowerCase();
  const SKIP = ["pos.html", "kitchen.html", "incoming-orders.html", "waiter-orders.html", "login.html", "monitor.html", "printer-check.html", "saver.html", "audit.html", "style-guide.html"];
  if (SKIP.includes(page)) return;

  // كل صفحة لأي قسم من أقسام الفحص (بدون قسم = ملخص كل الأقسام)
  const AREA_OF = {
    "sales.html": "sales", "tables.html": "sales", "daily-report.html": "sales", "customers.html": "sales", "order-controls.html": "sales",
    "cash-register.html": "drawer",
    "suppliers.html": "suppliers", "dhamam.html": "suppliers", "purchase-invoices.html": "suppliers", "purchase-orders.html": "suppliers",
    "purchases.html": "suppliers", "supplier-report.html": "suppliers", "price-history.html": "suppliers",
    "expenses.html": "expenses", "payroll.html": "expenses", "staff-meals.html": "expenses",
    "inventory.html": "cost", "item-cards.html": "cost", "item-cards-ai.html": "cost", "recipes.html": "cost", "product-recipes.html": "cost",
    "food-cost.html": "cost", "stock-count.html": "cost", "supplies.html": "cost", "data-health.html": "cost", "menu-stock.html": "cost", "leakage.html": "cost",
  };
  const AREA_LABEL = { sales: "المبيعات", drawer: "الدرج والخزينة", suppliers: "الموردين والمشتريات", expenses: "المصروفات والرواتب", cost: "التكلفة والمخزون" };
  const area = AREA_OF[page] || null;
  const reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const esc = (v) => (typeof olvEsc === "function" ? olvEsc(v) : String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])));
  const icon = (n) => (typeof olvIcon === "function" ? olvIcon(n) : "");
  const money = (n) => (typeof olvFormatMoney === "function" ? olvFormatMoney(n) : Number(n).toFixed(2));
  const pageName = () => {
    const h = document.querySelector("h1");
    const t = (h && h.textContent.trim()) || document.title.replace(/[-|—].*$/, "").trim();
    return t.slice(0, 40) || "هالصفحة";
  };

  // ---------------- الشكل ----------------
  const CSS = `
  #olv-bot{position:fixed;z-index:46;right:16px;bottom:calc(18px + var(--bnav-h,0px) + env(safe-area-inset-bottom));width:64px;height:64px;padding:0;border:0;background:none;cursor:pointer;touch-action:none;-webkit-tap-highlight-color:transparent;direction:ltr;}
  #olv-bot:focus-visible{outline:3px solid var(--gold);outline-offset:4px;border-radius:20px;}
  #olv-bot .tilt{display:block;width:100%;height:100%;transition:transform .35s cubic-bezier(.34,1.56,.64,1);}
  #olv-bot:hover .tilt{transform:rotate(-9deg) scale(1.07);}
  #olv-bot:active .tilt{transform:scale(.9);transition-duration:.12s;}
  #olv-bot .float{display:block;width:100%;height:100%;animation:olvBotFloat 3.2s ease-in-out infinite;}
  #olv-bot svg{width:100%;height:100%;overflow:visible;filter:drop-shadow(0 8px 14px color-mix(in srgb,var(--gold) 38%,transparent));}
  #olv-bot .shadow{position:absolute;left:14px;right:14px;bottom:-8px;height:8px;border-radius:50%;background:color-mix(in srgb,var(--paper) 22%,transparent);filter:blur(2px);animation:olvBotShadow 3.2s ease-in-out infinite;pointer-events:none;}
  #olv-bot .eyes{transition:transform .18s ease-out;transform:translate(var(--ex,0px),var(--ey,0px));}
  #olv-bot .eye{transform-box:fill-box;transform-origin:center;transition:transform .09s;}
  #olv-bot.blink .eye{transform:scaleY(.12);}
  #olv-bot .ant{transform-box:fill-box;transform-origin:center;fill:#7df9ff;animation:olvBotAnt 2.4s ease-in-out infinite;}
  #olv-bot .mouth{transition:d .3s;}
  #olv-bot .happy-eyes,#olv-bot .cheek{opacity:0;transition:opacity .25s;}
  #olv-bot[data-mood="happy"] .happy-eyes,#olv-bot[data-mood="happy"] .cheek{opacity:1;}
  #olv-bot[data-mood="happy"] .eye{opacity:0;}
  #olv-bot[data-mood="alert"] .ant{fill:#ff6b6b;animation-duration:1.1s;}
  #olv-bot[data-mood="happy"] .ant{fill:#5cf2b4;}
  #olv-bot[data-mood="think"] .eyes{animation:olvBotScan .9s ease-in-out infinite alternate;}
  #olv-bot[data-mood="think"] .ant{animation:olvBotBlinkAnt .45s steps(2) infinite;}
  #olv-bot[data-mood="think"] .float{animation-duration:1.2s;}
  #olv-bot.wiggle .tilt{animation:olvBotWiggle .7s ease-in-out;}
  #olv-bot.hop .tilt{animation:olvBotHop .6s cubic-bezier(.34,1.56,.64,1);}
  #olv-bot.dragging{cursor:grabbing;}
  #olv-bot.dragging .float,#olv-bot.dragging .shadow{animation:none;}
  #olv-bot .bdg{position:absolute;top:-4px;left:-4px;min-width:22px;height:22px;padding:0 6px;border-radius:11px;background:var(--danger);color:#fff;font:800 12px/22px Tajawal,sans-serif;text-align:center;box-shadow:0 0 0 2px var(--ink-2);transform:scale(0);transition:transform .3s cubic-bezier(.34,1.56,.64,1);direction:rtl;}
  #olv-bot .bdg.on{transform:scale(1);}
  @keyframes olvBotFloat{0%,100%{transform:translateY(0)}50%{transform:translateY(-6px)}}
  @keyframes olvBotShadow{0%,100%{transform:scaleX(1);opacity:.9}50%{transform:scaleX(.78);opacity:.55}}
  @keyframes olvBotAnt{0%,100%{transform:scale(1);opacity:1}50%{transform:scale(1.35);opacity:.65}}
  @keyframes olvBotBlinkAnt{0%{opacity:1}100%{opacity:.2}}
  @keyframes olvBotScan{from{transform:translate(-3px,0)}to{transform:translate(3px,0)}}
  @keyframes olvBotWiggle{0%,100%{transform:rotate(0)}20%{transform:rotate(-13deg)}40%{transform:rotate(11deg)}60%{transform:rotate(-7deg)}80%{transform:rotate(4deg)}}
  @keyframes olvBotHop{0%{transform:translateY(0) scale(1)}35%{transform:translateY(-14px) scale(1.06,.96)}70%{transform:translateY(0) scale(1.05,.92)}100%{transform:translateY(0) scale(1)}}

  #olv-bot-say{position:fixed;z-index:46;max-width:220px;padding:9px 13px;border-radius:14px;background:var(--ink-2);color:var(--paper);border:1px solid var(--hair);box-shadow:0 10px 30px rgba(20,16,60,.18);font:600 13.5px/1.5 Tajawal,sans-serif;direction:rtl;pointer-events:none;opacity:0;transform:translateY(6px) scale(.96);transition:opacity .25s,transform .3s cubic-bezier(.34,1.56,.64,1);}
  #olv-bot-say.on{opacity:1;transform:none;}

  #olv-bot-panel{position:fixed;z-index:47;width:min(400px,calc(100vw - 24px));max-height:min(640px,calc(100vh - 120px));display:flex;flex-direction:column;background:var(--ink-2);color:var(--paper);border:1px solid var(--hair);border-radius:22px;box-shadow:0 24px 60px rgba(20,16,60,.28),0 2px 8px rgba(20,16,60,.08);direction:rtl;font-family:Tajawal,sans-serif;opacity:0;transform:translateY(14px) scale(.97);transform-origin:bottom right;pointer-events:none;transition:opacity .2s,transform .32s cubic-bezier(.34,1.4,.64,1);}
  #olv-bot-panel.on{opacity:1;transform:none;pointer-events:auto;}
  #olv-bot-panel .bp-h{display:flex;align-items:center;gap:10px;padding:14px 16px 10px;border-bottom:1px solid var(--hair-soft);}
  #olv-bot-panel .bp-h .t{flex:1;min-width:0;}
  #olv-bot-panel .bp-h b{display:block;font-size:16px;font-weight:800;}
  #olv-bot-panel .bp-h small{display:block;color:var(--muted);font-size:12.5px;line-height:1.4;}
  #olv-bot-panel .bp-x{width:40px;height:40px;border-radius:12px;border:1px solid var(--hair);background:var(--ink-3);color:var(--paper);display:grid;place-items:center;cursor:pointer;}
  #olv-bot-panel .bp-x .icon{width:18px;height:18px;}
  #olv-bot-panel .bp-b{overflow:auto;padding:12px 16px;overscroll-behavior:contain;}
  #olv-bot-panel .bp-score{display:flex;align-items:center;gap:10px;padding:10px 12px;border-radius:14px;background:var(--ink-3);margin-bottom:10px;}
  #olv-bot-panel .bp-score .n{font-size:26px;font-weight:800;font-variant-numeric:tabular-nums;color:var(--sc,var(--gold));}
  #olv-bot-panel .bp-score .bar{flex:1;height:8px;border-radius:4px;background:color-mix(in srgb,var(--paper) 10%,transparent);overflow:hidden;}
  #olv-bot-panel .bp-score .bar i{display:block;height:100%;border-radius:4px;background:var(--sc,var(--gold));transition:width .8s cubic-bezier(.22,1,.36,1);}
  #olv-bot-panel .bp-score small{color:var(--muted);font-size:12.5px;}
  #olv-bot-panel .bp-f{border:1px solid var(--hair);border-radius:16px;padding:11px 12px;margin-bottom:10px;}
  #olv-bot-panel .bp-f.high{border-inline-start:4px solid var(--danger);}
  #olv-bot-panel .bp-f.mid{border-inline-start:4px solid var(--life-4,#f08c2e);}
  #olv-bot-panel .bp-f h4{margin:0;font-size:14.5px;font-weight:800;display:flex;gap:8px;align-items:center;justify-content:space-between;}
  #olv-bot-panel .bp-f h4 span{font-size:12px;font-weight:700;color:var(--muted);white-space:nowrap;}
  #olv-bot-panel .bp-r{padding:8px 0 0;}
  #olv-bot-panel .bp-r .l{display:flex;justify-content:space-between;gap:8px;font-size:13.5px;font-weight:700;}
  #olv-bot-panel .bp-r .l .v{font-variant-numeric:tabular-nums;direction:ltr;}
  #olv-bot-panel .bp-r small{display:block;color:var(--muted);font-size:12px;}
  #olv-bot-panel .bp-fix{display:flex;flex-wrap:wrap;align-items:flex-start;gap:6px;margin-top:6px;padding:8px 10px;border-radius:10px;background:color-mix(in srgb,var(--gold) 10%,transparent);border:1px solid color-mix(in srgb,var(--gold) 22%,transparent);font-size:13px;line-height:1.6;}
  #olv-bot-panel .bp-fix .t{flex:1 1 200px;}
  #olv-bot-panel .bp-fix .t b{color:var(--gold);}
  #olv-bot-panel .bp-fix .btn{min-height:36px;}
  #olv-bot-panel .bp-fix a.btn{text-decoration:none;}
  #olv-bot-panel .bp-more{display:block;font-size:12.5px;color:var(--gold-hi,var(--gold));margin-top:6px;text-decoration:none;font-weight:700;}
  #olv-bot-panel .bp-ok{text-align:center;padding:18px 8px 6px;}
  #olv-bot-panel .bp-ok b{display:block;font-size:16px;margin-bottom:4px;}
  #olv-bot-panel .bp-ok small{color:var(--muted);font-size:13px;line-height:1.6;}
  #olv-bot-panel .bp-wait{text-align:center;color:var(--muted);padding:26px 8px;font-size:14px;line-height:1.7;}
  #olv-bot-panel .bp-err{color:var(--danger);font-size:13.5px;padding:10px 0;}
  #olv-bot-panel .bp-chat{display:flex;flex-direction:column;gap:8px;margin-top:4px;}
  #olv-bot-panel .bp-msg{padding:9px 12px;border-radius:14px;font-size:13.5px;line-height:1.7;white-space:pre-wrap;max-width:92%;}
  #olv-bot-panel .bp-msg.me{align-self:flex-start;background:var(--gold);color:var(--on-gold,#fff);}
  #olv-bot-panel .bp-msg.ai{align-self:flex-end;background:var(--ink-3);}
  #olv-bot-panel .bp-msg.err{color:var(--danger);}
  #olv-bot-panel .bp-sugg{display:flex;gap:6px;flex-wrap:wrap;margin:8px 0 2px;}
  #olv-bot-panel .bp-sugg button{min-height:36px;padding:0 12px;border-radius:999px;border:1px solid var(--hair);background:var(--ink-3);color:var(--paper);font:600 12.5px Tajawal,sans-serif;cursor:pointer;}
  #olv-bot-panel .bp-ask{display:flex;gap:8px;padding:10px 16px 12px;border-top:1px solid var(--hair-soft);}
  #olv-bot-panel .bp-ask input{flex:1;min-width:0;min-height:44px;font-size:16px;border-radius:12px;border:1px solid var(--hair);background:var(--ink-3);color:var(--paper);padding:0 12px;font-family:inherit;}
  #olv-bot-panel .bp-ask .btn{min-height:44px;}
  #olv-bot-panel .bp-foot{display:flex;justify-content:center;padding:0 16px 12px;}
  #olv-bot-panel .bp-foot a{font-size:13px;font-weight:700;color:var(--gold-hi,var(--gold));text-decoration:none;display:inline-flex;gap:6px;align-items:center;}
  #olv-bot-panel .bp-foot .icon{width:16px;height:16px;}
  @media (max-width:640px){
    #olv-bot-panel{left:8px!important;right:8px!important;width:auto;bottom:calc(8px + var(--bnav-h,0px) + env(safe-area-inset-bottom))!important;top:auto!important;max-height:min(78vh,640px);border-radius:22px;transform-origin:bottom center;}
  }
  @media (prefers-reduced-motion:reduce){
    #olv-bot .float,#olv-bot .shadow,#olv-bot .ant,#olv-bot .eyes{animation:none!important;}
    #olv-bot .tilt,#olv-bot-panel,#olv-bot-say{transition:none!important;}
    #olv-bot.wiggle .tilt,#olv-bot.hop .tilt{animation:none!important;}
  }`;

  const SVG = `<svg viewBox="0 0 64 64" aria-hidden="true">
    <defs><linearGradient id="olvBotG" x1="0" y1="0" x2="1" y2="1"><stop offset="0" style="stop-color:var(--gold)"/><stop offset="1" style="stop-color:var(--olive)"/></linearGradient></defs>
    <line x1="32" y1="13" x2="32" y2="5" stroke="url(#olvBotG)" stroke-width="3" stroke-linecap="round"/>
    <circle class="ant" cx="32" cy="4.5" r="3.6"/>
    <rect x="4.5" y="27" width="7" height="13" rx="3.5" fill="url(#olvBotG)" opacity=".85"/>
    <rect x="52.5" y="27" width="7" height="13" rx="3.5" fill="url(#olvBotG)" opacity=".85"/>
    <rect x="9" y="12" width="46" height="42" rx="15" fill="url(#olvBotG)"/>
    <rect x="9" y="12" width="46" height="18" rx="15" fill="#fff" opacity=".14"/>
    <rect x="15" y="20" width="34" height="27" rx="10" fill="#14122b"/>
    <g class="eyes">
      <rect class="eye" x="21.5" y="26.5" width="6.5" height="9" rx="3.2" fill="#7df9ff"/>
      <rect class="eye" x="36" y="26.5" width="6.5" height="9" rx="3.2" fill="#7df9ff"/>
      <g class="happy-eyes" fill="none" stroke="#7df9ff" stroke-width="2.6" stroke-linecap="round"><path d="M21.5 32 Q24.8 27 28 32"/><path d="M36 32 Q39.2 27 42.5 32"/></g>
    </g>
    <circle class="cheek" cx="19.5" cy="39" r="2.4" fill="#ff8fb8"/><circle class="cheek" cx="44.5" cy="39" r="2.4" fill="#ff8fb8"/>
    <path class="mouth" d="M27.5 40 Q32 43.5 36.5 40" fill="none" stroke="#7df9ff" stroke-width="2.4" stroke-linecap="round"/>
  </svg>`;
  const MOUTH = { idle: "M27.5 40 Q32 43.5 36.5 40", happy: "M26.5 39 Q32 45 37.5 39", alert: "M27.5 42 Q32 39 36.5 42", think: "M28.5 41 L35.5 41" };

  let bot, say, panel, mood = "idle", result = null, loading = null, history = [], fixActs = new Map(), canFix = false;

  // ---------------- السكربتات وقت الحاجة ----------------
  function need(src) {
    if (document.querySelector(`script[data-olv-need="${src}"]`)) return window.__olvNeed[src];
    window.__olvNeed = window.__olvNeed || {};
    window.__olvNeed[src] = new Promise((res, rej) => {
      const s = document.createElement("script");
      s.src = "assets/" + src; s.dataset.olvNeed = src;
      s.onload = res; s.onerror = () => rej(new Error("ما قدرت أحمّل " + src));
      document.head.appendChild(s);
    });
    return window.__olvNeed[src];
  }
  async function ensureAudit() {
    if (typeof olvRunAudit !== "function") await need("audit-checks.js");
    if (typeof olvAuditLoad !== "function") await need("audit-load.js");
  }

  // ---------------- المزاج والحركات ----------------
  function setMood(m) {
    mood = m;
    if (!bot) return;
    bot.dataset.mood = m;
    const p = bot.querySelector(".mouth");
    if (p) p.setAttribute("d", MOUTH[m] || MOUTH.idle);
  }
  function pulse(cls, ms) {
    if (reduce || !bot) return;
    bot.classList.remove(cls); void bot.offsetWidth; bot.classList.add(cls);
    setTimeout(() => bot && bot.classList.remove(cls), ms);
  }
  function blinkLoop() {
    if (!bot) return;
    if (mood !== "happy" && !document.hidden) { bot.classList.add("blink"); setTimeout(() => bot.classList.remove("blink"), 130); }
    // أحياناً رمشتين ورا بعض
    if (Math.random() < .25) setTimeout(() => { bot.classList.add("blink"); setTimeout(() => bot.classList.remove("blink"), 120); }, 260);
    setTimeout(blinkLoop, 2600 + Math.random() * 3400);
  }
  let rafEye = 0, lastPt = null;
  function followEyes(e) {
    if (reduce || !bot || mood === "think") return;
    lastPt = e;
    if (rafEye) return;
    rafEye = requestAnimationFrame(() => {
      rafEye = 0;
      const r = bot.getBoundingClientRect();
      const dx = lastPt.clientX - (r.left + r.width / 2), dy = lastPt.clientY - (r.top + r.height / 2);
      const d = Math.hypot(dx, dy) || 1, k = Math.min(1, d / 260);
      bot.style.setProperty("--ex", (dx / d * 3.2 * k).toFixed(2) + "px");
      bot.style.setProperty("--ey", (dy / d * 2.6 * k).toFixed(2) + "px");
    });
  }
  function speak(text, ms = 5000) {
    if (!say || !bot || panel && panel.classList.contains("on")) return;
    say.textContent = text;
    const r = bot.getBoundingClientRect();
    say.style.bottom = (innerHeight - r.top + 10) + "px";
    const right = innerWidth - r.right;
    if (r.left + r.width / 2 > innerWidth / 2) { say.style.right = Math.max(8, right) + "px"; say.style.left = "auto"; }
    else { say.style.left = Math.max(8, r.left) + "px"; say.style.right = "auto"; }
    say.classList.add("on");
    clearTimeout(say._t);
    say._t = setTimeout(() => say.classList.remove("on"), ms);
  }

  // ---------------- الشارة (من آخر فحص) ----------------
  function readBadge() {
    try {
      const b = JSON.parse(localStorage.getItem("olv_audit_badge_v1") || "null");
      if (!b || Date.now() - b.at > 12 * 3600e3) return null;
      return b;
    } catch (_) { return null; }
  }
  function showBadge() {
    const b = readBadge();
    const el = bot && bot.querySelector(".bdg");
    if (!el) return 0;
    const n = b ? (area ? (b.byArea[area] || 0) : Object.values(b.byArea).reduce((t, x) => t + x, 0)) : 0;
    el.textContent = n > 9 ? "9+" : String(n);
    el.classList.toggle("on", n > 0);
    el.setAttribute("aria-hidden", "true");
    bot.setAttribute("aria-label", "المدقق الذكي: افحص " + pageName() + (n ? ` (${n} ملاحظات)` : ""));
    return n;
  }

  // ---------------- الفحص ----------------
  const today = () => (typeof olvToday === "function" ? olvToday() : new Date().toISOString().slice(0, 10));
  const CACHE = "olv_audit_bot_cache_v1";
  async function check(force) {
    if (loading) return loading;
    if (!force && result && Date.now() - result.at < 10 * 60e3) return result;
    if (!force) {
      try {
        const c = JSON.parse(sessionStorage.getItem(CACHE) || "null");
        if (c && Date.now() - c.at < 10 * 60e3 && c.to === today()) { result = c; return c; }
      } catch (_) { /* بنفحص من جديد */ }
    }
    loading = (async () => {
      await ensureAudit();
      const to = today();
      const t = new Date(to + "T12:00:00Z"); t.setUTCDate(t.getUTCDate() - 29);
      const from = t.toISOString().slice(0, 10);
      const c = await olvAuditLoad(window.supabaseClient, from, to);
      result = { at: Date.now(), from, to, audit: c.audit, facts: c.facts };
      try { sessionStorage.setItem(CACHE, JSON.stringify(result)); } catch (_) { /* كبيرة؟ بنكمّل بدون */ }
      return result;
    })();
    try { return await loading; } finally { loading = null; }
  }

  // ---------------- النافذة ----------------
  function placePanel() {
    if (!panel || !bot) return;
    const r = bot.getBoundingClientRect();
    if (innerWidth <= 640) return; // بالموبايل ورقة من تحت (CSS)
    const w = panel.offsetWidth || 400;
    const onRight = r.left + r.width / 2 > innerWidth / 2;
    panel.style.left = onRight ? Math.max(12, r.right - w) + "px" : Math.max(12, Math.min(r.left, innerWidth - w - 12)) + "px";
    panel.style.right = "auto";
    panel.style.transformOrigin = onRight ? "bottom right" : "bottom left";
    const bottom = innerHeight - r.top + 12;
    panel.style.bottom = Math.min(bottom, innerHeight - 200) + "px";
    panel.style.top = "auto";
  }
  function grade(s) {
    if (s >= 90) return ["دقيقة", "var(--ok)"];
    if (s >= 75) return ["جيدة", "var(--life-2,var(--gold))"];
    if (s >= 50) return ["بدها انتباه", "var(--life-4,#f08c2e)"];
    return ["في أخطاء", "var(--danger)"];
  }
  function rowHtml(r) {
    const fx = r.fix;
    let fix = "";
    if (fx && fx.text) {
      let btn = "";
      if (fx.act && canFix) {
        const k = "b" + fixActs.size;
        fixActs.set(k, fx.act);
        btn = `<button class="btn small gold" type="button" data-bfix="${k}">${icon("check")}<span>${esc(fx.act.label)}</span></button>`;
      } else if (fx.href && !fx.href.startsWith(page)) btn = `<a class="btn small" href="${esc(fx.href)}">افتح</a>`;
      fix = `<div class="bp-fix"><span class="t"><b>التصحيح:</b> ${esc(fx.text)}</span>${btn}</div>`;
    }
    return `<div class="bp-r"><div class="l"><span>${esc(r.label)}</span><span class="v">${r.amount ? money(r.amount) : ""}</span></div>${r.sub ? `<small>${esc(r.sub)}</small>` : ""}${fix}</div>`;
  }
  function render() {
    const body = panel.querySelector(".bp-b");
    fixActs.clear();
    const a = result.audit;
    const mine = a.findings.filter((f) => !area || f.area === area);
    const others = a.findings.filter((f) => area && f.area !== area && f.sev !== "low").length;
    const score = area ? a.areas[area].score : a.score;
    const [g, c] = grade(score);
    let html = `<div class="bp-score" style="--sc:${c}"><span class="n">${score}</span><span class="bar"><i style="width:0"></i></span><small>${area ? esc(AREA_LABEL[area]) : "كل الأرقام"}: ${g}</small></div>`;
    if (!mine.length) {
      html += `<div class="bp-ok"><b>✓ ما لقيت ولا غلط هون</b><small>راجعت أرقام ${area ? esc(AREA_LABEL[area]) : "البرنامج"} لآخر 30 يوم وكلها مظبوطة.${others ? `<br>بس في ${others} ملاحظات بأقسام ثانية.` : ""}</small></div>`;
    } else {
      html += mine.slice(0, 6).map((f) => {
        const more = f.rows.length - 3;
        return `<div class="bp-f ${esc(f.sev)}"><h4>${esc(f.title)}<span>${f.count} ${f.count === 1 ? "حالة" : "حالات"}${f.amount > 0 ? " · " + money(f.amount) : ""}</span></h4>
          ${f.rows.slice(0, 3).map(rowHtml).join("")}
          ${more > 0 ? `<a class="bp-more" href="audit.html">+${more} حالات كمان بالمدقق الكامل</a>` : ""}</div>`;
      }).join("");
      if (mine.length > 6) html += `<a class="bp-more" href="audit.html">+${mine.length - 6} ملاحظات كمان</a>`;
      if (others) html += `<small style="display:block;color:var(--muted);font-size:12.5px;margin:2px 0 8px;">وفي ${others} ملاحظات بأقسام ثانية، بتلاقيهم بالمدقق الكامل.</small>`;
    }
    html += `<div class="bp-sugg"><button type="button">شو أهم شي لازم أصلّحه هون؟</button><button type="button">اشرحلي أرقام ${area ? esc(AREA_LABEL[area]) : "المحل"} ببساطة</button></div><div class="bp-chat"></div>`;
    body.innerHTML = html;
    requestAnimationFrame(() => { const i = body.querySelector(".bp-score i"); if (i) i.style.width = score + "%"; });
    panel.querySelector(".bp-h small").textContent = "فحصت " + pageName() + (area ? " (" + AREA_LABEL[area] + ")" : "") + " · آخر 30 يوم";
    const high = mine.some((f) => f.sev === "high");
    setMood(mine.length ? (high ? "alert" : "idle") : "happy");
    if (!mine.length) pulse("hop", 650); else if (high) pulse("wiggle", 750);
    showBadge();
  }
  async function openPanel() {
    if (!panel) buildPanel();
    panel.hidden = false;
    placePanel();
    requestAnimationFrame(() => panel.classList.add("on"));
    if (say) say.classList.remove("on");
    bot.setAttribute("aria-expanded", "true");
    panel.querySelector(".bp-h small").textContent = "عم أفحص " + pageName() + (area ? " (" + AREA_LABEL[area] + ")" : "") + " · آخر 30 يوم";
    if (result && Date.now() - result.at < 10 * 60e3) { render(); return; }
    setMood("think");
    panel.querySelector(".bp-b").innerHTML = `<div class="bp-wait">عم راجع كل أرقام آخر 30 يوم…<br><small>المبيعات، الدرج، الموردين، المصروفات والتكلفة</small></div>`;
    try {
      await check(false);
      if (panel.classList.contains("on")) render(); else { setMood("idle"); showBadge(); }
    } catch (err) {
      setMood("alert");
      panel.querySelector(".bp-b").innerHTML = `<div class="bp-err">ما قدرت أفحص هلأ: ${esc((err && err.message) || err)}</div>`;
    }
  }
  function closePanel() {
    if (!panel) return;
    panel.classList.remove("on");
    bot.setAttribute("aria-expanded", "false");
    setTimeout(() => { if (!panel.classList.contains("on")) panel.hidden = true; }, 260);
    if (mood === "think") setMood("idle");
  }
  function bubble(kind, text) {
    const chat = panel.querySelector(".bp-chat");
    const el = document.createElement("div");
    el.className = "bp-msg " + kind;
    el.textContent = text;
    chat.appendChild(el);
    el.scrollIntoView({ block: "nearest", behavior: reduce ? "auto" : "smooth" });
    return el;
  }
  async function ask(q) {
    q = String(q || "").trim();
    if (!q) return;
    const input = panel.querySelector(".bp-ask input");
    input.value = "";
    if (!result) { try { await check(false); render(); } catch (e) { return; } }
    bubble("me", q);
    const wait = bubble("ai", "عم فكّر…");
    setMood("think");
    try {
      await ensureAudit();
      const ctx = `(المالك فاتح صفحة «${pageName()}»${area ? "، قسم " + AREA_LABEL[area] : ""}، وبيسأل عنها) `;
      const r = await olvAuditCallAI(window.supabaseClient, { mode: "ask", facts: result.facts, question: (ctx + q).slice(0, 400), history: history.slice(-6) });
      wait.textContent = r.answer || "ما طلع جواب، جرّب صياغة ثانية.";
      history.push({ role: "user", text: q }, { role: "assistant", text: r.answer || "" });
      setMood("idle"); pulse("hop", 650);
    } catch (err) {
      wait.classList.add("err");
      wait.textContent = (err && err.message) || String(err);
      setMood("alert");
    }
  }
  function buildPanel() {
    panel = document.createElement("section");
    panel.id = "olv-bot-panel";
    panel.hidden = true;
    panel.setAttribute("role", "dialog");
    panel.setAttribute("aria-label", "المدقق الذكي");
    panel.innerHTML = `
      <div class="bp-h"><div class="t"><b>المدقق الذكي</b><small></small></div><button type="button" class="bp-x" aria-label="سكّر">${icon("x")}</button></div>
      <div class="bp-b"></div>
      <form class="bp-ask"><input type="text" placeholder="اسألني عن هالصفحة…" aria-label="سؤالك للمدقق" maxlength="300"><button class="btn gold" type="submit">اسأل</button></form>
      <div class="bp-foot"><a href="audit.html">${icon("sparkle")}<span>الفحص الكامل لكل البرنامج</span></a></div>`;
    document.body.appendChild(panel);
    panel.querySelector(".bp-x").addEventListener("click", closePanel);
    panel.querySelector(".bp-ask").addEventListener("submit", (e) => { e.preventDefault(); ask(panel.querySelector(".bp-ask input").value); });
    panel.addEventListener("click", (e) => {
      const s = e.target.closest(".bp-sugg button");
      if (s) { ask(s.textContent); return; }
      const fb = e.target.closest("[data-bfix]");
      if (fb) {
        ensureAudit().then(() => olvAuditApplyFix(window.supabaseClient, fixActs.get(fb.dataset.bfix), fb, async () => {
          result = null; try { sessionStorage.removeItem(CACHE); } catch (_) { /* */ }
          setMood("think");
          try { await check(true); render(); pulse("hop", 650); } catch (_) { setMood("idle"); }
        }));
      }
    });
  }

  // ---------------- السحب ----------------
  const POS_KEY = "olv_audit_bot_pos_v1";
  function restorePos() {
    try {
      const p = JSON.parse(localStorage.getItem(POS_KEY) || "null");
      if (!p) return;
      const y = Math.max(70, Math.min(innerHeight - 90, p.y * innerHeight));
      bot.style.top = y + "px"; bot.style.bottom = "auto";
      if (p.side === "left") { bot.style.left = "16px"; bot.style.right = "auto"; } else { bot.style.right = "16px"; bot.style.left = "auto"; }
    } catch (_) { /* المكان الافتراضي */ }
  }
  function enableDrag() {
    let start = null, moved = false, justDragged = false;
    bot.addEventListener("pointerdown", (e) => {
      if (e.button !== 0) return;
      const r = bot.getBoundingClientRect();
      start = { x: e.clientX, y: e.clientY, ox: e.clientX - r.left, oy: e.clientY - r.top };
      moved = false;
      bot.setPointerCapture(e.pointerId);
    });
    bot.addEventListener("pointermove", (e) => {
      if (!start) return;
      if (!moved && Math.hypot(e.clientX - start.x, e.clientY - start.y) < 7) return;
      moved = true;
      bot.classList.add("dragging");
      if (say) say.classList.remove("on");
      bot.style.left = Math.max(4, Math.min(innerWidth - 68, e.clientX - start.ox)) + "px";
      bot.style.top = Math.max(60, Math.min(innerHeight - 70, e.clientY - start.oy)) + "px";
      bot.style.right = "auto"; bot.style.bottom = "auto";
      if (panel && panel.classList.contains("on")) placePanel();
    });
    const end = (e) => {
      if (!start) return;
      const wasDrag = moved;
      start = null;
      bot.classList.remove("dragging");
      if (wasDrag) {
        justDragged = true; setTimeout(() => { justDragged = false; }, 50);
        const r = bot.getBoundingClientRect();
        const side = r.left + r.width / 2 < innerWidth / 2 ? "left" : "right";
        // بيلزق عالطرف الأقرب بنطّة
        bot.style.transition = reduce ? "" : "left .35s cubic-bezier(.34,1.56,.64,1), right .35s cubic-bezier(.34,1.56,.64,1)";
        if (side === "left") { bot.style.left = "16px"; } else { bot.style.left = (innerWidth - 16 - r.width) + "px"; }
        setTimeout(() => { bot.style.transition = ""; if (side === "right") { bot.style.right = "16px"; bot.style.left = "auto"; } if (panel && panel.classList.contains("on")) placePanel(); }, 380);
        try { localStorage.setItem(POS_KEY, JSON.stringify({ side, y: r.top / innerHeight })); } catch (_) { /* */ }
        e.preventDefault();
      }
    };
    bot.addEventListener("pointerup", end);
    bot.addEventListener("pointercancel", end);
    bot.addEventListener("click", (e) => {
      if (justDragged) return;
      if (panel && panel.classList.contains("on")) closePanel(); else { pulse("hop", 600); openPanel(); }
    });
  }

  // ---------------- التركيب ----------------
  function mount() {
    if (document.getElementById("olv-bot")) return;
    const st = document.createElement("style");
    st.textContent = CSS;
    document.head.appendChild(st);
    bot = document.createElement("button");
    bot.id = "olv-bot";
    bot.type = "button";
    bot.setAttribute("aria-haspopup", "dialog");
    bot.setAttribute("aria-expanded", "false");
    bot.title = "المدقق الذكي: اكبس وبفحصلك هالصفحة";
    bot.innerHTML = `<span class="shadow"></span><span class="tilt"><span class="float">${SVG}</span></span><span class="bdg"></span>`;
    document.body.appendChild(bot);
    say = document.createElement("div");
    say.id = "olv-bot-say";
    say.setAttribute("role", "status");
    document.body.appendChild(say);
    canFix = ["owner", "manager"].includes(window.olvRole);
    restorePos();
    setMood("idle");
    enableDrag();
    blinkLoop();
    document.addEventListener("pointermove", followEyes, { passive: true });
    document.addEventListener("keydown", (e) => { if (e.key === "Escape" && panel && panel.classList.contains("on")) { closePanel(); bot.focus(); } });
    document.addEventListener("pointerdown", (e) => {
      if (panel && panel.classList.contains("on") && !panel.contains(e.target) && !bot.contains(e.target)) closePanel();
    });
    addEventListener("resize", () => { if (panel && panel.classList.contains("on")) placePanel(); });
    // ملاحظات مهمة من آخر فحص: بيهزّ راسه كل شوي، ومرة وحدة بالجلسة بيحكي كم ملاحظة لهالصفحة
    const n = showBadge();
    if (n) {
      setMood("alert");
      const k = "olv_bot_said_" + page;
      if (!sessionStorage.getItem(k)) { sessionStorage.setItem(k, "1"); setTimeout(() => speak(`لقيت ${n} ${n === 1 ? "ملاحظة" : "ملاحظات"} ${area ? "بـ" + AREA_LABEL[area] : ""}. اكبس عليّ`), 1600); }
      setInterval(() => { if (mood === "alert" && !document.hidden && !(panel && panel.classList.contains("on"))) pulse("wiggle", 750); }, 22000);
    } else if (!sessionStorage.getItem("olv_bot_hi")) {
      sessionStorage.setItem("olv_bot_hi", "1");
      setTimeout(() => { pulse("hop", 650); speak("أنا المدقق. اكبس عليّ بأي صفحة وبفحصلك أرقامها"); }, 1800);
    }
    if (!reduce) bot.addEventListener("mouseenter", () => { if (!(panel && panel.classList.contains("on"))) speak("اكبس وبفحصلك " + pageName(), 2200); });
  }

  // بيستنى فحص الدخول يعرف الدور (olvRequireAuth بيعبّي window.olvRole)
  function start() {
    let tries = 0;
    const t = setInterval(() => {
      tries++;
      if (window.olvRole === "owner" || window.olvRole === "manager") { clearInterval(t); mount(); }
      else if (window.olvRole || tries > 80) clearInterval(t);
    }, 250);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
})();
