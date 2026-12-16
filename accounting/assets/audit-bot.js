// «رفيق المدقق»: رفيق كروي صغير بشاشة وعيون ضوئية بزاوية كل صفحة (للمالك والمدير بس). كبسة عليه = بيفحص أرقام آخر 30 يوم
// وبيعرض ملاحظات الصفحة اللي إنت فيها (الموردين ← ملاحظات الموردين، المصروفات ← المصروفات...) مع التصحيح
// وأزرار «صلّحها»، وفيه «اسألني» للذكاء الاصطناعي. بدل رابط «المدقق الذكي» بقائمة «المزيد».
// - الفحص نفسه (نفس الأرقام والاختبارات) من audit-checks.js + audit-load.js، بيتحمّلوا بس أول كبسة.
// - ما بيجيب ولا صف بالخلفية (حتى ما يزيد استهلاك النت): الشارة من آخر فحص صار (هون أو بصفحة المدقق).
// - إله مشاعر: بيلف راسه لعند الماوس، بيرمش ويتلفّت، بيفكّر وقت الفحص، بيقلق لما في أخطاء، بينبسط وبتطلع
//   قلوب لما الأرقام نظيفة أو لما تصلّح غلط، بينعس وبينام إذا ما حدا لمسه، بيدوخ إذا هزّيته، وبيضحك إذا داعبته.
//   بينسحب لأي مكان وبيلزق عالطرف. كل الحركة بتتوقف مع reduced-motion.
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
    "attendance.html": "expenses", "hr.html": "expenses", "hr-profile.html": "expenses", "employees.html": "expenses", "reports.html": "sales", "item-sales.html": "sales",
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
  async function ensureLive() {
    await ensureAudit();
    if (typeof olvComputeShifts !== "function") await need("shift-utils.js");
    if (typeof olvLiveLoad !== "function") await need("live-watch.js");
    if (typeof olvBrainCashier !== "function") await need("bot-brain.js");
    if (typeof olvPredPace !== "function") await need("bot-predict.js");
    if (typeof olvSmartWhy !== "function") await need("bot-smart.js");
  }


  // ملمس فرو/بشرة: ضجيج SVG ناعم (feTurbulence) بيتحط فوق لون الراس. rgb بين 0 و 1، a = قوّته
  const FUR = (rgb, a) => `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='60' height='60'%3E%3Cfilter id='f'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='1.3 0.32' numOctaves='3' seed='7'/%3E%3CfeColorMatrix values='0 0 0 0 ${rgb.split(" ")[0]} 0 0 0 0 ${rgb.split(" ")[1]} 0 0 0 0 ${rgb.split(" ")[2]} 0 0 0 ${a} 0'/%3E%3C/filter%3E%3Crect width='60' height='60' filter='url(%23f)'/%3E%3C/svg%3E")`;
  const PANEL_CSS = `
  #olv-bot-say{position:fixed;z-index:46;max-width:220px;padding:9px 13px;border-radius:14px;background:var(--ink-2);color:var(--paper);border:1px solid var(--hair);box-shadow:0 10px 30px rgba(20,16,60,.18);font:600 13.5px/1.5 Tajawal,sans-serif;direction:rtl;pointer-events:none;opacity:0;transform:translateY(6px) scale(.96);transition:opacity .25s,transform .3s cubic-bezier(.34,1.56,.64,1);}
  #olv-bot-say.on{opacity:1;transform:none;}
  #olv-bot-say.act{max-width:270px;pointer-events:auto;cursor:pointer;border-color:color-mix(in srgb,var(--danger) 45%,var(--hair));}
  #olv-bot-say.act::after{content:attr(data-hint);display:block;margin-top:4px;font-size:11.5px;font-weight:700;color:var(--gold);}
  #olv-bot-say:not(.on){pointer-events:none;}
  #olv-bot.talking .nb-mouth{opacity:1;border-radius:50%;width:9px;height:6px;margin-left:-4.5px;border:2px solid var(--eye);animation:nbTalk .22s ease-in-out infinite alternate;}
  @keyframes nbTalk{from{transform:scaleY(.4);}to{transform:scaleY(1.2);}}
  #olv-bot-panel .bp-mic{width:44px;min-height:44px;flex:none;border-radius:12px;border:1px solid var(--hair);background:var(--ink-3);color:var(--paper);display:grid;place-items:center;cursor:pointer;}
  #olv-bot-panel .bp-mic svg{width:20px;height:20px;}
  #olv-bot-panel .bp-try{display:inline-flex;align-items:center;gap:6px;min-height:40px;margin-top:8px;padding:0 14px;border-radius:12px;border:1px solid var(--hair);background:var(--ink-3);color:var(--paper);font:700 13px Tajawal,sans-serif;cursor:pointer;}
  #olv-bot-panel .bp-try svg{width:18px;height:18px;color:var(--gold);}
  #olv-bot.thinking-voice .nb-mouth{opacity:1;animation:nbVoiceWait 1s ease-in-out infinite;}
  @keyframes nbVoiceWait{50%{opacity:.35;}}
  @media (prefers-reduced-motion:reduce){#olv-bot.thinking-voice .nb-mouth{animation:none;}}
  #olv-bot-panel .bp-mic.on{background:var(--danger);color:#fff;border-color:var(--danger);animation:nbLive 1.2s infinite;box-shadow:0 0 0 0 var(--danger);}
  #olv-bot-panel .bp-h .bp-x + .bp-x{margin-inline-start:-4px;}
  #olv-bot-panel .bp-set[hidden],#olv-bot-panel .bp-b[hidden]{display:none!important;}
  #olv-bot-panel .bp-set{flex:1;overflow:auto;padding:14px 16px;display:flex;flex-direction:column;gap:14px;}
  #olv-bot-panel .bp-set label.l{display:block;font-weight:700;font-size:13.5px;margin-bottom:6px;}
  #olv-bot-panel .bp-set input[type=text],#olv-bot-panel .bp-set input[type=number]{width:100%;min-height:44px;font-size:16px;border-radius:12px;border:1px solid var(--hair);background:var(--ink-3);color:var(--paper);padding:0 12px;font-family:inherit;box-sizing:border-box;}
  #olv-bot-panel .bp-sw{display:flex;gap:10px;flex-wrap:wrap;}
  #olv-bot-panel .bp-sw button{width:40px;height:40px;border-radius:50%;border:3px solid transparent;cursor:pointer;background:var(--c);box-shadow:inset 0 0 0 2px rgba(255,255,255,.6);}
  #olv-bot-panel .bp-sw button[aria-pressed=true]{border-color:var(--paper);}
  #olv-bot-panel .bp-seg{display:flex;gap:6px;flex-wrap:wrap;}
  #olv-bot-panel .bp-seg button{min-height:40px;padding:0 14px;border-radius:999px;border:1px solid var(--hair);background:var(--ink-3);color:var(--paper);font:600 13.5px Tajawal,sans-serif;cursor:pointer;}
  #olv-bot-panel .bp-seg button[aria-pressed=true]{background:var(--gold);color:#fff;border-color:var(--gold);}
  #olv-bot-panel .bp-set small{color:var(--muted);font-size:12px;display:block;margin-top:4px;line-height:1.5;}
  .olv-guard-flag{outline:2px solid var(--danger)!important;outline-offset:2px;border-radius:8px;}
  #olv-bot-panel .bp-live{border:1px solid color-mix(in srgb,var(--danger) 35%,var(--hair));background:color-mix(in srgb,var(--danger) 5%,var(--ink-2));border-radius:16px;padding:10px 12px;margin-bottom:10px;}
  #olv-bot-panel .bp-live h4{margin:0 0 4px;font-size:14px;display:flex;align-items:center;gap:6px;}
  #olv-bot-panel .bp-live h4 i{width:8px;height:8px;border-radius:50%;background:var(--danger);box-shadow:0 0 0 0 var(--danger);animation:nbLive 1.6s infinite;}
  @keyframes nbLive{70%{box-shadow:0 0 0 7px transparent;}100%{box-shadow:0 0 0 0 transparent;}}
  #olv-bot-panel .bp-live .bp-r + .bp-r{border-top:1px dashed var(--hair);margin-top:6px;}
  #olv-bot-panel .bp-ign{display:flex;gap:6px;flex-wrap:wrap;margin-top:6px;}
  #olv-bot-panel .bp-ign button{min-height:32px;padding:0 11px;border-radius:999px;border:1px solid var(--hair);background:transparent;color:var(--muted);font:600 12px Tajawal,sans-serif;cursor:pointer;}
  #olv-bot-panel .bp-ign button[data-t=right]{color:var(--gold);}
  #olv-bot-panel .bp-ign button:disabled{opacity:.5;}
  #olv-bot-panel .bp-ignl{display:flex;flex-direction:column;gap:4px;max-height:180px;overflow:auto;}
  #olv-bot-panel .bp-ignl div{display:flex;align-items:center;gap:6px;font-size:12.5px;}
  #olv-bot-panel .bp-ignl div span{flex:1;}
  #olv-bot-panel .bp-ignl button{border:1px solid var(--hair);background:var(--ink-3);color:var(--paper);border-radius:999px;min-height:30px;padding:0 10px;font:600 12px Tajawal,sans-serif;cursor:pointer;}
  #olv-bot-panel .bp-dis{border:0;background:none;color:var(--muted);font:600 12px Tajawal,sans-serif;cursor:pointer;padding:4px 2px;text-decoration:underline;}
  #olv-bot-panel .bp-day{display:flex;align-items:center;gap:8px;font-size:13px;color:var(--paper);background:var(--ink-3);border-radius:12px;padding:8px 10px;margin-bottom:10px;line-height:1.5;}
  #olv-bot-panel .bp-day b{font-size:16px;}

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
  #olv-bot-panel .bp-links{display:flex;gap:6px 12px;flex-wrap:wrap;margin-top:6px;}
  #olv-bot-panel .bp-links a{color:var(--gold-hi);text-decoration:underline;text-underline-offset:3px;}
  #olv-bot-panel .bp-sugg{display:flex;gap:6px;flex-wrap:wrap;margin:8px 0 2px;}
  #olv-bot-panel .bp-sugg button{min-height:36px;padding:0 12px;border-radius:999px;border:1px solid var(--hair);background:var(--ink-3);color:var(--paper);font:600 12.5px Tajawal,sans-serif;cursor:pointer;}
  #olv-bot-panel .bp-ask{display:flex;gap:8px;padding:10px 16px 12px;border-top:1px solid var(--hair-soft);}
  #olv-bot-panel .bp-ask input{flex:1;min-width:0;min-height:44px;font-size:16px;border-radius:12px;border:1px solid var(--hair);background:var(--ink-3);color:var(--paper);padding:0 12px;font-family:inherit;}
  #olv-bot-panel .bp-ask .btn{min-height:44px;}
  #olv-bot-panel .bp-foot{display:flex;justify-content:center;padding:0 16px 12px;}
  #olv-bot-panel .bp-foot a{font-size:13px;font-weight:700;color:var(--gold-hi,var(--gold));text-decoration:none;display:inline-flex;gap:6px;align-items:center;}
  #olv-bot-panel .bp-foot .icon{width:16px;height:16px;}
  @media (max-width:640px){
    #olv-bot-panel{left:8px!important;right:8px!important;width:auto;bottom:calc(8px + var(--bnav-h,0px) + env(safe-area-inset-bottom))!important;top:auto!important;max-height:min(78vh,640px)!important;border-radius:22px;transform-origin:bottom center;}
  }

  #olv-bot-panel .bp-goals{display:flex;gap:10px;margin-bottom:10px;background:var(--ink-3);border-radius:12px;padding:8px 10px;}
  #olv-bot-panel .bp-goal{flex:1;min-width:0;}
  #olv-bot-panel .bp-goal .t{display:flex;justify-content:space-between;gap:8px;font-size:12.5px;font-weight:700;}
  #olv-bot-panel .bp-goal .t b{font-variant-numeric:tabular-nums;direction:ltr;}
  #olv-bot-panel .bp-goal .bar{display:block;height:8px;border-radius:99px;background:color-mix(in srgb,var(--paper) 10%,transparent);margin:6px 0 2px;overflow:hidden;}
  #olv-bot-panel .bp-goal .bar i{display:block;height:100%;border-radius:inherit;background:linear-gradient(90deg,var(--olive),var(--gold));transition:width .8s cubic-bezier(.22,1,.36,1);}
  #olv-bot-panel .bp-goal.hit .bar i{background:linear-gradient(90deg,#ec4899,#f97316);}
  #olv-bot-panel .bp-goal small{color:var(--muted);font-size:11.5px;}
  #olv-bot-panel .bp-plan{background:var(--ink-3);border:1px solid color-mix(in srgb,var(--gold) 35%,var(--hair));border-radius:12px;padding:9px 11px;margin-bottom:10px;}
  #olv-bot-panel .bp-plan h4{display:flex;align-items:center;gap:6px;margin:0 0 6px;font-size:13.5px;}
  #olv-bot-panel .bp-plan h4 .icon{width:16px;height:16px;flex:none;color:var(--gold);}
  #olv-bot-panel .bp-plan ol{margin:0;padding-inline-start:20px;font-size:13px;line-height:1.6;}
  #olv-bot-panel .bp-plan li{margin:2px 0;}
  #olv-bot-panel .bp-plan a{color:var(--paper);text-decoration:underline;text-decoration-color:var(--hair);text-underline-offset:3px;}
  #olv-bot-panel .bp-fc a{color:var(--gold);font-weight:700;}
  #olv-bot-panel .bp-fc{display:flex;align-items:flex-start;gap:8px;font-size:12.5px;color:var(--muted);margin:-2px 2px 10px;line-height:1.55;}
  #olv-bot-panel .bp-fc .icon,#olv-bot-panel .bp-tasks h4 .icon,#olv-bot-panel .bp-week h4 .icon{width:16px;height:16px;flex:none;}
  #olv-bot-panel .bp-tasks{border:1px solid var(--hair);border-radius:16px;padding:10px 12px;margin-bottom:10px;background:var(--ink-2);}
  #olv-bot-panel .bp-tasks h4,#olv-bot-panel .bp-week h4{margin:0 0 6px;font-size:14px;display:flex;align-items:center;gap:6px;}
  #olv-bot-panel .bp-tasks h4 small,#olv-bot-panel .bp-week h4 small{margin-inline-start:auto;color:var(--muted);font-weight:600;font-size:12px;}
  #olv-bot-panel .bp-tasks ul{list-style:none;margin:0 0 6px;padding:0;display:flex;flex-direction:column;gap:2px;}
  #olv-bot-panel .bp-tasks li{display:flex;align-items:center;gap:8px;min-height:36px;font-size:13px;}
  #olv-bot-panel .bp-tasks li .tx{flex:1;line-height:1.45;}
  #olv-bot-panel .bp-tasks li.done .tx{text-decoration:line-through;color:var(--muted);}
  #olv-bot-panel .bp-tasks .ck{width:24px;height:24px;flex:none;border-radius:8px;border:2px solid var(--hair);background:var(--ink-3);color:#fff;font:800 13px/20px Tajawal,sans-serif;text-align:center;padding:0;display:grid;place-items:center;}
  #olv-bot-panel .bp-tasks button.ck{cursor:pointer;}
  #olv-bot-panel .bp-tasks li.done .ck{background:var(--gold);border-color:var(--gold);color:var(--on-gold,#fff);}
  #olv-bot-panel .bp-tasks li a{font-size:12px;font-weight:700;color:var(--gold);}
  #olv-bot-panel .bp-tasks .del{border:0;background:none;color:var(--muted);font-size:18px;cursor:pointer;width:28px;height:28px;}
  #olv-bot-panel .bp-tadd{display:flex;gap:6px;}
  #olv-bot-panel .bp-tadd input{flex:1;min-height:38px;font-size:16px;border-radius:10px;border:1px dashed var(--hair);background:transparent;color:var(--paper);padding:0 10px;font-family:inherit;min-width:0;}
  #olv-bot-panel .bp-tadd button{width:38px;min-height:38px;border-radius:10px;border:0;background:var(--ink-3);color:var(--paper);font:800 18px Tajawal,sans-serif;cursor:pointer;}
  #olv-bot-panel .bp-week{border:1px solid color-mix(in srgb,var(--gold) 35%,var(--hair));background:color-mix(in srgb,var(--gold) 6%,var(--ink-2));border-radius:16px;padding:10px 12px;margin:6px 0;font-size:13px;line-height:1.6;}
  #olv-bot-panel .bp-week ul{margin:0;padding-inline-start:18px;}
  #olv-bot-panel .bp-learn{border:1px solid var(--hair);background:var(--ink-3);border-radius:14px;padding:8px 12px;margin:0 0 10px;font-size:12.5px;line-height:1.6;}
  #olv-bot-panel .bp-learn summary{display:flex;align-items:center;gap:6px;cursor:pointer;font-weight:700;font-size:13px;min-height:28px;list-style:none;}
  #olv-bot-panel .bp-learn summary::-webkit-details-marker{display:none;}
  #olv-bot-panel .bp-learn summary::after{content:"‹";margin-inline-start:auto;color:var(--muted);transition:transform .2s;}
  #olv-bot-panel .bp-learn[open] summary::after{transform:rotate(-90deg);}
  #olv-bot-panel .bp-learn .icon{width:16px;height:16px;flex:none;color:var(--gold);}
  #olv-bot-panel .bp-learn ul{margin:6px 0 0;padding-inline-start:18px;color:var(--muted);}
  #olv-bot-panel .bp-week p{margin:6px 0 0;}
  #olv-bot-panel .bp-muted{display:flex;flex-wrap:wrap;gap:6px;}
  #olv-bot-panel .bp-muted button{min-height:32px;padding:0 10px;border-radius:999px;border:1px solid var(--hair);background:var(--ink-3);color:var(--paper);font:600 12px Tajawal,sans-serif;cursor:pointer;}
  #olv-bot-panel .bp-row2{display:flex;gap:8px;} #olv-bot-panel .bp-row2>div{flex:1;min-width:0;}
`;

  // ---------------- الشكل: رفيق كروي بشاشة وعيون ----------------
  // كرة لؤلؤية على قاعدة صغيرة، بوجهها شاشة داكنة وعيون ضوئية بتتشكّل حسب المزاج. الراس كله بيلف (3D) لعند الماوس.
  const CSS = `
  #olv-bot{position:fixed;z-index:46;right:14px;bottom:calc(14px + var(--bnav-h,0px) + env(safe-area-inset-bottom));width:76px;height:86px;padding:0;border:0;background:none;cursor:pointer;touch-action:none;-webkit-tap-highlight-color:transparent;direction:ltr;--rx:0deg;--ry:0deg;--rz:0deg;--fx:0px;--fy:0px;--eye:#8ff3ff;--glow:rgba(110,235,255,.75);--ring:var(--ring-base,var(--gold));}
  #olv-bot:focus-visible{outline:3px solid var(--gold);outline-offset:4px;border-radius:24px;}
  #olv-bot .nb-stage{position:absolute;inset:0;perspective:320px;}
  #olv-bot .nb-bob{position:absolute;left:4px;top:2px;width:68px;height:66px;animation:nbBob 3.6s ease-in-out infinite;}
  #olv-bot .nb-head{position:absolute;inset:0;transform-style:preserve-3d;transform:rotateX(var(--rx)) rotateY(var(--ry)) rotateZ(var(--rz));transition:transform .45s cubic-bezier(.22,1.2,.36,1);}
  #olv-bot .nb-shell{position:absolute;inset:0;border-radius:50% 50% 46% 46%/54% 54% 46% 46%;background:radial-gradient(120% 110% at 32% 22%,#ffffff 0%,#f4f5fb 38%,#d9ddee 72%,#b9bfd8 100%);box-shadow:inset -6px -8px 14px rgba(60,64,110,.22),inset 4px 5px 10px rgba(255,255,255,.9),0 10px 22px rgba(30,30,80,.22);}
  #olv-bot .nb-screen{position:absolute;left:9px;right:9px;top:13px;height:38px;border-radius:19px/17px;background:radial-gradient(130% 120% at 50% 0%,#232046 0%,#0d0b1d 70%);box-shadow:inset 0 2px 6px rgba(0,0,0,.6),0 0 0 1.5px rgba(255,255,255,.55);overflow:hidden;}
  #olv-bot .nb-screen::after{content:"";position:absolute;left:8%;top:6%;width:46%;height:30%;border-radius:50%;background:linear-gradient(180deg,rgba(255,255,255,.16),rgba(255,255,255,0));pointer-events:none;}
  #olv-bot .nb-face{position:absolute;inset:0;transform:translate(var(--fx),var(--fy));transition:transform .35s cubic-bezier(.22,1.2,.36,1);}
  #olv-bot .nb-eye{position:absolute;top:9px;width:11px;height:19px;border-radius:7px;background:var(--eye);box-shadow:0 0 8px var(--glow),0 0 2px #fff inset;transition:all .28s cubic-bezier(.34,1.4,.64,1);transform-origin:center;}
  #olv-bot .nb-eye.l{left:13px;} #olv-bot .nb-eye.r{right:13px;}
  #olv-bot .nb-eye i{position:absolute;inset:0;opacity:0;transition:opacity .2s;}
  #olv-bot .nb-blush{position:absolute;top:27px;width:9px;height:5px;border-radius:50%;background:#ff7fb0;opacity:0;filter:blur(1px);transition:opacity .3s;}
  #olv-bot .nb-blush.l{left:6px;} #olv-bot .nb-blush.r{right:6px;}
  #olv-bot .nb-mouth{position:absolute;left:50%;bottom:5px;width:10px;height:4px;margin-left:-5px;border-radius:0 0 8px 8px;border:2px solid var(--eye);border-top:0;opacity:0;transition:all .3s;}
  #olv-bot .nb-dots{position:absolute;left:50%;bottom:4px;transform:translateX(-50%);display:flex;gap:3px;opacity:0;transition:opacity .2s;}
  #olv-bot .nb-dots b{width:4px;height:4px;border-radius:50%;background:var(--eye);animation:nbDot 1s infinite;}
  #olv-bot .nb-dots b:nth-child(2){animation-delay:.15s} #olv-bot .nb-dots b:nth-child(3){animation-delay:.3s}
  #olv-bot .nb-gloss{position:absolute;left:16%;top:5%;width:30%;height:14%;border-radius:50%;background:rgba(255,255,255,.85);filter:blur(1.5px);transform:rotate(-18deg);pointer-events:none;}
  #olv-bot .nb-ear{position:absolute;top:28px;width:6px;height:14px;border-radius:4px;background:var(--ring);box-shadow:0 0 8px color-mix(in srgb,var(--ring) 60%,transparent);transition:background .4s,box-shadow .4s;}
  #olv-bot .nb-ear.l{left:-2px;} #olv-bot .nb-ear.r{right:-2px;}
  #olv-bot .nb-base{position:absolute;left:19px;right:19px;bottom:4px;height:13px;border-radius:50%;background:radial-gradient(100% 120% at 50% 20%,#3a3760,#16142c);box-shadow:0 0 0 2px color-mix(in srgb,var(--ring) 55%,transparent),0 0 14px color-mix(in srgb,var(--ring) 55%,transparent),0 6px 10px rgba(20,20,60,.25);transition:box-shadow .4s;}
  #olv-bot .nb-zzz{position:absolute;right:-2px;top:-4px;font:800 13px Tajawal,sans-serif;color:var(--gold);opacity:0;pointer-events:none;}
  #olv-bot[data-mood="sleep"] .nb-zzz{animation:nbZzz 2.4s ease-in infinite;}
  #olv-bot .nb-hearts{position:absolute;left:50%;top:0;pointer-events:none;}
  #olv-bot .nb-hearts span{position:absolute;left:0;top:0;font-size:14px;color:#ff5c9a;opacity:0;animation:nbHeart 1.3s ease-out forwards;}
  #olv-bot .bdg{position:absolute;top:-2px;left:-2px;min-width:22px;height:22px;padding:0 6px;border-radius:11px;background:var(--danger);color:#fff;font:800 12px/22px Tajawal,sans-serif;text-align:center;box-shadow:0 0 0 2px var(--ink-2);transform:scale(0);transition:transform .3s cubic-bezier(.34,1.56,.64,1);direction:rtl;z-index:2;}
  #olv-bot .bdg.on{transform:scale(1);}
  #olv-bot.blink .nb-eye{transform:scaleY(.1)!important;}

  /* ---- المشاعر ---- */
  #olv-bot[data-mood="happy"] .nb-eye{height:10px;top:13px;background:transparent;border:3.5px solid var(--eye);border-bottom:0;border-radius:12px 12px 0 0;box-shadow:0 -2px 8px var(--glow);}
  #olv-bot[data-mood="happy"] .nb-blush,#olv-bot[data-mood="love"] .nb-blush,#olv-bot[data-mood="shy"] .nb-blush{opacity:.8;}
  #olv-bot[data-mood="love"] .nb-eye{background:transparent;box-shadow:none;width:14px;height:14px;top:11px;}
  #olv-bot[data-mood="love"] .nb-eye i{opacity:1;}
  #olv-bot[data-mood="love"] .nb-eye.l{left:11px;} #olv-bot[data-mood="love"] .nb-eye.r{right:11px;}
  #olv-bot[data-mood="love"] .nb-eye{animation:nbBeat .6s ease-in-out infinite;}
  #olv-bot[data-mood="surprised"] .nb-eye{width:14px;height:14px;top:8px;border-radius:50%;}
  #olv-bot[data-mood="surprised"] .nb-eye.l{left:9px;} #olv-bot[data-mood="surprised"] .nb-eye.r{right:9px;}
  #olv-bot[data-mood="surprised"] .nb-mouth{opacity:1;width:7px;height:7px;margin-left:-3.5px;border:2px solid var(--eye);border-radius:50%;}
  #olv-bot[data-mood="think"] .nb-eye{height:12px;top:7px;width:10px;}
  #olv-bot[data-mood="think"] .nb-face{transform:translate(5px,-2px);}
  #olv-bot[data-mood="think"] .nb-dots{opacity:1;}
  #olv-bot[data-mood="worried"] .nb-eye{height:13px;top:13px;border-radius:4px 4px 8px 8px;}
  #olv-bot[data-mood="worried"] .nb-eye.l{transform:rotate(14deg);} #olv-bot[data-mood="worried"] .nb-eye.r{transform:rotate(-14deg);}
  #olv-bot[data-mood="worried"] .nb-mouth{opacity:1;border-radius:8px 8px 0 0;border:2px solid var(--eye);border-bottom:0;bottom:4px;}
  #olv-bot[data-mood="worried"]{--ring:var(--danger);}
  #olv-bot[data-mood="sad"] .nb-eye{height:9px;top:16px;border-radius:0 0 8px 8px;}
  #olv-bot[data-mood="sad"] .nb-eye.l{transform:rotate(-12deg);} #olv-bot[data-mood="sad"] .nb-eye.r{transform:rotate(12deg);}
  #olv-bot[data-mood="sleepy"] .nb-eye{height:5px;top:18px;border-radius:3px;}
  #olv-bot[data-mood="sleep"] .nb-eye{height:3px;top:20px;border-radius:2px;opacity:.7;}
  #olv-bot[data-mood="sleep"],#olv-bot[data-mood="sleepy"]{--rx:16deg;}
  #olv-bot[data-mood="sleep"] .nb-bob{animation-duration:5.5s;}
  #olv-bot[data-mood="curious"] .nb-eye.r{transform:scale(1.3);} #olv-bot[data-mood="curious"] .nb-eye.l{transform:scale(.85);}
  #olv-bot[data-mood="curious"]{--rz:-10deg;}
  #olv-bot[data-mood="wink"] .nb-eye.l{height:4px;top:18px;}
  #olv-bot[data-mood="wink"] .nb-blush{opacity:.7;}
  #olv-bot[data-mood="dizzy"] .nb-eye{width:14px;height:14px;top:10px;border-radius:50%;background:transparent;border:3px dashed var(--eye);animation:nbSpin .8s linear infinite;}
  #olv-bot[data-mood="happy"],#olv-bot[data-mood="love"]{--ring:#ff6fa8;}
  #olv-bot[data-mood="think"]{--ring:#6fe7ff;}
  #olv-bot.hop .nb-bob{animation:nbHop .6s cubic-bezier(.34,1.56,.64,1);}
  #olv-bot.wiggle .nb-head{animation:nbWiggle .7s ease-in-out;}
  #olv-bot.nod .nb-head{animation:nbNod .7s ease-in-out;}
  #olv-bot.dragging .nb-bob{animation:none;}
  @keyframes nbBob{0%,100%{transform:translateY(0)}50%{transform:translateY(-5px)}}
  @keyframes nbHop{0%{transform:translateY(0)}35%{transform:translateY(-16px) scale(1.04,.97)}70%{transform:translateY(0) scale(1.05,.93)}100%{transform:none}}
  @keyframes nbWiggle{0%,100%{transform:rotateX(var(--rx)) rotateY(var(--ry)) rotateZ(0)}25%{transform:rotateZ(-12deg)}50%{transform:rotateZ(10deg)}75%{transform:rotateZ(-6deg)}}
  @keyframes nbNod{0%,100%{transform:rotateX(var(--rx))}35%{transform:rotateX(22deg)}70%{transform:rotateX(-6deg)}}
  @keyframes nbDot{0%,100%{transform:translateY(0);opacity:.5}50%{transform:translateY(-3px);opacity:1}}
  @keyframes nbBeat{0%,100%{transform:scale(1)}50%{transform:scale(1.18)}}
  @keyframes nbSpin{to{transform:rotate(360deg)}}
  @keyframes nbZzz{0%{opacity:0;transform:translate(0,6px) scale(.7)}30%{opacity:1}100%{opacity:0;transform:translate(10px,-18px) scale(1.2)}}
  @keyframes nbHeart{0%{opacity:0;transform:translate(0,0) scale(.4)}25%{opacity:1}100%{opacity:0;transform:translate(var(--hx),-46px) scale(1.15)}}
` + `${PANEL_CSS}
  @media (prefers-reduced-motion:reduce){
    #olv-bot .nb-bob,#olv-bot .nb-dots b,#olv-bot .nb-eye{animation:none!important;}
    #olv-bot .nb-head,#olv-bot .nb-face,#olv-bot .nb-eye,#olv-bot-panel,#olv-bot-say{transition:none!important;}
    #olv-bot.hop .nb-bob,#olv-bot.wiggle .nb-head,#olv-bot.nod .nb-head{animation:none!important;}
  }
  #olv-bot .nb-acc{position:absolute;inset:0;pointer-events:none;}
  #olv-bot .nb-acc svg{position:absolute;overflow:visible;filter:drop-shadow(0 2px 2px rgba(20,20,60,.25));}
  #olv-bot .acc-beanie{left:7px;top:-10px;width:54px;}
  #olv-bot .acc-hat{left:36px;top:-27px;width:27px;transform:rotate(16deg);transform-origin:bottom center;}
  #olv-bot .acc-shades{left:12px;top:-2px;width:44px;transform:rotate(-4deg);}
  #olv-bot .acc-lantern{right:-13px;top:32px;width:16px;transform-origin:top center;animation:nbSwing 3s ease-in-out infinite;}
  #olv-bot .acc-moon{left:10px;top:-9px;width:15px;transform:rotate(-20deg);}
  #olv-bot .acc-crown{left:17px;top:-17px;width:34px;transform:rotate(-6deg);}
  #olv-bot .acc-bow{left:40px;top:-8px;width:26px;transform:rotate(18deg);}
  #olv-bot .acc-phones{left:-5px;top:-4px;width:78px;}
  #olv-bot .acc-balloons{right:-8px;top:-60px;width:32px;transform-origin:50% 100%;animation:nbSwing 3.4s ease-in-out infinite;}
  /* ---- الشخصيات: إضاءة وظلال وملمس (فرو/بشرة) وعيون بقزحية ولمعة ---- */
  #olv-bot .nb-skin-b,#olv-bot .nb-skin-f{position:absolute;inset:0;pointer-events:none;}
  #olv-bot .nb-skin-f{z-index:1;}
  #olv-bot .nb-skin-b svg,#olv-bot .nb-skin-f svg,#olv-bot .nb-skin-f span{position:absolute;overflow:visible;}
  #olv-bot:not([data-skin="robot"]) .nb-ear{display:none;}
  #olv-bot:not([data-skin="robot"]) .nb-screen{background:transparent;box-shadow:none;}
  #olv-bot:not([data-skin="robot"]) .nb-screen::after{display:none;}
  #olv-bot:not([data-skin="robot"]){--glow:transparent;}
  #olv-bot:not([data-skin="robot"]) .nb-base{height:9px;bottom:6px;background:radial-gradient(closest-side,rgba(30,25,70,.38),rgba(30,25,70,0));box-shadow:0 0 0 1.5px color-mix(in srgb,var(--ring) 40%,transparent),0 0 12px color-mix(in srgb,var(--ring) 35%,transparent);}
  #olv-bot:where(:not([data-skin="robot"])) .nb-eye{width:11px;height:13px;top:10px;border-radius:50%;background:radial-gradient(circle at 50% 56%,#080504 0 33%,var(--iris,#5b3a1e) 37% 66%,color-mix(in srgb,var(--iris,#5b3a1e) 45%,#000) 72% 100%);box-shadow:0 1px 1.5px rgba(0,0,0,.35),inset 0 2px 1.5px rgba(0,0,0,.35);}
  #olv-bot:where(:not([data-skin="robot"])) .nb-eye.l{left:13px;} #olv-bot:where(:not([data-skin="robot"])) .nb-eye.r{right:13px;}
  #olv-bot:not([data-skin="robot"]) .nb-eye::after,#olv-bot:not([data-skin="robot"]) .nb-eye::before{content:"";position:absolute;border-radius:50%;background:#fff;opacity:0;transition:opacity .2s;}
  #olv-bot:not([data-skin="robot"]) .nb-eye::after{left:2px;top:2.2px;width:4px;height:4px;}
  #olv-bot:not([data-skin="robot"]) .nb-eye::before{right:2.2px;bottom:2.6px;width:1.8px;height:1.8px;}
  #olv-bot:not([data-skin="robot"]):is([data-mood="idle"],[data-mood="curious"],[data-mood="surprised"],[data-mood="worried"],[data-mood="sad"],[data-mood="scared"],[data-mood="nervous"],[data-mood="peek"],[data-mood="think"],[data-mood="shock"]) .nb-eye::after{opacity:.95;}
  #olv-bot:not([data-skin="robot"]):is([data-mood="idle"],[data-mood="curious"],[data-mood="surprised"],[data-mood="worried"],[data-mood="sad"],[data-mood="scared"],[data-mood="nervous"],[data-mood="peek"],[data-mood="think"],[data-mood="shock"]) .nb-eye::before{opacity:.75;}
  #olv-bot:not([data-skin="robot"]) .nb-blush{filter:blur(1.8px);}
  #olv-bot:not([data-skin="robot"]) .nb-gloss{filter:blur(3px);opacity:.55;}
  /* جرو */
  #olv-bot[data-skin="pup"]{--eye:#2b1a10;--iris:#7a4a22;}
  #olv-bot[data-skin="pup"] .nb-shell{background:${FUR("0.42 0.24 0.08", ".5")} 0 0/34px 34px,radial-gradient(120% 110% at 32% 22%,#ffe7bd 0%,#f2b96a 42%,#cf8a3a 82%,#a8682a 100%);background-blend-mode:multiply,normal;box-shadow:inset -7px -9px 14px rgba(110,55,10,.32),inset 4px 5px 10px rgba(255,240,210,.65),0 10px 22px rgba(80,40,10,.25);}
  #olv-bot[data-skin="pup"] .nb-screen{background:radial-gradient(64% 60% at 50% 86%,#fff7ea 0 62%,#f3dcb6 90%,rgba(243,220,182,0) 100%);}
  #olv-bot[data-skin="pup"] .sk-pup-ears{left:-12px;top:4px;width:92px;transform-origin:50% 10%;transition:transform .4s cubic-bezier(.34,1.56,.64,1);filter:drop-shadow(0 2px 2px rgba(60,30,5,.3));}
  #olv-bot[data-skin="pup"]:is([data-mood="happy"],[data-mood="love"],[data-mood="laugh"],[data-mood="surprised"]) .sk-pup-ears{transform:translateY(-3px) scaleY(.9);}
  #olv-bot[data-skin="pup"]:is([data-mood="sad"],[data-mood="worried"],[data-mood="pout"]) .sk-pup-ears{transform:translateY(3px) scaleY(1.08);}
  #olv-bot[data-skin="pup"] .sk-pup-face{left:19px;top:36px;width:30px;filter:drop-shadow(0 1px .6px rgba(90,50,20,.25));}
  #olv-bot[data-skin="pup"] .sk-tongue{opacity:0;transition:opacity .2s;}
  #olv-bot[data-skin="pup"]:is([data-mood="happy"],[data-mood="love"],[data-mood="laugh"]) .sk-tongue{opacity:1;}
  #olv-bot[data-skin="pup"] .sk-spot{left:40px;top:5px;width:17px;height:13px;border-radius:50% 60% 50% 50%;background:radial-gradient(circle at 40% 40%,#a8642c,#8a4f1f);opacity:.55;filter:blur(.4px);}
  #olv-bot[data-skin="pup"] .sk-brows{left:18px;top:19px;width:5px;height:3px;border-radius:50%;background:#e9b277;box-shadow:27px 0 0 #e9b277;opacity:.9;}
  #olv-bot[data-skin="pup"]:not(.talking):not(:is([data-mood="surprised"],[data-mood="shock"],[data-mood="yawn"],[data-mood="chomp"],[data-mood="laugh"])) .nb-mouth{display:none;}
  /* ولد */
  #olv-bot[data-skin="boy"]{--eye:#2a2140;--iris:#6b4423;}
  #olv-bot[data-skin="boy"] .nb-shell{background:${FUR("0.55 0.3 0.18", ".05")} 0 0/26px 26px,radial-gradient(120% 110% at 32% 28%,#ffead6 0%,#f7cfa8 45%,#e5a87c 80%,#c98657 100%);background-blend-mode:multiply,normal;box-shadow:inset -7px -9px 14px rgba(150,75,35,.28),inset 4px 5px 10px rgba(255,245,230,.6),0 10px 22px rgba(80,40,20,.22);}
  #olv-bot[data-skin="boy"] .sk-boy-ears{left:-8px;top:26px;width:84px;filter:drop-shadow(0 1px 1px rgba(120,60,30,.3));}
  #olv-bot[data-skin="boy"] .sk-boy-cap{left:-6px;top:-14px;width:80px;filter:drop-shadow(0 2px 2px rgba(80,30,10,.3));}
  #olv-bot[data-skin="boy"] .sk-freckles{left:15px;top:38px;width:38px;height:4px;background:radial-gradient(circle,#b8703f 1px,transparent 1.3px) 0 0/5px 4px;opacity:.55;}
  #olv-bot[data-skin="boy"] .sk-nose{left:31px;top:34px;width:6px;height:4px;border-radius:50%;background:radial-gradient(circle at 50% 30%,rgba(255,255,255,.5),rgba(190,110,70,.45));}
  #olv-bot[data-skin="boy"] .nb-screen{top:16px;}
  #olv-bot[data-skin="boy"] .nb-mouth{opacity:1;}
  #olv-bot[data-skin="boy"] .nb-blush{background:#f08080;opacity:.45;}
  /* بسّة */
  #olv-bot[data-skin="cat"]{--eye:#2f2a4a;--iris:#d69a1c;}
  #olv-bot[data-skin="cat"] .nb-eye{--iris:#d69a1c;}
  #olv-bot[data-skin="cat"] .nb-shell{background:${FUR("0.3 0.27 0.45", ".42")} 0 0/30px 30px,radial-gradient(120% 110% at 32% 22%,#fbfaff 0%,#d6d0ea 45%,#a69ec8 85%,#8a82b0 100%);background-blend-mode:multiply,normal;box-shadow:inset -7px -9px 14px rgba(60,50,110,.3),inset 4px 5px 10px rgba(255,255,255,.85),0 10px 22px rgba(40,30,90,.22);}
  #olv-bot[data-skin="cat"] .nb-screen{background:radial-gradient(58% 54% at 50% 88%,#fdfcff 0 62%,#e7e3f5 90%,rgba(231,227,245,0) 100%);}
  #olv-bot[data-skin="cat"] .sk-cat-ears{left:-6px;top:-12px;width:80px;transform-origin:50% 100%;transition:transform .35s cubic-bezier(.34,1.56,.64,1);filter:drop-shadow(0 1px 1.5px rgba(40,30,90,.3));}
  #olv-bot[data-skin="cat"] .sk-cat-tufts{left:-8px;top:40px;width:84px;}
  #olv-bot[data-skin="cat"]:is([data-mood="sad"],[data-mood="worried"],[data-mood="scared"],[data-mood="pout"]) .sk-cat-ears{transform:scaleY(.7) translateY(6px);}
  #olv-bot[data-skin="cat"] .sk-cat-face{left:4px;top:34px;width:60px;}
  #olv-bot[data-skin="cat"]:not(.talking):not(:is([data-mood="surprised"],[data-mood="shock"],[data-mood="yawn"],[data-mood="chomp"],[data-mood="laugh"])) .nb-mouth{display:none;}
  #olv-bot[data-skin="cat"] .sk-cat-stripes{left:19px;top:3px;width:30px;filter:blur(.3px);}
  /* فنجان قهوة */
  #olv-bot[data-skin="cup"]{--eye:#5b3a20;--iris:#7a4a2a;}
  #olv-bot[data-skin="cup"] .nb-shell{border-radius:12px 12px 44% 44%/12px 12px 50% 50%;background:linear-gradient(90deg,#d9d5ec 0%,#ffffff 26%,#fbfaff 48%,#ecE9f6 70%,#c4bfdc 100%);box-shadow:inset -5px -7px 12px rgba(60,60,110,.2),inset 0 -2px 0 rgba(255,255,255,.7),0 6px 10px rgba(30,30,80,.18);}
  #olv-bot[data-skin="cup"] .sk-cup-saucer{left:-11px;top:53px;width:90px;filter:drop-shadow(0 3px 3px rgba(30,30,80,.22));}
  #olv-bot[data-skin="cup"] .nb-skin-b{z-index:0;}
  #olv-bot[data-skin="cup"] .sk-cup-handle{right:-14px;top:18px;width:20px;filter:drop-shadow(1px 2px 1.5px rgba(30,30,80,.25));}
  #olv-bot[data-skin="cup"] .sk-cup-top{left:0;top:-6px;width:68px;}
  #olv-bot[data-skin="cup"] .sk-steam{left:14px;top:-30px;width:40px;opacity:.85;filter:blur(.7px);animation:skSteam 2.6s ease-in-out infinite;}
  #olv-bot[data-skin="cup"] .sk-band{left:3px;right:3px;top:47px;height:5px;background:linear-gradient(90deg,#4f46e5,#8b5cf6 50%,#4f46e5);border-radius:3px;opacity:.9;box-shadow:0 1px 0 rgba(255,255,255,.6) inset;}
  #olv-bot[data-skin="cup"] .sk-shine{left:7px;top:10px;width:5px;height:30px;border-radius:4px;background:linear-gradient(180deg,rgba(255,255,255,.95),rgba(255,255,255,0));filter:blur(.6px);}
  #olv-bot[data-skin="cup"] .nb-screen{top:12px;}
  #olv-bot[data-skin="cup"] .nb-mouth{opacity:1;}
  #olv-bot[data-skin="cup"] .nb-gloss{display:none;}
  #olv-bot[data-skin="cup"] .nb-base{opacity:0;}
  #olv-bot[data-skin="cup"] .nb-acc{transform:translateY(-6px);}
  @keyframes skSteam{0%,100%{transform:translateY(0);opacity:.75}50%{transform:translateY(-4px);opacity:.35}}
  @media (prefers-reduced-motion:reduce){#olv-bot .acc-balloons,#olv-bot[data-skin="cup"] .sk-steam{animation:none;}#olv-bot .sk-pup-ears,#olv-bot .sk-cat-ears{transition:none;}}
  @keyframes nbSwing{0%,100%{transform:rotate(7deg)}50%{transform:rotate(-7deg)}}
  #olv-bot.drop .nb-base{box-shadow:0 0 0 3px var(--gold),0 0 26px var(--gold);}
  #olv-bot.drop::after{content:"فلّت الفاتورة";position:absolute;bottom:100%;left:50%;transform:translateX(-50%);white-space:nowrap;background:var(--ink-2);color:var(--paper);border:1px solid var(--hair);border-radius:10px;padding:4px 8px;font:700 12px Tajawal,sans-serif;direction:rtl;}
  @media (prefers-reduced-motion:reduce){#olv-bot .acc-lantern{animation:none;}}
`;

  const HEART = `<svg viewBox="0 0 24 24" width="100%" height="100%"><path fill="#ff6fa8" d="M12 21s-7.5-4.6-9.6-9.2C.8 8.2 3 4.5 6.6 4.5c2.1 0 3.6 1.2 5.4 3.2 1.8-2 3.3-3.2 5.4-3.2 3.6 0 5.8 3.7 4.2 7.3C19.5 16.4 12 21 12 21z"/></svg>`;
  const BODY = `<span class="nb-stage"><span class="nb-bob"><span class="nb-head">
      <span class="nb-ear l"></span><span class="nb-ear r"></span>
      <span class="nb-skin-b" aria-hidden="true"></span><span class="nb-shell"></span>
      <span class="nb-screen"><span class="nb-face">
        <span class="nb-eye l"><i>${HEART}</i></span><span class="nb-eye r"><i>${HEART}</i></span>
        <span class="nb-blush l"></span><span class="nb-blush r"></span>
        <span class="nb-mouth"></span><span class="nb-dots"><b></b><b></b><b></b></span>
      </span></span>
      <span class="nb-gloss"></span><span class="nb-skin-f" aria-hidden="true"></span><span class="nb-acc" aria-hidden="true"></span>
    </span></span><span class="nb-base"></span></span>
    <span class="nb-zzz">z z</span><span class="nb-hearts"></span><span class="bdg"></span>`;

  let bot, say, panel, mood = "idle", base = "idle", result = null, loading = null, history = [], fixActs = new Map(), canFix = false;
  let asking = false, lastMetric = null;
  let lastAct = Date.now(), transientT = 0;


  // ---------------- المشاعر ----------------
  // base = المزاج الأساسي (من نتيجة الفحص: قلقان، فضولي، مبسوط)، والمشاعر المؤقتة (فرح، حب، مفاجأة، غمزة، دوخة...)
  // بترجع للأساسي لحالها. لما ما حدا يلمس شي بينعس وبعدين بينام، وأول حركة بيصحى مفاجأ ومبسوط.
  const ALIAS = { alert: "worried" };
  const BUSY = ["sleep", "sleepy", "think", "dizzy"];
  function show(m) { mood = m; if (bot) bot.dataset.mood = m; }
  function setMood(m) { m = ALIAS[m] || m; base = m; clearTimeout(transientT); transientT = 0; show(m); }
  // حالة شغل (تفكير): بتلغي أي شعور مؤقت حتى ما يرجّع المزاج قبل ما يخلص الشغل
  function busy(m) { clearTimeout(transientT); transientT = 0; show(m); }
  function feel(m, ms = 1400) {
    if (!bot) return;
    clearTimeout(transientT);
    show(ALIAS[m] || m);
    transientT = setTimeout(() => { transientT = 0; show(base); }, ms);
  }
  function pulse(cls, ms) {
    if (reduce || !bot) return;
    bot.classList.remove(cls); void bot.offsetWidth; bot.classList.add(cls);
    setTimeout(() => bot && bot.classList.remove(cls), ms);
  }
  function hearts(n = 5) {
    if (reduce || !bot) return;
    const box = bot.querySelector(".nb-hearts");
    for (let i = 0; i < n; i++) {
      const h = document.createElement("span");
      h.textContent = "♥";
      h.style.setProperty("--hx", (Math.random() * 44 - 22).toFixed(0) + "px");
      h.style.animationDelay = i * 110 + "ms";
      box.appendChild(h);
      setTimeout(() => h.remove(), 1700 + i * 110);
    }
  }
  function blinkLoop() {
    if (!bot) return;
    if (!["happy", "love", "sleep", "sleepy", "dizzy", "wink"].includes(mood) && !document.hidden) {
      bot.classList.add("blink"); setTimeout(() => bot && bot.classList.remove("blink"), 120);
      if (Math.random() < .25) setTimeout(() => { bot.classList.add("blink"); setTimeout(() => bot.classList.remove("blink"), 110); }, 240);
    }
    setTimeout(blinkLoop, 2400 + Math.random() * 3600);
  }
  // لف الراس لعند نقطة: الكرة بتلف 3D والعيون بتتحرك جوّا الشاشة
  const clamp = (v) => Math.max(-1, Math.min(1, v));
  function lookAt(x, y) {
    if (!bot || reduce || BUSY.includes(mood) || bot.classList.contains("dragging")) return;
    const r = bot.getBoundingClientRect();
    const nx = clamp((x - (r.left + r.width / 2)) / 320), ny = clamp((y - (r.top + r.height / 2)) / 260);
    bot.style.setProperty("--ry", (nx * 28).toFixed(1) + "deg");
    bot.style.setProperty("--rx", (-ny * 18).toFixed(1) + "deg");
    bot.style.setProperty("--fx", (nx * 5).toFixed(1) + "px");
    bot.style.setProperty("--fy", (ny * 3).toFixed(1) + "px");
  }
  function lookAhead() { if (!bot) return; ["--ry", "--rx", "--fx", "--fy"].forEach((k) => bot.style.removeProperty(k)); }
  let rafLook = 0, lastPt = null;
  function onMove(e) {
    lastPt = e;
    activity();
    if (rafLook) return;
    rafLook = requestAnimationFrame(() => { rafLook = 0; if (!glancing && !(panel && panel.classList.contains("on"))) lookAt(lastPt.clientX, lastPt.clientY); });
  }
  // نعس ونوم وصحيان
  function activity() {
    lastAct = Date.now();
    if (mood === "sleep" || mood === "sleepy") wake();
  }
  function wake() {
    if (!bot) return;
    const wasAsleep = mood === "sleep";
    show(base);
    if (wasAsleep) { feel("surprised", 650); setTimeout(() => { feel("happy", 1300); pulse("hop", 600); }, 650); speak("آه! صحيت. أنا هون إذا بدك إشي", 2600); }
  }
  let glancing = false;
  function lifeTick() {
    if (!bot || document.hidden) return;
    const idle = Date.now() - lastAct;
    const open = panel && panel.classList.contains("on");
    if (open || transientT || mood === "think") return;
    if (idle > 100e3) { if (mood !== "sleep") { lookAhead(); show("sleep"); } return; }
    if (idle > 50e3) { if (mood !== "sleepy") { lookAhead(); show("sleepy"); } return; }
  }
  // تصرفات صغيرة عشوائية وهو صاحي وفاضي: يتلفّت، يميل راسه فضولي، يهز راسه
  function microLoop() {
    setTimeout(microLoop, 7000 + Math.random() * 7000);
    if (!bot || document.hidden || reduce || transientT || BUSY.includes(mood) || (panel && panel.classList.contains("on"))) return;
    const pick = Math.random();
    if (pick < .45) {
      glancing = true;
      lookAt(Math.random() * innerWidth, Math.random() * innerHeight * .7);
      setTimeout(() => { glancing = false; if (lastPt) lookAt(lastPt.clientX, lastPt.clientY); else lookAhead(); }, 1300);
    } else if (pick < .7) feel("curious", 1500);
    else if (pick < .85) pulse("nod", 700);
    else { bot.classList.add("blink"); setTimeout(() => bot.classList.remove("blink"), 110); }
  }
  // بيتفاعل مع اللي بيصير بالصفحة: حفظ ناجح = بينبسط، غلطة = بيزعل
  function hookToasts() {
    const orig = window.olvToast;
    if (typeof orig !== "function" || orig.__bot) return;
    const wrapped = function (msg, opts) {
      try {
        const t = opts && opts.type;
        dispatchEvent(new CustomEvent("olv-bot:toast", { detail: { type: t, msg: String(msg || "") } }));
        if (t === "ok") { feel(Math.random() < .3 ? "love" : "happy", 1500); pulse("hop", 600); soonWatch(); }
        else if (t === "danger") { feel("sad", 1900); pulse("wiggle", 700); }
        else if (!BUSY.includes(mood)) feel("curious", 900);
      } catch (_) { /* الرفيق مش أساسي */ }
      return orig.apply(this, arguments);
    };
    wrapped.__bot = true;
    window.olvToast = wrapped;
  }
  function greet() {
    const k = "olv_bot_hi_" + today();
    if (localStorage.getItem(k)) return false;
    localStorage.setItem(k, "1");
    const h = new Date().getHours();
    const msg = h < 5 ? "سهرانين الليلة! أنا صاحي معك" : h < 12 ? "صباح الخير! اكبس عليّ وبفحصلك أي صفحة" : h < 18 ? "أهلين! اكبس عليّ وبراجعلك أرقام الصفحة" : "مسا الخير! بدك أراجعلك أرقام اليوم؟";
    // بيتذكّرك (bot-alive.js): بالاسم، وإذا غبت يومين أو أكتر بيشتاقلك
    setTimeout(() => {
      let w = null;
      try { w = window.__olvBotAlive && window.__olvBotAlive.welcome(); } catch (_) { /* */ }
      if (w && w.miss) { feel("love", 2600); hearts(7); pulse("hop", 600); speak(w.text, 5000); return; }
      feel("happy", 1800); pulse("hop", 600); speak(w ? w.text : msg, 4500);
    }, 1500);
    return true;
  }
  // kind: "alert" = تنبيه بينكبس عليه (بيفتح النافذة)، "must" = لازم ينحكى حتى لو «قليل الحكي»
  let holdSay = 0;
  function speak(text, ms = 5000, kind = "") {
    if (!say || !bot || panel && panel.classList.contains("on")) return;
    if (quiet() && !kind) return; // «قليل الحكي»: بيحكي التنبيهات والتذكيرات بس
    if (Date.now() < holdSay && kind !== "alert" && kind !== "fix") return; // في كلام مهم لسا ظاهر
    if (kind === "must") holdSay = Date.now() + ms;
    say.textContent = text;
    say.classList.toggle("act", kind === "alert" || kind === "fix");
    say.dataset.hint = kind === "fix" && say._fixLabel ? "اكبس هون: " + say._fixLabel : "اكبس لتشوف التصحيح";
    if (kind !== "fix") say._fix = null;
    const r = bot.getBoundingClientRect();
    say.style.bottom = (innerHeight - r.top + 8) + "px";
    if (r.left + r.width / 2 > innerWidth / 2) { say.style.right = Math.max(8, innerWidth - r.right) + "px"; say.style.left = "auto"; }
    else { say.style.left = Math.max(8, r.left) + "px"; say.style.right = "auto"; }
    say.classList.add("on");
    if (prefs().voice === "always" && kind) speakAloud(text);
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
    const old = b ? (area ? (b.byArea[area] || 0) : Object.values(b.byArea).reduce((t, x) => t + x, 0)) : 0;
    const n = Math.max(old, liveActive().filter((a) => a.sev !== "low").length);
    el.textContent = n > 9 ? "9+" : String(n);
    el.classList.toggle("on", n > 0);
    el.setAttribute("aria-hidden", "true");
    bot.setAttribute("aria-label", "المدقق الذكي: افحص " + pageName() + (n ? ` (${n} ملاحظات)` : ""));
    return n;
  }

  // ---------------- الفحص ----------------
  const today = () => (typeof olvToday === "function" ? olvToday() : new Date().toISOString().slice(0, 10));
  const CACHE = "olv_audit_bot_cache_v2";
  async function check(force) {
    if (loading) return loading;
    if (!force && result && Date.now() - result.at < 10 * 60e3) return result;
    if (!force) {
      try {
        const c = JSON.parse(localStorage.getItem(CACHE) || "null");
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
      try { localStorage.setItem(CACHE, JSON.stringify(result)); } catch (_) { /* كبيرة؟ بنكمّل بدون */ }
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
    // فوق الرفيق أو تحته، وين في مساحة أكتر، وما بتطلع برّا الشاشة أبداً
    const above = r.top - 24, below = innerHeight - r.bottom - 24;
    if (above >= Math.min(640, below) || above >= 420) {
      panel.style.bottom = (innerHeight - r.top + 12) + "px"; panel.style.top = "auto";
      panel.style.maxHeight = Math.max(240, Math.min(640, above)) + "px";
      panel.style.transformOrigin = onRight ? "bottom right" : "bottom left";
    } else {
      panel.style.top = (r.bottom + 12) + "px"; panel.style.bottom = "auto";
      panel.style.maxHeight = Math.max(240, Math.min(640, below)) + "px";
      panel.style.transformOrigin = onRight ? "top right" : "top left";
    }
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
    const ign = canFix && r.key ? `<div class="bp-ign"><button type="button" data-bign="${esc(r.key)}" data-t="right">أنا صح، مش غلط</button><button type="button" data-bign="${esc(r.key)}" data-t="ignore">تجاهلها</button></div>` : "";
    return `<div class="bp-r" data-label="${esc(r.label)}"><div class="l"><span>${esc(r.label)}</span><span class="v">${r.amount ? money(r.amount) : ""}</span></div>${r.sub ? `<small>${esc(r.sub)}</small>` : ""}${fix}${ign}</div>`;
  }
  // ---- كل صفحة إلها شغلها: الأزرار والبطاقات والتنبيهات حسب الصفحة اللي الرفيق فيها ----
  const HOME = !area;
  const PAGE_CHIPS = {
    home: ["مين تأخر على البصمة؟", "قديش بعنا اليوم؟", "قديش دفعنا اليوم؟", "خطة اليوم", "جرد اليوم", "تقرير الأسبوع"],
    sales: ["قديش بعنا اليوم؟", "متوسط الفاتورة مبارح", "طرق الدفع اليوم", "ليش المبيعات هيك؟", "هندسة المنيو"],
    drawer: ["مين بيلغي كتير؟", "قديش بعنا اليوم؟", "ليش المبيعات هيك؟"],
    suppliers: ["شو رح يخلص؟", "جرد اليوم", "تقرير الأسبوع"],
    expenses: ["مين تأخر على البصمة؟", "قديش دفعنا اليوم؟", "المصروفات آخر 7 أيام", "تقرير الأسبوع"],
    cost: ["جرد اليوم", "شو رح يخلص؟", "هندسة المنيو"],
  };
  const PAGE_FIRST = { "item-cards.html": "هندسة المنيو", "food-cost.html": "هندسة المنيو", "recipes.html": "هندسة المنيو", "product-recipes.html": "هندسة المنيو", "purchase-orders.html": "شو رح يخلص؟" };
  function chipsHtml() {
    let list = (PAGE_CHIPS[area || "home"] || PAGE_CHIPS.home).slice();
    const f = PAGE_FIRST[page];
    if (f) list = [f, ...list.filter((x) => x !== f)];
    list.push("شو أهم شي لازم أصلّحه هون؟", `اشرحلي أرقام ${area ? AREA_LABEL[area] : "المحل"} ببساطة`);
    return `<div class="bp-sugg">${list.map((t) => `<button type="button">${esc(t)}</button>`).join("")}</div>`;
  }
  // منطقة التنبيه (بعض التنبيهات مكتوبة بأسماء ثانية)
  const ALERT_AREA = { cash: "drawer", expense: "expenses" };
  const alertArea = (a) => ALERT_AREA[a.area] || a.area;
  const forPage = (a) => !area || alertArea(a) === area || (area === "suppliers" && alertArea(a) === "cost");
  // سطر أول بيحكي شو الرفيق بيعمل بهالصفحة
  const PAGE_HELLO = {
    sales: "بهالصفحة براقب المبيعات: الإلغاءات والخصومات ووتيرة اليوم، وبقلّك ليش اليوم أحسن أو أضعف.",
    drawer: "بهالصفحة براقب الدرج: العجز والزيادة، والإلغاءات اللي بتأثر عليه.",
    suppliers: "بهالصفحة براقب الموردين والمشتريات: الدفعات المكررة، غلاء الأسعار، والمواد اللي قربت تخلص.",
    expenses: "بهالصفحة براقب المصروفات والرواتب: المكرر، التواريخ الغلط، والمصروف الأكبر من العادة.",
    cost: "بهالصفحة براقب المخزون والتكلفة: شو انصرف، شو باقي، وشو لازم ينعدّ اليوم.",
  };
  function stockMiniHtml() {
    const r = brain.stockD;
    if (!r || !r.items || !r.items.length) return "";
    const bad = r.items.filter((x) => x.bad).length;
    return `<div class="bp-fc">${icon("clipboard")}<span>${r.due.length ? `${r.due.length} مواد مهمة لازم تنعدّ اليوم${bad ? ` (${bad} منهم رصيدهم سالب)` : ""}. <a href="${esc(countHref(r))}">جرد هالمواد</a>` : "أهم المواد انعدّت اليوم."}</span></div>`;
  }
  function topHtml() {
    let h = "";
    if (area && PAGE_HELLO[area]) h += `<div class="bp-fc">${icon("sparkle")}<span>${esc(PAGE_HELLO[area])}</span></div>`;
    return h + liveHtml();
  }
  function refreshTop() {
    const el = panel && panel.querySelector(".bp-top");
    if (el) el.innerHTML = topHtml();
  }
  // نتيجة فحص آخر 30 يوم (بتوصل بعد ما النافذة تفتح، فما بنستناها)
  function findHtml() {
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
        return `<div class="bp-f ${esc(f.sev)}" data-ftitle="${esc(f.title)}"><h4>${esc(f.title)}<span>${f.count} ${f.count === 1 ? "حالة" : "حالات"}${f.amount > 0 ? " · " + money(f.amount) : ""}</span></h4>
          ${f.rows.slice(0, 3).map(rowHtml).join("")}
          ${more > 0 ? `<a class="bp-more" href="audit.html">+${more} حالات كمان بالمدقق الكامل</a>` : ""}</div>`;
      }).join("");
      if (mine.length > 6) html += `<a class="bp-more" href="audit.html">+${mine.length - 6} ملاحظات كمان</a>`;
      if (others) html += `<small style="display:block;color:var(--muted);font-size:12.5px;margin:2px 0 8px;">وفي ${others} ملاحظات بأقسام ثانية، بتلاقيهم بالمدقق الكامل.</small>`;
    }
    return { html, score, mine };
  }
  function fillFindings(first) {
    const el = panel && panel.querySelector(".bp-find");
    if (!el || !result) return;
    const f = findHtml();
    el.innerHTML = f.html;
    requestAnimationFrame(() => { const i = el.querySelector(".bp-score i"); if (i) i.style.width = f.score + "%"; });
    panel.querySelector(".bp-h small").textContent = "فحصت " + pageName() + (area ? " (" + AREA_LABEL[area] + ")" : "") + " · آخر 30 يوم";
    if (!first) return;
    const high = f.mine.some((x) => x.sev === "high");
    setMood(baseFromLive() || (f.mine.length ? (high ? "worried" : "curious") : "happy"));
    if (!f.mine.length) { feel("love", 1600); hearts(6); pulse("hop", 650); } else if (high) pulse("wiggle", 750);
    showBadge();
  }
  // النافذة بتنفتح فوراً بشغل الصفحة، وفحص الـ 30 يوم بيعبّي مكانه لما يخلص
  function render() {
    if (!panel) return;
    const body = panel.querySelector(".bp-b");
    const chat = body.querySelector(".bp-chat");
    fixActs.clear();
    body.innerHTML = `<div class="bp-top">${topHtml()}</div><div class="bp-find">${result ? "" : `<div class="bp-wait">عم راجع أرقام ${area ? esc(AREA_LABEL[area]) : "المحل"} لآخر 30 يوم…</div>`}</div>${chipsHtml()}<div class="bp-chat" role="log" aria-label="محادثة الرفيق"></div>`;
    if (chat) body.querySelector(".bp-chat").replaceWith(chat);
    if (result) fillFindings(true);
  }
  async function openPanel() {
    if (!panel) buildPanel();
    panel.hidden = false;
    placePanel();
    requestAnimationFrame(() => panel.classList.add("on"));
    if (say) say.classList.remove("on");
    bot.setAttribute("aria-expanded", "true");
    requestAnimationFrame(() => { const pr = panel.getBoundingClientRect(); lookAt(pr.left + pr.width / 2, pr.top + pr.height / 2); });
    panel.querySelector(".bp-h small").textContent = pageName() + (area ? " · " + AREA_LABEL[area] : "");
    render();
    if (result && Date.now() - result.at < 10 * 60e3) return;
    try {
      await check(false);
      if (panel.classList.contains("on")) fillFindings(true); else { show(base); showBadge(); }
    } catch (err) {
      setMood("worried"); feel("sad", 1800);
      const el = panel.querySelector(".bp-find");
      if (el) el.innerHTML = `<div class="bp-err">ما قدرت أفحص هلأ: ${esc((err && err.message) || err)}</div>`;
    }
  }
  function closePanel() {
    if (!panel) return;
    panel.classList.remove("on");
    bot.setAttribute("aria-expanded", "false");
    setTimeout(() => { if (!panel.classList.contains("on")) panel.hidden = true; }, 260);
    if (mood === "think") show(base);
  }
  function bubble(kind, text) {
    let chat = panel.querySelector(".bp-chat");
    if (!chat) {
      chat = document.createElement("div");
      chat.className = "bp-chat";
      chat.setAttribute("role", "log");
      chat.setAttribute("aria-label", "محادثة الرفيق");
      panel.querySelector(".bp-b").appendChild(chat);
    }
    const el = document.createElement("div");
    el.className = "bp-msg " + kind;
    el.textContent = text;
    chat.appendChild(el);
    el.scrollIntoView({ block: "nearest", behavior: reduce ? "auto" : "smooth" });
    return el;
  }
  const TOOL_REPORTS = new Map([
    ["sales_summary", { href: "sales.html", label: "المبيعات" }],
    ["item_sales", { href: "item-sales.html", label: "مبيعات الأصناف" }],
    ["expenses", { href: "reports.html", label: "التقارير المالية" }],
    ["suppliers", { href: "suppliers.html", label: "المورّدين" }],
    ["purchases", { href: "purchase-invoices.html", label: "فواتير المشتريات" }],
    ["stock", { href: "inventory.html", label: "المخزون" }],
    ["staff", { href: "attendance.html", label: "الحضور" }],
    ["cash_closings", { href: "cash-register.html", label: "الخزينة" }],
    ["products", { href: "item-cards.html", label: "بطاقات الأصناف" }],
  ]);
  function answerLinks(message, sources) {
    if (!sources.length) return;
    const wrap = document.createElement("div");
    wrap.className = "bp-links";
    for (const { href, label } of sources) {
      const link = document.createElement("a");
      link.href = href;
      link.textContent = label;
      wrap.appendChild(link);
    }
    message.appendChild(wrap);
    message.scrollIntoView({ block: "nearest", behavior: reduce ? "auto" : "smooth" });
  }
  async function ask(q, opts = {}) {
    q = String(q || "").trim();
    if (!q || asking) return;
    const input = panel.querySelector(".bp-ask input[type=text]");
    const submit = panel.querySelector(".bp-ask button[type=submit]");
    input.value = "";
    submit.disabled = asking = true;
    let pending = null;
    try {
      if (await runCommand(q, opts)) return;
      lastMetric = null;
      bubble("me", q);
      pending = bubble("ai", "عم فكّر…");
      busy("think");
      if (!result) { await check(false); render(); }
      await ensureAudit();
      const ctx = `(المالك فاتح صفحة «${pageName()}»${area ? "، قسم " + AREA_LABEL[area] : ""}، وبيسأل عنها) `;
      const r = await olvAuditCallAI(window.supabaseClient, { mode: "ask", facts: result.facts, question: (ctx + q).slice(0, 400), history: history.slice(-6) });
      pending.textContent = r.answer || "ما طلع جواب، جرّب صياغة ثانية.";
      const tools = Array.isArray(r.tools) ? r.tools : [];
      answerLinks(pending, [...new Set(tools)].map((key) => TOOL_REPORTS.get(key)).filter(Boolean));
      if (opts.voice || prefs().voice === "always") speakAloud(r.answer || "");
      history.push({ role: "user", text: q }, { role: "assistant", text: r.answer || "" });
      show(base); feel("happy", 1400); pulse("nod", 700);
    } catch (err) {
      const message = (err && err.message) || String(err);
      if (pending) pending.textContent = message;
      else pending = bubble("ai", message);
      pending.classList.add("err");
      show(base); feel("sad", 1600);
    } finally {
      submit.disabled = asking = false;
    }
  }
  function buildPanel() {
    panel = document.createElement("section");
    panel.id = "olv-bot-panel";
    panel.hidden = true;
    panel.setAttribute("role", "dialog");
    panel.setAttribute("aria-label", "المدقق الذكي");
    panel.innerHTML = `
      <div class="bp-h"><div class="t"><b class="bp-name"></b><small></small></div><button type="button" class="bp-x bp-gear" aria-label="إعدادات الرفيق" title="اسمه ولونه وكثرة حكيه">${icon("gear")}</button><button type="button" class="bp-x" aria-label="سكّر">${icon("x")}</button></div>
      <div class="bp-b"></div>
      <div class="bp-set" hidden></div>
      <form class="bp-ask"><button type="button" class="bp-mic bp-cam" aria-label="صوّر فاتورة مورّد" title="صوّر فاتورة مورّد وأنا بعبّيها">${CAM_SVG}</button><input type="file" class="bp-file" accept="image/*,application/pdf" multiple hidden>${MIC_OK ? `<button type="button" class="bp-mic" aria-label="احكي بصوتك" title="احكي بصوتك">${MIC_SVG}</button>` : ""}<input type="text" placeholder="اسألني، أو قلّي «سجّل مصروف غاز 12»…" aria-label="سؤالك أو أمرك للمدقق" maxlength="300"><button class="btn gold" type="submit">اسأل</button></form>
      <div class="bp-foot"><a href="audit.html">${icon("sparkle")}<span>الفحص الكامل لكل البرنامج</span></a></div>`;
    document.body.appendChild(panel);
    panel.querySelector(".bp-x:not(.bp-gear)").addEventListener("click", closePanel);
    panel.querySelector(".bp-gear").addEventListener("click", toggleSettings);
    const mic = panel.querySelector(".bp-mic:not(.bp-cam)");
    if (mic) mic.addEventListener("click", () => listen(mic));
    const file = panel.querySelector(".bp-file");
    panel.querySelector(".bp-cam").addEventListener("click", () => file.click());
    file.addEventListener("change", () => { const f = [...file.files]; file.value = ""; if (f.length) takeInvoice(f); });
    panel.addEventListener("submit", (e) => {
      const f = e.target.closest(".bp-tadd");
      if (!f) return;
      e.preventDefault();
      const inp = f.querySelector("input");
      if (addTask(inp.value)) { inp.value = ""; refreshTasks(); }
    });
    applyPrefs();
    panel.querySelector(".bp-ask").addEventListener("submit", (e) => { e.preventDefault(); ask(panel.querySelector(".bp-ask input[type=text]").value); });
    panel.addEventListener("click", (e) => {
      const s = e.target.closest(".bp-sugg button");
      if (s) { ask(s.textContent); return; }
      const dis = e.target.closest("[data-ldis]");
      if (dis) { dismissLive(dis.dataset.ldis); return; }
      const bi = e.target.closest("[data-bign]");
      if (bi) { const f = bi.closest(".bp-f"); markIgnore(bi, { k: bi.dataset.bign, t: bi.dataset.t, label: ((f && f.dataset.ftitle) ? f.dataset.ftitle + ": " : "") + (bi.closest(".bp-r").dataset.label || "") }); return; }
      const lr = e.target.closest("[data-lright]");
      if (lr) { const a = liveAlerts.find((x) => x.key === lr.dataset.lright); markIgnore(lr, { k: a?.auditKey || ("live:" + olvLiveStable(lr.dataset.lright)), t: "right", label: a ? a.title + ": " + a.label : lr.dataset.lright }, null, lr.dataset.lright); return; }
      const tk = e.target.closest("[data-task]");
      if (tk) { toggleTask(tk.dataset.task); return; }
      const td = e.target.closest("[data-tdel]");
      if (td) { delTask(td.dataset.tdel); return; }
      const fb = e.target.closest("[data-bfix]");
      if (fb) {
        ensureAudit().then(() => olvAuditApplyFix(window.supabaseClient, fixActs.get(fb.dataset.bfix), fb, async () => {
          result = null; try { localStorage.removeItem(CACHE); } catch (_) { /* */ }
          busy("think");
          try { await watch(true); await check(true); render(); feel("love", 1800); hearts(); speak("تسلم إيدك! صار أحسن", 2600); } catch (_) { show(base); }
        }));
      }
    });
  }


  // ---------------- العين الحيّة: تنبيهات هلأ، مزاج اليوم، ملخص الصبح، تذكير المسا ----------------
  // كل 4 دقايق (والصفحة ظاهرة) وبعد كل حفظ ناجح بثانيتين: بيجيب آخر 3 أيام بس (live-watch.js) وبيحكي الجديد.
  const WATCH_MS = 4 * 60e3;
  const SEEN_KEY = "olv_live_seen_v1", DIS_KEY = "olv_live_dismissed_v1", REM_KEY = "olv_live_rem_at";
  let liveAlerts = [], dayMood = null, lastWatch = 0, watching = null, soonT = 0;
  const liveCache = {};
  const readJ = (k, d) => { try { return JSON.parse(localStorage.getItem(k) || "null") || d; } catch (_) { return d; } };
  const writeJ = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (_) { /* */ } };
  function prefs() { return Object.assign({ debtLimit: 300, talk: "normal", voice: "always", voiceName: "Achird" }, readJ("olv_bot_prefs_v1", {})); }
  function quiet() { return prefs().talk === "quiet"; }
  function liveActive() {
    const dis = readJ(DIS_KEY, {});
    const ign = new Set(ignList().map((x) => x.k));
    const now = Date.now();
    return liveAlerts.filter((a) => {
      const st = olvLiveStable(a.key), at = dis[st] || dis[a.key];
      return !(at && now - at < Math.max(olvLiveHold(a.key, a.sev), 20 * 3600e3)) && !ign.has(a.auditKey) && !ign.has("live:" + a.key) && !ign.has("live:" + st);
    });
  }
  function baseFromLive() {
    if (liveActive().some((a) => a.sev === "high")) return "worried";
    if (dayMood && ["record", "great", "good"].includes(dayMood.state)) return "happy";
    return null;
  }
  function liveHtml() {
    let h = "";
    if (dayMood && dayMood.text && (HOME || area === "sales" || area === "drawer")) h += `<div class="bp-day">${icon("sparkle")}<span>${esc(dayMood.text)}</span></div>`;
    if (HOME) h += planHtml() + goalsHtml() + forecastHtml() + learnedHtml();
    else if (area === "sales") h += goalsHtml() + forecastHtml();
    else if (area === "cost" || area === "suppliers") h += stockMiniHtml();
    const all = liveActive(), act = all.filter(forPage), rest = all.length - act.length;
    if (act.length) {
      h += `<div class="bp-live"><h4><i></i>${area ? "تنبيهات هالقسم" : "تنبيهات هلأ"} <small style="color:var(--muted);font-weight:600">(${act.length})</small></h4>${act.slice(0, 5).map((a) =>
        rowHtml({ label: a.title + ": " + a.label, sub: a.sub, amount: a.amount, fix: a.fix }) + `<div class="bp-ign"><button type="button" data-ldis="${esc(a.key)}">تمام، شفته</button>${a.sev === "high" ? "" : `<button type="button" data-lright="${esc(a.key)}" data-t="right">أنا صح، مش غلط</button>`}</div>`).join("")}</div>`;
    }
    if (area && rest) h += `<small style="display:block;color:var(--muted);font-size:12.5px;margin:-4px 2px 10px;">وفي ${rest} ${rest === 1 ? "تنبيه" : "تنبيهات"} بأقسام ثانية، بتشوفهم من الرئيسية.</small>`;
    return h + (HOME ? tasksHtml() : "");
  }
  function dismissLive(key) {
    const dis = readJ(DIS_KEY, {});
    const now = Date.now();
    Object.keys(dis).forEach((k) => { if (now - dis[k] > 7 * 864e5) delete dis[k]; });
    dis[olvLiveStable(key)] = now;
    writeJ(DIS_KEY, dis);
    learnDismiss(key);
    setMood(baseFromLive() || "idle");
    if (panel && panel.classList.contains("on")) refreshTop();
    showBadge();
    feel("happy", 900); pulse("nod", 700);
  }
  function soonWatch() { clearTimeout(soonT); soonT = setTimeout(() => watch(true), 2500); }
  async function watch(force) {
    if (watching) return watching;
    if (!force && Date.now() - lastWatch < 60e3) return;
    lastWatch = Date.now();
    watching = (async () => {
      try {
        await ensureLive();
        const db = window.supabaseClient;
        const d = await olvLiveLoad(db, { cache: liveCache });
        lastD = d;
        let extra = [];
        try { extra = await brainAlerts(db, d); } catch (e) { console.warn("[olv-bot] عقل الرفيق:", e); }
        const RANK = { high: 0, mid: 1, low: 2 };
        liveAlerts = [...olvLiveAlerts({ ...d, now: Date.now(), debtLimit: prefs().debtLimit }), ...extra]
          .map((x, i) => [x, i]).sort((a, b) => (RANK[a[0].sev] ?? 1) - (RANK[b[0].sev] ?? 1) || a[1] - b[1]).map(([x]) => x);
        let bl = null;
        try { bl = await olvLiveBaseline(db, d.today); } catch (_) { /* المزاج مش أساسي */ }
        const nowMin = Math.round((Date.now() - Date.parse(d.today + "T00:00:00Z")) / 60000);
        dayMood = bl ? olvLiveDayMood({ today: d.today, todaySales: d.todaySales, past: bl.past, nowMin }) : null;
        window.__olvBotDay = dayMood;
        await react(d, bl);
      } catch (e) { console.warn("[olv-bot] العين الحيّة:", e); }
    })();
    try { await watching; } finally { watching = null; }
  }
  // بيتصرّف حسب النتيجة: حكي واحد بالمرة، الأهم أول (تنبيه جديد > تذكير الدرج > ملخص الصبح > مزاج اليوم)
  async function react(d, bl) {
    const active = liveActive();
    let { fresh, seen } = olvLiveFresh(active, readJ(SEEN_KEY, {}));
    fresh.forEach((a) => { seen[olvLiveTopic(a.key)] = Date.now(); });
    writeJ(SEEN_KEY, seen);
    const nb = baseFromLive();
    const badge = showBadge();
    if (!BUSY.includes(mood) && !transientT) setMood(nb || (badge ? "worried" : "idle")); else base = nb || base;
    const open = panel && panel.classList.contains("on");
    if (open) { refreshTop(); return; }
    const muted = mutedTypes();
    // تنبيهات الصفحة اللي إنت فيها أول (والمهم دايماً أول)
    const RK = { high: 0, mid: 1, low: 2 };
    const loud = fresh.filter((a) => a.sev === "high" || !muted.has(olvBrainType(a.key)))
      .map((a, i) => [a, i]).sort((x, y) => (RK[x[0].sev] === 0 ? 0 : 1) - (RK[y[0].sev] === 0 ? 0 : 1) || (forPage(y[0]) ? 1 : 0) - (forPage(x[0]) ? 1 : 0) || x[1] - y[1]).map(([a]) => a);
    if (loud.length) {
      const top = loud[0];
      fresh = loud;
      setTimeout(() => dispatchEvent(new CustomEvent("olv-bot:alerts", { detail: loud })), 1600);
      feel("surprised", 600);
      setTimeout(() => { pulse("wiggle", 700); speak(top.text + (fresh.length > 1 ? ` (و${fresh.length - 1} كمان)` : ""), 9000, "alert"); }, 600);
      return;
    }
    const h = olvLiveAmmanHour();
    const rem = olvLiveCloseReminder({ ammanHour: h, todaySales: d.todaySales, closings: d.closings, today: d.today });
    if (rem && Date.now() - Number(localStorage.getItem(REM_KEY) || 0) > 45 * 60e3) {
      localStorage.setItem(REM_KEY, String(Date.now()));
      feel("curious", 1600); pulse("nod", 700);
      speak(rem.text, 8000, "must");
      return;
    }
    if (await morningAttendanceNudge(d.today, h)) return;
    if (goalCheer(d)) return;
    if (pageHint(d)) return;
    const bk = "olv_live_brief_" + d.today;
    if (h >= 6 && h < 15 && bl && !localStorage.getItem(bk)) {
      localStorage.setItem(bk, "1");
      const y = (d.salesYesterday || []).filter((s) => s.status !== "voided").reduce((t, s) => t + (Number(s.cash_amount) || 0) + (Number(s.card_amount) || 0) + (Number(s.delivery_amount) || 0), 0);
      const yd = new Date(Date.parse(d.today + "T12:00:00Z") - 864e5);
      const dayName = new Intl.DateTimeFormat("ar", { weekday: "long", timeZone: "UTC" }).format(yd);
      feel("happy", 1800); pulse("hop", 600);
      speak("ملخص مبارح: " + olvLiveBrief({ yesterdayTotal: y, lastWeekTotal: bl.yesterdayLastWeekTotal, alerts: active, dayName }), 11000, "must");
      return;
    }
    if (weeklyNudge(d, h)) return;
    if (planNudge(d, h)) return;
    if (stockNudge(d, h)) return;
    if (forecastNudge(d, h)) return;
    if (dayMood && ["record", "great", "slow"].includes(dayMood.state)) {
      const mk = "olv_live_mood_" + d.today + "_" + dayMood.state;
      if (!localStorage.getItem(mk)) {
        localStorage.setItem(mk, "1");
        dispatchEvent(new CustomEvent("olv-bot:day", { detail: dayMood }));
        if (dayMood.state === "record") { feel("love", 2600); hearts(8); pulse("hop", 600); }
        else if (dayMood.state === "great") { feel("happy", 2000); pulse("hop", 600); }
        else feel("curious", 1600);
        if (dayMood.state === "slow") { say._fixLabel = "اكبس وبقلّك ليش"; speak(dayMood.text + " بدك أعرف ليش؟", 9000, "fix"); say._fix = async () => { await openPanel(); ask("ليش المبيعات هيك اليوم؟"); }; }
        else speak(dayMood.text, 7000);
      }
    }
  }

  // ---------------- الأوامر والصوت والشخصية ----------------
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  const MIC_OK = !!SR;
  const MIC_SVG = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg>`;
  const PAY_LABEL = { drawer: "من الدرج", cash: "من برّا الدرج", credit: "ذمة (لسا ما اندفع)" };
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function runCommand(q, opts) {
    try { await ensureLive(); } catch (_) { return false; }
    if (await brainCommand(q, opts)) return true;
    const nav = olvParseNavCommand(q);
    if (nav) {
      bubble("me", q);
      const m = `تمام، عم وديك على ${nav.name}`;
      bubble("ai", m);
      if (opts.voice || prefs().voice === "always") speakAloud(m);
      feel("happy", 1000); pulse("hop", 600);
      setTimeout(() => { location.href = nav.href; }, 800);
      return true;
    }
    let cats = [];
    try { cats = await olvLiveCategories(window.supabaseClient); } catch (_) { /* بنكمّل بدون تصنيف */ }
    const cmd = olvParseExpenseCommand(q, { today: today(), categories: cats });
    if (!cmd) return false;
    bubble("me", q);
    const here = page === "expenses.html";
    const m = `فهمت: مصروف ${money(cmd.amount)}${cmd.description ? " «" + cmd.description + "»" : ""}${cmd.categoryName ? " على " + cmd.categoryName : ""}، ${PAY_LABEL[cmd.pay]}، ${cmd.date === today() ? "اليوم" : cmd.date}. ${here ? "عبّيتلك الخانات، راجعها واكبس «حفظ المصروف»." : "عم وديك على المصروفات وبعبّيلك ياه، وإنت بتحفظ."}${cmd.categoryName ? "" : " اختار التصنيف إنت."}`;
    bubble("ai", m);
    if (opts.voice || prefs().voice === "always") speakAloud(m);
    feel("happy", 1400); pulse("nod", 700);
    if (here) { await wait(900); closePanel(); await fillExpense(cmd); }
    else {
      try { sessionStorage.setItem("olv_bot_cmd", JSON.stringify({ at: Date.now(), cmd })); } catch (_) { /* */ }
      setTimeout(() => { location.href = "expenses.html"; }, 1200);
    }
    return true;
  }
  // بيعبّي نموذج «سجّل مصروف» بس، ما بيحفظ: الحفظ بإيد المالك
  async function fillExpense(cmd) {
    const grp = document.getElementById("add-group"), tgl = document.getElementById("add-toggle");
    if (/تعديل/.test((document.getElementById("add-title") || {}).textContent || "") && grp && !grp.hidden) { speak("عندك مصروف مفتوح للتعديل. سكّره أول وبعدين اطلب مني", 6000, "must"); return; }
    if (grp && grp.hidden && tgl) { tgl.click(); await wait(400); }
    const $id = (id) => document.getElementById(id);
    if ($id("amount")) setValue($id("amount"), String(cmd.amount));
    if ($id("description")) setValue($id("description"), cmd.description || "");
    // الصفحة أحياناً بتعيد رسم التصنيفات بعد التحميل، فمنتأكد مرتين
    const pickCat = () => { if (!cmd.categoryId) return; const c = document.querySelector(`#cat-chips [data-cat="${window.CSS.escape(cmd.categoryId)}"]`); if (c && c.getAttribute("aria-pressed") !== "true") c.click(); };
    pickCat(); setTimeout(pickCat, 700); setTimeout(pickCat, 1800);
    if (cmd.date && $id("expense_date")) setValue($id("expense_date"), cmd.date);
    const p = document.querySelector(`#pay-chips [data-pay="${cmd.pay}"]`);
    if (p) p.click();
    const save = $id("save-btn");
    if (save) {
      save.scrollIntoView({ block: "center", behavior: reduce ? "auto" : "smooth" });
      flag(save, true); setTimeout(() => flag(save, false), 7000);
    }
    feel("happy", 1600); pulse("hop", 600);
    speak("عبّيتلك المصروف. راجعه واكبس «حفظ المصروف»" + (cmd.categoryId ? "" : "، واختار التصنيف"), 7000, "must");
  }
  async function pendingCommand() {
    let c = null;
    try { c = JSON.parse(sessionStorage.getItem("olv_bot_cmd") || "null"); sessionStorage.removeItem("olv_bot_cmd"); } catch (_) { return; }
    if (!c || Date.now() - c.at > 2 * 60e3) return;
    for (let i = 0; i < 30 && !document.querySelector("#cat-chips [data-cat]"); i++) await wait(200);
    await wait(1200); // نخلّي الصفحة تخلص تحميل
    await fillExpense(c.cmd);
  }
  // الصوت: بيسمعك (التعرّف على الكلام من المتصفح) وبيرد بصوت عربي إذا الجهاز فيه
  let rec = null;
  function listen(btn) {
    if (rec) { rec.stop(); return; }
    const input = panel.querySelector(".bp-ask input[type=text]");
    rec = new SR();
    rec.lang = "ar-JO"; rec.interimResults = true; rec.maxAlternatives = 1;
    let finalText = "";
    btn.classList.add("on"); btn.setAttribute("aria-label", "وقّف الاستماع");
    busy("curious");
    input.placeholder = "عم بسمعك…";
    rec.onresult = (e) => {
      let txt = "";
      for (let i = 0; i < e.results.length; i++) { txt += e.results[i][0].transcript; if (e.results[i].isFinal) finalText = txt; }
      input.value = txt;
    };
    rec.onerror = (e) => { if (e.error === "not-allowed") bubble("ai", "لازم تسمح للمتصفح يستعمل المايك (من القفل جنب العنوان)."); else if (e.error !== "no-speech" && e.error !== "aborted") bubble("ai", "ما قدرت أسمعك: " + e.error); };
    rec.onend = () => {
      rec = null;
      btn.classList.remove("on"); btn.setAttribute("aria-label", "احكي بصوتك");
      input.placeholder = "اسألني، أو قلّي «سجّل مصروف غاز 12»…";
      show(base);
      const q = (finalText || input.value || "").trim();
      if (q) ask(q, { voice: true });
    };
    try { rec.start(); } catch (_) { rec = null; btn.classList.remove("on"); }
  }
  // ---- الصوت: صوت بشري طبيعي (Gemini عن طريق دالة bot-voice)، وإذا ما في نت بيرجع لصوت الجهاز ----
  const SPEAKER_SVG = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 5 6 9H3v6h3l5 4V5z"/><path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13"/></svg>`;
  const VOICES = [["Achird", "شب ودود"], ["Sadachbia", "شب حيوي"], ["Sulafat", "صبية دافية"], ["Despina", "صبية هادية"], ["device", "صوت الجهاز"]];
  const voiceCache = new Map(); // النص ← رابط الصوت (لحد 40 جملة، ما بنطلب نفس الجملة مرتين)
  let warnedVoice = false, playing = null, speakSeq = 0;
  const cleanSpeech = (t) => String(t || "").replace(/^[-•]\s*/gm, "").replace(/[*_#«»()]/g, "").replace(/https?:\S+/g, "").replace(/\s+/g, " ").trim().slice(0, 500);
  function stopVoice() {
    speakSeq++;
    if (playing) { try { playing.pause(); } catch (_) { /* */ } playing = null; }
    if ("speechSynthesis" in window) speechSynthesis.cancel();
    if (bot) bot.classList.remove("talking");
  }
  async function humanVoice(text, voice) {
    const key = voice + "|" + text;
    if (voiceCache.has(key)) return voiceCache.get(key);
    const db = window.supabaseClient, cfg = window.OLV_ACCOUNTING_CONFIG || {};
    const { data: { session } } = await db.auth.getSession();
    const res = await fetch(cfg.SUPABASE_URL.replace(/\/$/, "") + "/functions/v1/bot-voice", {
      method: "POST",
      headers: { "content-type": "application/json", authorization: "Bearer " + (session && session.access_token), apikey: cfg.SUPABASE_ANON_KEY },
      body: JSON.stringify({ text, voice }),
    });
    const r = await res.json().catch(() => ({}));
    if (!res.ok || !r.ok || !r.audio) throw new Error(r.error || "الصوت ما زبط (" + res.status + ")");
    const bin = atob(r.audio), bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const url = URL.createObjectURL(new Blob([bytes], { type: "audio/wav" }));
    if (voiceCache.size > 40) { voiceCache.forEach((u) => URL.revokeObjectURL(u)); voiceCache.clear(); }
    voiceCache.set(key, url);
    return url;
  }
  function deviceVoice(text) {
    if (!("speechSynthesis" in window)) return false;
    const go = () => {
      const v = speechSynthesis.getVoices().find((x) => /^ar/i.test(x.lang));
      if (!v) { if (!warnedVoice && panel) { warnedVoice = true; bubble("ai", "(ما قدرت أجيب الصوت البشري هلأ، وجهازك ما فيه صوت عربي، فبكتبلك بس)"); } return; }
      speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.voice = v; u.lang = v.lang; u.rate = 1;
      u.onstart = () => bot && bot.classList.add("talking");
      u.onend = u.onerror = () => bot && bot.classList.remove("talking");
      speechSynthesis.speak(u);
    };
    if (speechSynthesis.getVoices().length) go(); else speechSynthesis.addEventListener("voiceschanged", go, { once: true });
    return true;
  }
  async function speakAloud(text, force) {
    const p = prefs();
    if (!force && p.voice === "never") return;
    const clean = cleanSpeech(text);
    if (!clean) return;
    stopVoice();
    const seq = speakSeq;
    const voice = p.voiceName || "Achird";
    if (voice === "device" || !navigator.onLine) { deviceVoice(clean); return; }
    if (bot) bot.classList.add("thinking-voice");
    try {
      const url = await humanVoice(clean, voice);
      if (seq !== speakSeq) return; // انحكى إشي أجدد بالنص
      const a = new Audio(url);
      playing = a;
      a.onplay = () => bot && bot.classList.add("talking");
      a.onended = a.onpause = a.onerror = () => { if (bot) bot.classList.remove("talking"); if (playing === a) playing = null; };
      await a.play();
    } catch (e) {
      console.warn("[olv-bot] الصوت:", e && e.message);
      if (seq === speakSeq && !(e && e.name === "NotAllowedError")) deviceVoice(clean); // المتصفح بيمنع الصوت قبل أول كبسة: بنسكت
    } finally { if (bot) bot.classList.remove("thinking-voice"); }
  }
  // الشخصية: الاسم واللون وكثرة الحكي والصوت وحد دين المورّد (محفوظة على هالجهاز)
  const COLORS = [["var(--gold)", "نيلي"], ["var(--olive)", "بنفسجي"], ["#ec4899", "وردي"], ["#f97316", "برتقالي"], ["#06b6d4", "سماوي"]];
  function savePrefs(patch) { writeJ("olv_bot_prefs_v1", Object.assign(prefs(), patch)); applyPrefs(); }
  function botName() { return (prefs().name || "").trim() || "المدقق الذكي"; }
  function applyPrefs() {
    const p = prefs();
    if (bot) {
      if (p.color) bot.style.setProperty("--ring-base", p.color); else bot.style.removeProperty("--ring-base");
      bot.title = botName() + ": اكبس وبفحصلك هالصفحة";
    }
    if (panel) { panel.querySelector(".bp-name").textContent = botName(); panel.setAttribute("aria-label", botName()); }
    applySeason();
    applySkin();
  }
  function toggleSettings() {
    const set = panel.querySelector(".bp-set"), body = panel.querySelector(".bp-b");
    const opening = set.hidden;
    set.hidden = !opening; body.hidden = opening;
    if (!opening) return;
    const p = prefs();
    const seg = (key, opts) => `<div class="bp-seg" data-k="${key}">${opts.map(([v, l]) => `<button type="button" data-v="${v}" aria-pressed="${String(p[key] || opts[0][0]) === v}">${l}</button>`).join("")}</div>`;
    set.innerHTML = `
      <div><span class="l" style="display:block;font-weight:700;font-size:13.5px;margin-bottom:6px;">شكله</span>${seg("skin", Object.entries(SKINS).map(([k, v]) => [k, v.label]))}<small>كلهم بنفس المشاعر والحركات والصوت.</small></div>
      <div><label class="l" for="bp-nm">اسمه</label><input type="text" id="bp-nm" maxlength="20" placeholder="المدقق الذكي" value="${esc(p.name || "")}"></div>
      <div><span class="l" style="display:block;font-weight:700;font-size:13.5px;margin-bottom:6px;">لونه</span><div class="bp-sw">${COLORS.map(([c, l]) => `<button type="button" style="--c:${c}" data-c="${c}" aria-label="${l}" title="${l}" aria-pressed="${(p.color || COLORS[0][0]) === c}"></button>`).join("")}</div></div>
      <div><span class="l" style="display:block;font-weight:700;font-size:13.5px;margin-bottom:6px;">كثرة الحكي</span>${seg("talk", [["normal", "عادي"], ["chatty", "حكواتي"], ["quiet", "قليل الحكي"]])}<small>«قليل الحكي» بيحكي التنبيهات المهمة والتذكيرات بس.</small></div>
      <div><span class="l" style="display:block;font-weight:700;font-size:13.5px;margin-bottom:6px;">يرد بصوت</span>${seg("voice", [["always", "دايماً"], ["mic", "لما أحكي بالمايك"], ["never", "أبداً"]])}<small>«دايماً» بيحكي كمان التنبيهات والتذكيرات المهمة بصوت.</small></div>
      <div><span class="l" style="display:block;font-weight:700;font-size:13.5px;margin-bottom:6px;">صوته</span>${seg("voiceName", VOICES)}<button type="button" class="bp-try" data-try>${SPEAKER_SVG}<span>اسمع صوته</span></button><small>صوت بشري طبيعي بلهجتنا (بدو نت). «صوت الجهاز» بيشتغل بدون نت بس بيطلع آلي.</small></div>
      <div class="bp-row2"><div><label class="l" for="bp-gd">هدف مبيعات اليوم</label><input type="number" id="bp-gd" min="0" step="10" inputmode="numeric" value="${esc(p.goalDay || "")}" placeholder="مثلاً 400"></div><div><label class="l" for="bp-gm">هدف الشهر</label><input type="number" id="bp-gm" min="0" step="100" inputmode="numeric" value="${esc(p.goalMonth || "")}" placeholder="مثلاً 12000"></div></div>
      <small style="margin-top:-8px">بالدينار. لما نوصل الهدف بيحتفل، وبتشوف وين وصلنا كل ما تفتحه. فاضي = بدون هدف.</small>
      <div><span class="l" style="display:block;font-weight:700;font-size:13.5px;margin-bottom:6px;">شو يلبس</span>${seg("season", [["auto", "تلقائي"], ["crown", "تاج"], ["bow", "فيونكة"], ["headphones", "سماعات"], ["balloons", "بالونات"], ["summer", "نظارة"], ["winter", "طاقية صوف"], ["eid", "طاقية العيد"], ["ramadan", "فانوس"], ["off", "بدون"]])}<small>«تلقائي» بيلبس لحاله حسب المناسبة: فانوس برمضان، طاقية العيد، طاقية صوف بالشتا، نظارة بالصيف، وتاج بيوم قياسي.</small></div>
      <div><span class="l" style="display:block;font-weight:700;font-size:13.5px;margin-bottom:6px;">أصواته الصغيرة</span>${seg("sfx", [["on", "شغّالة"], ["off", "مطفية"]])}<small>ضحكة لما تدغدغه، تنهيدة لما يزهق، «واو» لما ينصدم. خفيفة وواطية.</small></div>
      ${mutedHtml()}
      ${ignoredHtml()}
      <div><label class="l" for="bp-debt">نبّهني إذا دين مورّد عدّى</label><input type="number" id="bp-debt" min="10" step="10" inputmode="numeric" value="${esc(p.debtLimit)}"><small>بالدينار. التنبيه بيرجع كل ما زاد الدين 100 كمان.</small></div>
      <button type="button" class="btn gold" data-done>خلص</button>`;
    set.querySelector("#bp-nm").addEventListener("input", (e) => savePrefs({ name: e.target.value.slice(0, 20) }));
    set.querySelector("#bp-debt").addEventListener("change", (e) => { const v = Number(e.target.value); if (v >= 10) savePrefs({ debtLimit: v }); });
    [["#bp-gd", "goalDay"], ["#bp-gm", "goalMonth"]].forEach(([id, k]) => set.querySelector(id).addEventListener("change", (e) => { const v = Number(e.target.value); savePrefs({ [k]: v > 0 ? v : 0 }); }));
    set.onclick = (e) => {
      const sw = e.target.closest("[data-c]");
      if (sw) { savePrefs({ color: sw.dataset.c }); set.querySelectorAll("[data-c]").forEach((b) => b.setAttribute("aria-pressed", String(b === sw))); feel("love", 1200); hearts(3); return; }
      const sb = e.target.closest(".bp-seg button");
      const um = e.target.closest("[data-unmute]");
      if (um) { writeJ(LEARN_KEY, learnLog().filter((x) => x.type !== um.dataset.unmute)); um.remove(); feel("happy", 900); return; }
      const ug = e.target.closest("[data-unign]");
      if (ug) { markIgnore(ug, null, ug.dataset.unign); return; }
      if (sb) { const k = sb.parentElement.dataset.k; savePrefs({ [k]: sb.dataset.v }); sb.parentElement.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(b === sb))); feel("happy", 900); if (k === "voiceName") speakAloud("أهلين، هيك صار صوتي.", true); if (k === "skin") { feel("love", 1600); hearts(4); pulse("hop", 600); } return; }
      if (e.target.closest("[data-try]")) { speakAloud(`أهلين، أنا ${botName()}. هيك صوتي، شو رأيك؟ إذا بدك صوت تاني اختار من فوق.`, true); feel("happy", 1500); return; }
      if (e.target.closest("[data-done]")) toggleSettings();
    };
  }
  // «حكواتي»: كل كم دقيقة بيحكي شي مفيد
  const TIPS = [
    "بتعرف إنك بتقدر تقلّي «سجّل مصروف ثلج 3 من الدرج» وأنا بعبّيه؟",
    "قفّل الدرج آخر كل شفت، هيك بنعرف العجز بوقته.",
    "صوّر فاتورة المورّد بفواتير المشتريات وأنا بقرأها عنك.",
    "إذا بدك تشوف كل الأخطاء مرة وحدة: اكبس «الفحص الكامل» تحت بالنافذة.",
    "قلّي «افتح الذمم» وبوديك عليها فوراً.",
  ];
  function chattyTick() {
    if (prefs().talk !== "chatty" || !bot || document.hidden || transientT || BUSY.includes(mood) || (panel && panel.classList.contains("on"))) return;
    const t = Math.random() < .5 && dayMood && dayMood.text ? dayMood.text : TIPS[Math.floor(Math.random() * TIPS.length)];
    feel("curious", 1200); speak(t, 6500);
  }

  // ---------------- عقل الرفيق (الدفعة الثانية) ----------------
  // عين الكاشير، غلاء سعر مورّد، مواد قربت تخلص، مهام اليوم، تقرير الأسبوع، توقّع بكرا، الأهداف، أوامر وأجوبة سريعة،
  // صورة فاتورة على الرفيق، بيتعلّم من «تمام، شفته»، ومظهر المناسبات. كله قراءة بس: الحفظ دايماً بإيد المالك.
  const LEARN_KEY = "olv_bot_learn_v1", TASK_KEY = "olv_bot_tasks_v1", PAY_KEY = "olv_bot_pay", INV_KEY = "olv_bot_inv";
  const PENDING = ["olv_bot_cmd", PAY_KEY, INV_KEY];
  const CAM_SVG = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 8h3l2-3h6l2 3h3a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z"/><circle cx="12" cy="13" r="3.5"/></svg>`;
  let lastD = null;
  const brain = { days: null, prices: null, stock: null, low: null, at: 0, buys: null, habits: null, rhythm: null, drawer: null, smart: null, smartP: null, stockD: null };
  async function brainAlerts(db, d) {
    const slow = !brain.at || Date.now() - brain.at > 30 * 60e3; // الأسعار والمخزون كل نص ساعة بيكفي
    const [days, prices, stock] = await Promise.all([
      olvBrainLoadDays(db, d.today).catch(() => brain.days),
      slow ? olvBrainLoadPrices(db, d.today).catch(() => brain.prices) : brain.prices,
      slow ? olvBrainLoadStock(db).catch(() => brain.stock) : brain.stock,
    ]);
    if (slow) { brain.at = Date.now(); await olvAuditLoadIgnores(db).catch(() => null); } // «مش غلط» من أجهزة تانية
    Object.assign(brain, { days, prices, stock });
    const out = [];
    if (days) out.push(...olvBrainCashier({ todaySales: d.todaySales, days, today: d.today, names: d.names }));
    if (prices) out.push(...olvBrainPriceJumps({ ...prices, supplierNames: d.supplierNames }));
    brain.low = stock ? olvBrainLowStock({ items: stock, today: d.today }) : null;
    if (brain.low) out.push(brain.low);
    try { out.push(...await predictAlerts(db, d, days, slow)); } catch (e) { console.warn("[olv-bot] التوقّع:", e); }
    try { out.push(...await smartAlerts(db, d)); } catch (e) { console.warn("[olv-bot] الأذكى:", e); }
    return out;
  }

  // ---- أذكى (bot-smart.js): ليش؟، هندسة المنيو، خطة اليوم، متى بتخلص المواد، كشف التلاعب ----
  // الثقيل (30 يوم) بينحفظ نص ساعة بالجهاز عشان ما يتعاد مع كل صفحة. قراءة بس.
  const SMART_KEY = "olv_bot_smart_v1";
  async function smartData(db, td, force) {
    const c = readJ(SMART_KEY, null);
    if (!force && c && c.today === td && Date.now() - c.at < 30 * 60e3) return (brain.smart = c);
    if (brain.smartP) return brain.smartP;
    brain.smartP = olvSmartLoad(db, td).then((x) => { writeJ(SMART_KEY, x); brain.smart = x; return x; }).finally(() => { brain.smartP = null; });
    return brain.smartP;
  }
  // تقرير المخزون اليومي: بينحفظ ساعتين بالجهاز (وبيتجدد فوراً لما تطلبه)
  const STOCKD_KEY = "olv_bot_stockd_v1";
  async function stockData(db, td, force) {
    const c = readJ(STOCKD_KEY, null);
    if (!force && c && c.today === td && Date.now() - c.at < 2 * 3600e3) return (brain.stockD = c.r);
    const r = await olvSmartLoadStock(db, td);
    writeJ(STOCKD_KEY, { today: td, at: Date.now(), r });
    return (brain.stockD = r);
  }
  const countHref = (r) => "stock-count.html?only=" + encodeURIComponent((r.due.length ? r.due : r.items).map((x) => "ingredient:" + x.id).join(","));
  function stockNudge(d, h) {
    if (!(h >= 9 && h < 16) || (area && area !== "cost") || !brain.stockD || !brain.stockD.due.length) return false;
    const k = "olv_stockd_said_" + d.today;
    if (localStorage.getItem(k)) return false;
    localStorage.setItem(k, "1");
    feel("curious", 1600); pulse("nod", 700);
    say._fixLabel = "شوف التقرير";
    speak(`تقرير المخزون جاهز: ${brain.stockD.due.length} مواد مهمة لازم تنعدّ اليوم (5 دقايق).`, 10000, "fix");
    say._fix = async () => { await openPanel(); ask("جرد اليوم"); };
    return true;
  }
  // أول ما تفتح صفحة: جملة وحدة عن أهم شي بيخصها (مرة باليوم لكل صفحة، وبس إذا في شي فعلاً)
  function pageHint(d) {
    if (!area) return false;
    const k = "olv_bot_hint_" + page + "_" + d.today;
    if (localStorage.getItem(k)) return false;
    let text = "", label = "", fn = null;
    const st = brain.stockD, sm = brain.smart;
    if (area === "cost" && st && st.due && st.due.length && !(page === "stock-count.html" && location.search.includes("only="))) {
      text = `${st.due.length} مواد مهمة لازم تنعدّ اليوم${st.due.some((x) => x.bad) ? "، وفي منهم رصيدهم سالب" : ""}.`; label = "افتح جرد هالمواد";
      fn = () => { location.href = countHref(st); };
      if (["item-cards.html", "food-cost.html", "recipes.html", "product-recipes.html"].includes(page) && sm && sm.menu && sm.menu.loss && sm.menu.loss[0]) {
        const lo = sm.menu.loss[0];
        text = `${lo.name} بتخسر فيها: سعرها ${money(lo.price)} وتكلفتها ${money(lo.cost)}.`; label = "شوف هندسة المنيو";
        fn = async () => { await openPanel(); ask("هندسة المنيو"); };
      }
    } else if (area === "suppliers" && sm && sm.runout && sm.runout.soon.length) {
      const x = sm.runout.soon[0];
      text = `${x.name} بيكفي ${x.daysLeft < 1 ? "أقل من يوم" : x.daysLeft + " يوم"} حسب البيع${sm.runout.soon.length > 1 ? `، و${sm.runout.soon.length - 1} مواد كمان قربوا` : ""}.`; label = "جهّز طلبية";
      fn = () => { location.href = "purchase-orders.html"; };
    } else if (area === "drawer" && yShort(d) >= 3) {
      text = `الدرج مبارح كان ناقص ${money(yShort(d))}. عدّه اليوم قدام الكاشير آخر الشفت.`;
    } else if (area === "sales" && dayMood && dayMood.state === "slow") {
      text = dayMood.text + " بدك أعرف ليش؟"; label = "اكبس وبقلّك ليش";
      fn = async () => { await openPanel(); ask("ليش المبيعات هيك اليوم؟"); };
    } else return false; // التنبيهات العادية انحكت أصلاً: ما بنعيدها
    localStorage.setItem(k, "1");
    feel("curious", 1400); pulse("nod", 600);
    if (fn) { say._fixLabel = label; speak(text, 9000, "fix"); say._fix = fn; } else speak(text, 8000, "must");
    return true;
  }
  async function smartAlerts(db, d) {
    await stockData(db, d.today).catch(() => brain.stockD);
    const sm = await smartData(db, d.today).catch(() => brain.smart);
    if (!sm || !sm.runout) return [];
    // بس اللي بيخلص خلال يومين (الباقي بخطة اليوم وبـ«شو رح يخلص؟»). التلاعب ما بيطلع كتنبيه بصوت: بس لما تسأل
    // اللي طالع أصلاً بـ«مواد قربت تخلص» (حد التنبيه) ما بنعيده هون
    const lowIds = new Set(((brain.low && brain.low.items) || []).map((x) => x.id));
    const urgent = sm.runout.soon.filter((x) => x.daysLeft <= 2 && !lowIds.has(x.id));
    if (!urgent.length) return [];
    const names = urgent.slice(0, 3).map((x) => x.name).join("، ");
    return [{ key: `runout:${d.today}:${urgent.length}`, sev: "mid", area: "cost", title: "رح تخلص قريب",
      label: names + (urgent.length > 3 ? "…" : ""), sub: urgent.slice(0, 3).map((x) => `${x.name}: بيكفي ${x.daysLeft < 1 ? "أقل من يوم" : x.daysLeft + " يوم"}`).join(" · "),
      text: `${urgent.length === 1 ? urgent[0].name + " رح تخلص" : urgent.length + " مواد رح يخلصوا"} خلال يومين حسب البيع (${names}). بدك أجهزلك طلبية؟`,
      fix: { text: "جهّز طلبية من «تجهيز طلبية»", href: "purchase-orders.html" }, href: "purchase-orders.html" }];
  }
  function yShort(d) {
    const y = new Date(Date.parse(d.today + "T12:00:00Z") - 864e5).toISOString().slice(0, 10);
    return -(d.closings || []).filter((c) => String(c.closing_date) === y && Number(c.difference) < 0).reduce((t, c) => t + Number(c.difference), 0);
  }
  function planItems() {
    const sm = brain.smart;
    if (!lastD || !sm || typeof olvSmartPlan !== "function") return [];
    return olvSmartPlan({ highAlerts: liveActive().filter((a) => a.sev === "high").length, runout: sm.runout, fraud: sm.fraud, menu: sm.menu,
      drawerShortYesterday: yShort(lastD), dues: sm.dues, stock: brain.stockD });
  }
  // نص الخطة اللي بينحكى بصوت: بدون أسماء موظفين (ممكن حدا جنب الجهاز)
  const planSay = (x) => (x.t === "fraud" ? "في إشارة على الإلغاءات أو عجز الدرج، اسألني «مين بيلغي كتير؟»." : x.text);
  function planHtml() {
    const items = planItems();
    if (!items.length) return "";
    return `<div class="bp-plan"><h4>${icon("sparkle")}<span>خطة اليوم: أهم ${items.length === 1 ? "شي" : items.length + " أشياء"}</span></h4><ol>${items.map((x) =>
      `<li>${x.href ? `<a href="${esc(x.href)}">${esc(planSay(x))}</a>` : esc(planSay(x))}</li>`).join("")}</ol></div>`;
  }
  function planNudge(d, h) {
    if (!(h >= 6 && h < 15) || area) return false; // خطة اليوم بالرئيسية بس
    const k = "olv_smart_plan_" + d.today;
    if (localStorage.getItem(k)) return false;
    const items = planItems();
    if (!items.length) return false;
    localStorage.setItem(k, "1");
    feel("curious", 1600); pulse("nod", 700);
    speak("خطة اليوم: " + items.map((x, i) => (i + 1) + ") " + planSay(x)).join(" "), 12000, "must");
    return true;
  }
  async function whyNow() {
    await ensureLive();
    if (!lastD) await watch(true);
    const db = window.supabaseClient, d = lastD;
    if (!d) throw new Error("ما قدرت أجيب أرقام اليوم");
    if (!brain.days) brain.days = await olvBrainLoadDays(db, d.today);
    const nowMin = Math.round((Date.now() - Date.parse(d.today + "T00:00:00Z")) / 60000);
    return olvSmartLoadWhy(db, { today: d.today, nowMin, todaySales: d.todaySales, days: brain.days, names: d.names });
  }
  async function smartCommand(q, opts) {
    const kind = /(تقرير|جرد).{0,8}(المخزون|المواد|اليوم)|^\s*(جرد|الجرد)\s*$|شو (انصرف|صرفنا|استهلكنا)/.test(q) ? "stock"
      : /(ليش|ليه|شو السبب|سبب).{0,25}(مبيع|البيع|اليوم|قليل|نازل|طالع|هيك|كتير)/.test(q) ? "why"
      : /(هندسة|أصناف رابحة|اصناف رابحة|رابح|خاسر|غلّي|ارفع سعر|أرفع سعر|أسعار المنيو|اسعار المنيو|شو أغلّي|شو اغلي)/.test(q) ? "menu"
      : /خط(ة|ه) (اليوم|الصبح)|شو (لازم )?(أعمل|اعمل) اليوم/.test(q) ? "plan"
      : /(يخلص|يخلصوا|بيخلص|رح تخلص|نفاد|خلصت)/.test(q) ? "runout"
      : /(تلاعب|سرق|بيلغي|بيلغوا|يلغي|مين.{0,15}(إلغاء|الغاء|عجز)|(عجز|إلغاء|الغاء).{0,15}مين)/.test(q) ? "fraud" : null;
    if (!kind) return false;
    bubble("me", q);
    const w = bubble("ai", kind === "why" ? "عم قارن اليوم بنفس اليوم من آخر 4 أسابيع…" : kind === "stock" ? "عم قارن المبيع بالموجود…" : "عم حلّل آخر 30 يوم…");
    busy("think");
    try {
      await ensureLive();
      let text = "", say = true, spoken = "";
      let link = null;
      if (kind === "why") { const r = await whyNow(); text = r ? r.text : "لسا ما في أيام كفاية لأقارن."; }
      else if (kind === "stock") {
        const r = await stockData(window.supabaseClient, today(), true);
        text = olvSmartStockText(r);
        if (r.items.length) link = { href: countHref(r), text: r.due.length ? `جرد هالمواد هلأ (${r.due.length})` : "افتح الجرد" };
      }
      else {
        const sm = await smartData(window.supabaseClient, today(), kind === "runout");
        if (kind === "menu") text = olvSmartMenuText(sm.menu);
        else if (kind === "runout") text = olvSmartRunoutText(sm.runout) + (sm.runout.soon.length ? "\nاكبس «جهّزلي طلبية» وبحضّرلك ياها." : "");
        else if (kind === "fraud") { text = olvSmartFraudText(sm.fraud); say = false; } // أسماء موظفين: كتابة بس، بلا صوت
        else {
          const items = planItems();
          text = items.length ? "خطة اليوم:\n" + items.map((x, i) => `${i + 1}) ${x.text}`).join("\n") : "ما في شي مستعجل اليوم، يومك سهل.";
          spoken = items.length ? "خطة اليوم: " + items.map((x) => planSay(x)).join(" ") : text; // بالصوت بدون أسماء
        }
      }
      w.textContent = text;
      if (link) { const a = document.createElement("a"); a.className = "bp-more"; a.href = link.href; a.textContent = link.text; a.style.display = "block"; a.style.marginTop = "6px"; w.appendChild(a); }
      if (say && (opts.voice || prefs().voice === "always")) speakAloud(spoken || text.split("\n").slice(0, 3).join(". "));
      show(base); feel(kind === "fraud" && /انتبه/.test(text) ? "worried" : "happy", 1400); pulse("nod", 600);
    } catch (e) {
      w.classList.add("err"); w.textContent = "ما قدرت أحلّل هلأ: " + ((e && e.message) || e);
      show(base); feel("sad", 1400);
    }
    return true;
  }

  // ---- بيتعلّم لحاله وبيتوقّع (bot-predict.js) ----
  // بيتعلّم الطبيعي من أرقامكم، بينبّه قبل المشكلة، بيقارن توقّعاته بالحقيقة وبيصحّح حاله، وبيقلّل الحساسية للي بتتجاهله
  const MODEL_KEY = "olv_bot_model_v1";
  const model = () => readJ(MODEL_KEY, null) || { preds: {}, bias: 1, acc: null, n: 0 };
  const sens = (type) => olvPredSens(learnLog(), type);
  async function predictAlerts(db, d, days, slow) {
    const [buys, habits] = await Promise.all([
      slow || !brain.buys ? olvPredLoadBuys(db, d.today).catch(() => brain.buys) : brain.buys,
      slow || !brain.habits ? olvPredLoadHabits(db, d.today).catch(() => brain.habits) : brain.habits,
    ]);
    Object.assign(brain, { buys, habits });
    const out = [];
    const nowMin = Math.round((Date.now() - Date.parse(d.today + "T00:00:00Z")) / 60000);
    const sold = (d.todaySales || []).filter((x) => x.status !== "voided");
    const soFar = saleSum(sold);
    let m = days ? olvPredLearn(model(), { days, today: d.today }) : model();
    if (days) {
      const pace = olvPredPace({ days, today: d.today, nowMin, soFar, sens: sens("pace"), bias: m.bias });
      if (pace) { m = olvPredRecord(m, d.today, "pace", pace.expected); if (pace.alert) out.push(pace.alert); }
      const last = sold.reduce((t, x) => Math.max(t, Date.parse(x.created_at) || 0), 0);
      const lastSaleMin = last ? Math.round((last - Date.parse(d.today + "T00:00:00Z")) / 60000) : null;
      const q = olvPredQuiet({ days, today: d.today, nowMin, lastSaleMin, soldToday: sold.length, sens: sens("quiet") });
      if (q) out.push(q);
      const f = olvBrainForecast({ days, today: d.today });
      if (f) m = olvPredRecord(m, f.day, "fc", f.raw);
    }
    writeJ(MODEL_KEY, m);
    if (buys) {
      const r = olvPredRestock({ buys, today: d.today, sens: sens("restock") });
      brain.rhythm = r.rhythm;
      if (r.alert) out.push(r.alert);
    }
    if (habits) {
      const dr = olvPredDrawer({ closings: [...habits.closings, ...(d.closings || [])], today: d.today, nowMin, sens: sens("drawer") });
      brain.drawer = dr;
      if (dr && dr.alert) out.push(dr.alert);
      out.push(...olvPredExpense({ hist: habits.expenses, todayExp: d.expenses, today: d.today, catNames: d.categoryNames, sens: sens("exp_spike") }));
    }
    return out;
  }
  function insightLines() {
    if (!lastD || !brain.days || typeof olvPredInsights !== "function") return [];
    return olvPredInsights({ days: brain.days, today: lastD.today, rhythm: brain.rhythm, drawer: brain.drawer, model: model() });
  }
  function learnedHtml() {
    const lines = insightLines();
    if (!lines.length) return "";
    return `<details class="bp-learn"><summary>${icon("sparkle")}<span>شو تعلّمت عنكم لحالي</span></summary><ul>${lines.map((l) => `<li>${esc(l)}</li>`).join("")}</ul></details>`;
  }
  const saleSum = (list) => (list || []).filter((s) => s.status !== "voided").reduce((t, s) => t + (Number(s.cash_amount) || 0) + (Number(s.card_amount) || 0) + (Number(s.delivery_amount) || 0), 0);

  // ---- بيتعلّم: تنبيه بتتجاهله 3 مرات بأسبوعين ما بيحكيه بصوت (بيضل بالقائمة، والمهم دايماً بينحكى) ----
  function learnLog() { return readJ(LEARN_KEY, []).filter((x) => Date.now() - x.at < 30 * 864e5); }
  function mutedTypes() { return typeof olvBrainMuted === "function" ? olvBrainMuted(learnLog()) : new Set(); }
  function mutedHtml() {
    const m = [...mutedTypes()];
    if (!m.length) return "";
    const log = learnLog(), title = (t) => (log.filter((x) => x.type === t).pop() || {}).title || t;
    return `<div><span class="l" style="display:block;font-weight:700;font-size:13.5px;margin-bottom:6px;">بطّلت أحكي عنهم بصوت (تعلّمت منك)</span><div class="bp-muted">${m.map((t) => `<button type="button" data-unmute="${esc(t)}">${esc(title(t))} ×</button>`).join("")}</div><small>اكبس على وحدة لأرجع أحكيها.</small></div>`;
  }
  function learnDismiss(key) {
    if (typeof olvBrainType !== "function") return;
    const a = liveAlerts.find((x) => x.key === key);
    if (a && a.sev === "high") return;
    const type = olvBrainType(key), was = mutedTypes().has(type);
    const log = learnLog();
    log.push({ type, at: Date.now(), title: (a && a.title) || type });
    writeJ(LEARN_KEY, log.slice(-200));
    if (!was && mutedTypes().has(type) && panel && panel.classList.contains("on")) {
      bubble("ai", `لاحظت إنك بتتجاهل «${(a && a.title) || "هالنوع"}»، فرح أبطّل أحكيه بصوت (بيضل هون بالقائمة). بترجّعه من الإعدادات.`);
    }
  }

  // ---- «أنا صح، مش غلط» / «تجاهلها»: محفوظة بالسيرفر (app_settings: audit_ignores) لكل الأجهزة ----
  // حالة الفحص بتختفي وبتنحسب الدرجة من جديد؛ 3 مرات «مش غلط» لنفس النوع بتنزّل أهميته (audit-checks.js).
  // التنبيه الحي «مش غلط» بيختفي للأبد وبيعلّم الرفيق يخفّف من هالنوع (حساسية أقل + بيسكت عنه أسرع).
  const ignList = () => readJ("olv_audit_ign_v1", []);
  async function markIgnore(btn, entry, remove, liveKey) {
    btn.disabled = true;
    try {
      await ensureAudit();
      const next = await olvAuditSaveIgnore(window.supabaseClient, entry, remove);
      if (liveKey) { learnDismiss(liveKey); learnDismiss(liveKey); dismissLive(liveKey); }
      if (result && result.audit) {
        result.audit = olvAuditApplyIgnores(result.audit, next);
        result.facts.audit = { score: result.audit.score, findings: olvAuditBrief(result.audit.findings) };
        try { localStorage.setItem(CACHE, JSON.stringify(result)); } catch (_) { /* */ }
      }
      if (remove) { result = null; try { localStorage.removeItem(CACHE); } catch (_) { /* */ } }
      if (panel && panel.classList.contains("on") && result) render();
      if (remove) { const row = btn.closest("div"); if (row) row.remove(); }
      feel("happy", 1100); pulse("nod", 600);
      bubble("ai", remove ? "رجّعتها، بتطلع بالفحص الجاي." : entry.t === "right" ? "تمام، تعلّمت إنها مش غلط وما رح أطلّعها." : "تمام، ما رح أطلّعها.");
      showBadge();
    } catch (err) {
      btn.disabled = false;
      bubble("ai", "ما انحفظ: " + ((err && err.message) || err));
    }
  }
  function ignoredHtml() {
    const list = ignList();
    if (!list.length || !canFix) return "";
    return `<div><span class="l" style="display:block;font-weight:700;font-size:13.5px;margin-bottom:6px;">علّمتني أتجاهلهم (${list.length})</span><div class="bp-ignl">${list.slice().reverse().map((x) => `<div><span>${esc(x.label || x.k)}</span><button type="button" data-unign="${esc(x.k)}">رجّعها</button></div>`).join("")}</div></div>`;
  }

  // ---- الأهداف ----
  function goalState() {
    const p = prefs();
    if (!lastD || !brain.days || !(Number(p.goalDay) > 0 || Number(p.goalMonth) > 0)) return null;
    return olvBrainGoals({ days: brain.days, today: lastD.today, todayTotal: saleSum(lastD.todaySales), goals: { day: p.goalDay, month: p.goalMonth } });
  }
  function goalsHtml() {
    const g = goalState();
    if (!g) return "";
    const bar = (lbl, x) => x ? `<div class="bp-goal${x.pct >= 100 ? " hit" : ""}"><div class="t"><span>${lbl}</span><b>${money(x.total)} / ${money(x.target)}</b></div><span class="bar"><i style="width:${Math.min(100, x.pct)}%"></i></span><small>${x.pct >= 100 ? "وصلنا الهدف!" : x.pct + "%"}</small></div>` : "";
    return `<div class="bp-goals">${bar("هدف اليوم", g.day)}${bar("هدف الشهر", g.month)}</div>`;
  }
  function goalCheer(d) {
    const g = goalState();
    if (!g) return false;
    const hit = [["day", "olv_goal_hit_" + d.today, "وصلنا هدف اليوم! " + (g.day && money(g.day.total))], ["month", "olv_goal_hit_" + d.today.slice(0, 7), "وصلنا هدف الشهر! " + (g.month && money(g.month.total))]]
      .find(([k, key]) => g[k] && g[k].pct >= 100 && !localStorage.getItem(key));
    if (!hit) return false;
    localStorage.setItem(hit[1], "1");
    dispatchEvent(new CustomEvent("olv-bot:goal", { detail: hit[0] }));
    feel("love", 3200); hearts(10); pulse("hop", 600); setTimeout(() => { hearts(8); pulse("hop", 600); }, 900);
    speak(hit[2] + " تسلم إيدين الكل", 8000, "must");
    return true;
  }

  // ---- توقّع بكرا (بالمسا) ----
  function forecastHtml() {
    if (!lastD || !brain.days) return "";
    const f = olvBrainForecast({ days: brain.days, today: lastD.today, bias: model().bias });
    return f ? `<div class="bp-fc">${icon("calendar")}<span>${esc(f.text)}</span></div>` : "";
  }
  function forecastNudge(d, h) {
    if (!(h >= 20 || h < 2) || !brain.days) return false;
    const k = "olv_fc_" + d.today;
    if (localStorage.getItem(k)) return false;
    const f = olvBrainForecast({ days: brain.days, today: d.today, bias: model().bias });
    if (!f || Math.abs(f.pct) < 10) return false;
    localStorage.setItem(k, "1");
    feel("curious", 1600); pulse("nod", 700);
    speak(f.text, 8000);
    return true;
  }

  // ---- تقرير الأسبوع (الجمعة والسبت بيطلع لحاله مرة، ودايماً من زر «تقرير الأسبوع») ----
  async function weekData() {
    const td = today(), KEY = "olv_brain_week_v1";
    const c = readJ(KEY, null);
    if (c && c.today === td) return c.w;
    await ensureLive();
    const db = window.supabaseClient;
    const [days, extra] = await Promise.all([brain.days || olvBrainLoadDays(db, td), olvBrainLoadWeek(db, td)]);
    brain.days = days;
    const w = olvBrainWeekly({ days, today: td, ...extra });
    writeJ(KEY, { today: td, w });
    return w;
  }
  function weekHtml(w) {
    if (!w) return `<div class="bp-msg ai">ما في مبيعات بآخر أسبوع لأعمل تقرير.</div>`;
    return `<div class="bp-week"><h4>${icon("barChart")}<span>تقرير الأسبوع</span><small>${esc(w.from)} ← ${esc(w.to)}</small></h4><ul>${w.lines.map((l) => `<li>${esc(l)}</li>`).join("")}</ul><p><b>نصيحتي:</b> ${esc(w.tip)}</p></div>`;
  }
  async function showWeekly(q) {
    bubble("me", q || "تقرير الأسبوع");
    const wait = bubble("ai", "عم جهّز تقرير الأسبوع…");
    busy("think");
    try {
      const w = await weekData();
      const box = document.createElement("div");
      box.innerHTML = weekHtml(w);
      wait.replaceWith(box.firstElementChild);
      show(base); feel(w && w.pct != null && w.pct < 0 ? "curious" : "happy", 1600); pulse("nod", 700);
      return w;
    } catch (e) { wait.classList.add("err"); wait.textContent = "ما قدرت أجهّز التقرير: " + ((e && e.message) || e); show(base); feel("sad", 1400); }
  }
  function weeklyNudge(d, h) {
    const wd = new Date(d.today + "T12:00:00Z").getUTCDay();
    if (!(wd === 5 || wd === 6) || h < 9 || h > 23) return false;
    const k = "olv_week_said_" + (wd === 5 ? d.today : new Date(Date.parse(d.today + "T12:00:00Z") - 864e5).toISOString().slice(0, 10));
    if (localStorage.getItem(k)) return false;
    localStorage.setItem(k, "1");
    feel("happy", 1600); pulse("hop", 600);
    say._fixLabel = "شوف التقرير";
    speak("تقرير الأسبوع جاهز: مين أحسن يوم، شو أكتر صنف بيّع، ووين راحت المصاري.", 10000, "fix");
    say._fix = async () => { await openPanel(); showWeekly(); };
    return true;
  }

  // ---- مهام اليوم ----
  function manualTasks() {
    const td = today(), t = readJ(TASK_KEY, null);
    if (!t) return [];
    if (t.date !== td) { const carry = (t.items || []).filter((x) => !x.done); writeJ(TASK_KEY, { date: td, items: carry }); return carry; }
    return t.items || [];
  }
  function saveTasks(items) { writeJ(TASK_KEY, { date: today(), items }); }
  function addTask(text) {
    text = String(text || "").trim().slice(0, 120);
    if (!text) return false;
    saveTasks([...manualTasks(), { id: "m" + Date.now().toString(36), text, done: false }]);
    return true;
  }
  function toggleTask(id) {
    const items = manualTasks();
    const t = items.find((x) => x.id === id);
    if (!t) return;
    t.done = !t.done; saveTasks(items);
    refreshTasks();
    if (t.done) { feel("happy", 1000); pulse("nod", 600); }
    const all = currentTasks();
    if (t.done && all.length > 1 && all.every((x) => x.done)) { feel("love", 2200); hearts(8); }
  }
  function delTask(id) { saveTasks(manualTasks().filter((x) => x.id !== id)); refreshTasks(); }
  function currentTasks() {
    const d = lastD || { today: today(), todaySales: [], closings: [] };
    const dis = readJ(DIS_KEY, {});
    return olvBrainTasks({ today: d.today, ammanHour: olvLiveAmmanHour(), todaySales: d.todaySales, closings: d.closings, alerts: liveActive(), lowStock: brain.low && !dis[brain.low.key] ? brain.low : null, manual: manualTasks() });
  }
  function tasksHtml() {
    if (typeof olvBrainTasks !== "function") return "";
    const tasks = currentTasks();
    const done = tasks.filter((t) => t.done).length;
    return `<div class="bp-tasks"><h4>${icon("clipboard")}<span>مهام اليوم</span>${tasks.length ? `<small>${done}/${tasks.length}</small>` : ""}</h4>
      ${tasks.length ? `<ul>${tasks.map((t) => `<li class="${t.done ? "done" : ""}">${t.auto
        ? `<span class="ck" title="بتنشطب لحالها">${t.done ? "✓" : ""}</span>`
        : `<button type="button" class="ck" data-task="${esc(t.id)}" aria-pressed="${t.done}" aria-label="${t.done ? "رجّعها" : "خلصت"}">${t.done ? "✓" : ""}</button>`}<span class="tx">${esc(t.text)}</span>${t.auto && t.href && !t.done ? `<a href="${esc(t.href)}">افتح</a>` : ""}${t.auto ? "" : `<button type="button" class="del" data-tdel="${esc(t.id)}" aria-label="احذف المهمة">×</button>`}</li>`).join("")}</ul>` : ""}
      <form class="bp-tadd"><input type="text" maxlength="120" placeholder="ضيف مهمة لليوم…" aria-label="مهمة جديدة"><button type="submit" aria-label="ضيف">+</button></form></div>`;
  }
  function refreshTasks() {
    const el = panel && panel.querySelector(".bp-tasks");
    if (!el) return;
    const box = document.createElement("div");
    box.innerHTML = tasksHtml();
    el.replaceWith(box.firstElementChild);
  }

  // ---- أوامر وأجوبة سريعة (بدون ذكاء اصطناعي) ----
  const METHOD_LABEL = { cash: "كاش", bank: "بنك", click: "كليك" };
  async function attendanceToday() {
    if (typeof olvLoadMorningAttendance !== "function") await need("morning-attendance.js");
    return olvLoadMorningAttendance(window.supabaseClient, window.olvRole);
  }
  let lastAttendanceNoticeCheck = 0;
  async function morningAttendanceNudge(date, hour) {
    if (hour < 6 || hour >= 13 || Date.now() - lastAttendanceNoticeCheck < 5 * 60e3) return false;
    const key = "olv_morning_attendance_" + date;
    if (readJ(key, false)) return false;
    lastAttendanceNoticeCheck = Date.now();
    try {
      const report = await attendanceToday();
      if ((!report.late.length && !report.review.length) || panel?.classList.contains("on")) return false;
      writeJ(key, true);
      say._fixLabel = "افتح تقرير البصمة";
      say._fix = () => { openPanel(); ask("بصمة اليوم"); };
      speak("تقرير بصمة الصبح جاهز للمراجعة", 12000, "fix");
      return true;
    } catch (_) { return false; }
  }
  async function brainCommand(q, opts) {
    const attendanceQuestion = olvANorm(q).replace(/[؟?!]+$/g, "").trim();
    if (/^(?:(?:مين|من) (?:اللي )?تاخر(?: (?:علي البصمه|عن الدوام|بالبصمه|اليوم|الصبح))*|بصمه اليوم|تقرير (?:بصمه الصبح|البصمه|تاخير الصبح))$/.test(attendanceQuestion)) {
      lastMetric = null;
      bubble("me", q);
      const message = bubble("ai", "عم أجيب بصمات اليوم…");
      try {
        const report = await attendanceToday();
        message.textContent = olvMorningAttendanceText(report);
        answerLinks(message, [{ href: "attendance.html", label: "افتح سجل الحضور" }]);
      } catch (_) {
        message.classList.add("err");
        message.textContent = "تعذّر جلب بصمات اليوم. جرّب تفتح سجل الحضور.";
      }
      return true;
    }
    const reply = (m) => { bubble("ai", m); if (opts.voice || prefs().voice === "always") speakAloud(m); };
    const date = today();
    const metric = olvBrainMetricQuestion(q, date, lastMetric);
    lastMetric = null;
    if (metric) {
      bubble("me", q);
      const message = bubble("ai", "عم أجيب الرقم من التقرير…");
      try {
        const answer = await olvBrainLoadMetric(window.supabaseClient, metric, date);
        message.textContent = answer.text;
        answerLinks(message, [answer]);
        history.push({ role: "user", text: q }, { role: "assistant", text: answer.text });
        lastMetric = metric.kind;
        if (opts.voice || prefs().voice === "always") speakAloud(answer.text);
        feel("happy", 1200); pulse("nod", 600);
      } catch (_) {
        message.classList.add("err");
        message.textContent = "تعذّر جلب الرقم من التقرير. جرّب كمان مرة.";
      }
      return true;
    }
    if (/(نلعب|العب|إلعب|غميض|غمّيض)/.test(q) && window.__olvBotAlive) {
      bubble("me", q); reply("يلا! سكّر النافذة ودوّر عليّ");
      setTimeout(() => { closePanel(); window.__olvBotAlive.game(); }, 900);
      return true;
    }
    if (/(شو|ايش|إيش) (تعلمت|تعلّمت)|شو بتعرف عن(ا|نا)/.test(q)) {
      if (!lastD) { try { await watch(true); } catch (_) { /* */ } }
      const lines = insightLines();
      bubble("me", q);
      reply(lines.length ? "هاد اللي تعلّمته عنكم لحالي من أرقامكم:\n• " + lines.join("\n• ") : "لسا عم بجمع أرقام، ارجعلي بعد كم يوم.");
      feel("happy", 1400); pulse("nod", 600);
      return true;
    }
    if (await smartCommand(q, opts)) return true;
    if (/تقرير (ال)?(اسبوع|أسبوع)/.test(q)) { const w = await showWeekly(q); if (w && (opts.voice || prefs().voice === "always")) speakAloud(w.lines.join(". ") + ". " + w.tip); return true; }
    const tm = q.match(/^\s*(ضيف|أضف|اضف|حط|سجّل|سجل|ذكرني|ذكّرني)\s*(لي|لل)?\s*(مهمة|مهمه|ب|إني|اني)\s*:?\s*(.{2,})$/);
    if (tm && /مهم|ذك/.test(tm[0])) {
      bubble("me", q);
      addTask(tm[4]); refreshTasks();
      reply(`ضفتها لمهام اليوم: «${tm[4].trim()}»`);
      feel("happy", 1000); pulse("nod", 600);
      return true;
    }
    const payWords = /دفعة|دفعه|سدّد|سدد|ادفع|إدفع/.test(q);
    if (!lastD && (payWords || /قديش|كم|مين|شو/.test(q))) { try { await watch(true); } catch (_) { /* */ } }
    if (lastD) {
      const a = olvBrainQuickAnswer(q, { ...lastD, dayMood });
      if (a) { bubble("me", q); reply(a); feel("happy", 1200); pulse("nod", 600); return true; }
    }
    const pay = olvBrainParsePayment(q, (lastD && lastD.suppliers) || (liveCache.suppliers || []));
    if (pay) {
      bubble("me", q);
      const here = page === "suppliers.html";
      reply(`فهمت: دفعة ${money(pay.amount)} لـ ${pay.supplierName} (${METHOD_LABEL[pay.method]})، اليوم. ${here ? "عبّيتلك الخانات، راجعها واكبس «تسجيل دفعة»." : "عم وديك على الموردين وبعبّيها، وإنت بتكبس «تسجيل دفعة»."}`);
      feel("happy", 1400); pulse("nod", 700);
      if (here) { await wait(900); closePanel(); await fillPayment(pay); }
      else { try { sessionStorage.setItem(PAY_KEY, JSON.stringify({ at: Date.now(), pay })); } catch (_) { /* */ } setTimeout(() => { location.href = "suppliers.html"; }, 1200); }
      return true;
    }
    if (payWords && /\d|[٠-٩]/.test(q) && !/مصروف|مصاريف/.test(q)) {
      bubble("me", q);
      reply("فهمت إنها دفعة لمورّد، بس ما عرفت مين المورّد. اكتب اسمه متل ما هو بقائمة الموردين، مثلاً «سجّل دفعة 50 لنستليه».");
      feel("curious", 1400);
      return true;
    }
    return false;
  }
  // بيعبّي نموذج «تسجيل دفعة» للمورّد بس، ما بيحفظ
  async function fillPayment(pay) {
    for (let i = 0; i < 30 && !document.querySelector("[data-select]"); i++) await wait(200);
    const card = document.querySelector(`[data-select="${window.CSS.escape(pay.supplierId)}"]`);
    if (!card) { speak(`ما لقيت ${pay.supplierName} بقائمة الموردين. دوّر عليه وسجّل الدفعة إنت`, 7000, "must"); return; }
    card.click();
    const $id = (id) => document.getElementById(id);
    for (let i = 0; i < 30 && ($id("detail-group") || {}).hidden !== false; i++) await wait(150);
    await wait(600);
    if ($id("pay-amount")) setValue($id("pay-amount"), String(pay.amount));
    if ($id("pay-date")) setValue($id("pay-date"), today());
    const r = document.querySelector(`#pay-method input[value="${pay.method}"]`);
    if (r) { r.checked = true; r.dispatchEvent(new Event("change", { bubbles: true })); }
    if ($id("pay-desc") && !$id("pay-desc").value) setValue($id("pay-desc"), "دفعة " + METHOD_LABEL[pay.method]);
    const btn = document.querySelector("#payment-form button[type=submit]");
    if (btn) { btn.scrollIntoView({ block: "center", behavior: reduce ? "auto" : "smooth" }); flag(btn, true); setTimeout(() => flag(btn, false), 7000); }
    feel("happy", 1600); pulse("hop", 600);
    speak(`عبّيتلك دفعة ${money(pay.amount)} لـ ${pay.supplierName}. راجعها واكبس «تسجيل دفعة»`, 7000, "must");
  }
  async function pendingPayment() {
    let c = null;
    try { c = JSON.parse(sessionStorage.getItem(PAY_KEY) || "null"); sessionStorage.removeItem(PAY_KEY); } catch (_) { return; }
    if (!c || Date.now() - c.at > 2 * 60e3) return;
    await wait(800);
    await fillPayment(c.pay);
  }

  // ---- صورة فاتورة على الرفيق ← فاتورة مشتريات جديدة، وبيكبس «اقرأ الفاتورة» (المالك بيراجع وبيحفظ) ----
  async function shrink(f) {
    if (!f.type.startsWith("image/") || f.type === "image/gif") return f;
    try {
      const bmp = await createImageBitmap(f);
      const k = Math.min(1, 1800 / Math.max(bmp.width, bmp.height));
      const c = document.createElement("canvas");
      c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
      c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
      const blob = await new Promise((r) => c.toBlob(r, "image/jpeg", 0.82));
      return blob ? new File([blob], (f.name || "invoice").replace(/\.\w+$/, "") + ".jpg", { type: "image/jpeg" }) : f;
    } catch (_) { return f; } // HEIC وغيره: بنبعته زي ما هو
  }
  const toData = (f) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(f); });
  async function takeInvoice(list) {
    const files = [...list].filter((f) => f.type.startsWith("image/") || f.type === "application/pdf").slice(0, 6);
    if (!files.length) { feel("sad", 1200); speak("هاد مش صورة فاتورة. ابعتلي صورة أو PDF", 5000, "must"); return; }
    busy("think");
    const small = await Promise.all(files.map(shrink));
    if (page === "purchase-invoices.html") { if (panel) closePanel(); show(base); await fillInvoice(small); return; }
    try {
      const data = await Promise.all(small.map(async (f) => ({ name: f.name, type: f.type, data: await toData(f) })));
      sessionStorage.setItem(INV_KEY, JSON.stringify({ at: Date.now(), files: data }));
    } catch (_) { show(base); feel("sad", 1400); speak("الصورة كبيرة كتير. افتح فواتير المشتريات وحطها هناك", 7000, "must"); return; }
    show(base); feel("happy", 1200); pulse("hop", 600);
    if (panel && panel.classList.contains("on")) bubble("ai", `استلمت ${files.length > 1 ? files.length + " صور" : "الفاتورة"}. عم وديك على فاتورة مشتريات جديدة وبقرأها عنك…`);
    else speak("استلمت الفاتورة، عم وديك على فواتير المشتريات وبقرأها…", 4000, "must");
    setTimeout(() => { location.href = "purchase-invoices.html"; }, 1100);
  }
  async function fillInvoice(files) {
    const $id = (id) => document.getElementById(id);
    for (let i = 0; i < 40 && !$id("pi-file"); i++) await wait(200);
    const grp = $id("pi-form-group"), input = $id("pi-file");
    if (!input) return;
    if (grp && grp.hidden && $id("pv-new")) { $id("pv-new").click(); await wait(500); }
    const dt = new DataTransfer();
    files.forEach((f) => dt.items.add(f));
    input.files = dt.files;
    input.dispatchEvent(new Event("change", { bubbles: true }));
    const ai = $id("pi-ai-btn");
    for (let i = 0; i < 20 && ai && (ai.hidden || ai.disabled); i++) await wait(150);
    if (ai && !ai.hidden && !ai.disabled) {
      ai.scrollIntoView({ block: "center", behavior: reduce ? "auto" : "smooth" });
      ai.click();
      busy("think");
      speak("عم إقرأ الفاتورة وعبّي الأصناف والأسعار…", 60000, "must");
      await wait(400);
      for (let i = 0; i < 300 && ai.disabled; i++) await wait(500); // الصفحة بترجّع الزر لما تخلص القراءة
      holdSay = 0; show(base);
      const err = document.getElementById("err");
      if (err && err.style.display !== "none" && err.textContent.trim()) { feel("sad", 1600); speak("ما زبطت القراءة، شوف الرسالة فوق وجرّب كمان مرة", 7000, "must"); }
      else { feel("happy", 1600); pulse("hop", 600); speak("خلصت! عبّيت الأصناف والأسعار. راجع كل سطر (الأحمر مش موجود بالمخزون) وبعدين احفظ", 9000, "must"); }
    } else speak("حطيتلك الصورة بالفاتورة. اكبس «اقرأ الفاتورة»", 7000, "must");
  }
  async function pendingInvoice() {
    let c = null;
    try { c = JSON.parse(sessionStorage.getItem(INV_KEY) || "null"); sessionStorage.removeItem(INV_KEY); } catch (_) { return; }
    if (!c || Date.now() - c.at > 3 * 60e3 || !c.files || !c.files.length) return;
    const files = await Promise.all(c.files.map(async (x) => new File([await (await fetch(x.data)).blob()], x.name, { type: x.type })));
    await wait(1000);
    await fillInvoice(files);
  }
  function setupDrop() {
    const has = (e) => e.dataTransfer && [...e.dataTransfer.types].includes("Files");
    bot.addEventListener("dragenter", (e) => { if (has(e)) { e.preventDefault(); bot.classList.add("drop"); busy("surprised"); } });
    bot.addEventListener("dragover", (e) => { if (has(e)) { e.preventDefault(); e.dataTransfer.dropEffect = "copy"; } });
    bot.addEventListener("dragleave", () => { bot.classList.remove("drop"); show(base); });
    bot.addEventListener("drop", (e) => {
      bot.classList.remove("drop");
      if (!has(e)) return;
      e.preventDefault(); e.stopPropagation();
      feel("love", 1200); hearts(3);
      takeInvoice(e.dataTransfer.files);
    });
  }

  // ---- مظهر المناسبات ----
  const SEASONS = {
    ramadan: { label: "رمضان", svg: `<svg class="acc-lantern" viewBox="0 0 24 40"><path d="M12 0v6" stroke="#c9a227" stroke-width="1.5"/><path d="M7 8h10l-1.5-2h-7z" fill="#c9a227"/><path d="M6.5 9h11l1.5 6v12l-2 4H7l-2-4V15z" fill="#7c3aed" stroke="#c9a227" stroke-width="1.2"/><path d="M8.5 13h7l1 3v9l-1 3h-7l-1-3v-9z" fill="#ffd36e"/><path d="M12 15c-1.6 2-1.6 5 0 9 1.6-4 1.6-7 0-9z" fill="#ff9d3b"/><path d="M8 31h8l-1 2H9z" fill="#c9a227"/></svg><svg class="acc-moon" viewBox="0 0 20 20"><path d="M13 2a8 8 0 1 0 5 13A7 7 0 0 1 13 2z" fill="#ffd36e"/></svg>` },
    eid: { label: "العيد", svg: `<svg class="acc-hat" viewBox="0 0 30 34"><path d="M15 2 3 30h24z" fill="#ec4899"/><path d="M15 2 9 16l6 1 3-9z" fill="#f9a8d4"/><path d="M6.5 22 23.5 24M10 14l10 2" stroke="#ffd36e" stroke-width="2.4" stroke-linecap="round"/><ellipse cx="15" cy="30" rx="13" ry="3.2" fill="#7c3aed"/><circle cx="15" cy="3" r="3.2" fill="#ffd36e"/></svg>` },
    winter: { label: "الشتا", svg: `<svg class="acc-beanie" viewBox="0 0 60 30"><circle cx="30" cy="5" r="5" fill="#f8fafc"/><path d="M8 26C8 12 18 7 30 7s22 5 22 19z" fill="#6366f1"/><path d="M14 13l6 13M24 9l3 17M36 9l-3 17M46 13l-6 13" stroke="#818cf8" stroke-width="2"/><rect x="5" y="22" width="50" height="8" rx="4" fill="#4338ca"/></svg>` },
    summer: { label: "الصيف", svg: `<svg class="acc-shades" viewBox="0 0 56 18"><path d="M3 4h20l-2 9a4 4 0 0 1-4 3h-8a4 4 0 0 1-4-3zM33 4h20l-2 9a4 4 0 0 1-4 3h-8a4 4 0 0 1-4-3z" fill="#1e1b4b" stroke="#f97316" stroke-width="1.6"/><path d="M23 6c2-1.5 8-1.5 10 0" stroke="#f97316" stroke-width="2" fill="none"/><path d="M7 7l5 0M37 7l5 0" stroke="#a5b4fc" stroke-width="1.6" stroke-linecap="round"/></svg>` },
  };
  // ---- شكله: المالك بيختار الشخصية (كلها تصاميم أصلية). نفس العيون والمشاعر والحركات على الكل ----
  // كل شخصية = ألوان للراس والوجه (CSS حسب data-skin) + طبقة ورا الراس (دينين، ذيل…) + طبقة قدّام (أنف، شعر، قبعة…).
  const SKINS = {
    robot: { label: "روبوت", b: "", f: "" },
    pup: { label: "جرو",
      b: `<svg class="sk-pup-ears" viewBox="0 0 92 60"><defs><linearGradient id="skpe" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#6e3a12"/><stop offset=".5" stop-color="#9c5a26"/><stop offset="1" stop-color="#5e300d"/></linearGradient></defs><path d="M15 5C2 7-3 30 3 47c3 9 13 9 16 0 3-10 3-25 8-36z" fill="url(#skpe)"/><path d="M77 5c13 2 18 25 12 42-3 9-13 9-16 0-3-10-3-25-8-36z" fill="url(#skpe)"/><path d="M13 12c-5 7-7 21-4 31M79 12c5 7 7 21 4 31" stroke="#4a2408" stroke-width="1.4" fill="none" stroke-linecap="round" opacity=".7"/><path d="M8.5 22c-1.6 6-1.4 13 .4 19M83.5 22c1.6 6 1.4 13-.4 19M16 18c-1 5-1 9 0 13M76 18c1 5 1 9 0 13" stroke="#c9884a" stroke-width=".9" fill="none" stroke-linecap="round" opacity=".55"/></svg>`,
      f: `<svg class="sk-pup-face" viewBox="0 0 30 22"><defs><radialGradient id="skpn" cx=".38" cy=".3" r=".85"><stop offset="0" stop-color="#6b4a3a"/><stop offset=".55" stop-color="#1c110b"/><stop offset="1" stop-color="#070403"/></radialGradient></defs><path d="M9.2 4C9.2 1.4 12 .4 15 .4s5.8 1 5.8 3.6c0 2.6-3.4 5.2-5.8 5.2S9.2 6.6 9.2 4z" fill="url(#skpn)"/><ellipse cx="12.4" cy="2.4" rx="2.3" ry="1" fill="#fff" opacity=".6"/><path d="M13.2 5.5c.5.4 1 .4 1.4.1M15.4 5.6c.4.3.9.3 1.4-.1" stroke="#000" stroke-width=".7" opacity=".55" fill="none"/><path d="M15 9.2v3.2M15 12.4c-1.8 2.8-5.8 3-7.4.4M15 12.4c1.8 2.8 5.8 3 7.4.4" stroke="#2b1a10" stroke-width="1.3" fill="none" stroke-linecap="round"/><path class="sk-tongue" d="M12.4 14.4h5.2v3.6a2.6 2.6 0 0 1-5.2 0z" fill="#f472b6"/><path class="sk-tongue" d="M15 14.8v3.8" stroke="#db2777" stroke-width=".7"/><g fill="#6b3a14" opacity=".45"><circle cx="9" cy="10.6" r=".55"/><circle cx="7.4" cy="12" r=".55"/><circle cx="9.4" cy="12.8" r=".55"/><circle cx="21" cy="10.6" r=".55"/><circle cx="22.6" cy="12" r=".55"/><circle cx="20.6" cy="12.8" r=".55"/></g></svg><span class="sk-spot"></span><span class="sk-brows"></span>` },
    boy: { label: "ولد مغامر",
      b: `<svg class="sk-boy-ears" viewBox="0 0 84 24"><defs><radialGradient id="skbe" cx=".45" cy=".4" r=".7"><stop offset="0" stop-color="#f6c39b"/><stop offset="1" stop-color="#d08b5c"/></radialGradient></defs><ellipse cx="7" cy="12" rx="7" ry="9" fill="url(#skbe)"/><ellipse cx="77" cy="12" rx="7" ry="9" fill="url(#skbe)"/><path d="M5 7c3 2 4 7 2 11M79 7c-3 2-4 7-2 11" stroke="#b9714a" stroke-width="1.4" fill="none" stroke-linecap="round"/></svg>`,
      f: `<svg class="sk-boy-cap" viewBox="0 0 80 40"><defs><linearGradient id="skbc" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fdba74"/><stop offset=".35" stop-color="#f97316"/><stop offset="1" stop-color="#c2410c"/></linearGradient><linearGradient id="skbh" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#5a3c28"/><stop offset="1" stop-color="#24160d"/></linearGradient></defs><path d="M9 31c0-15 13-25 31-25s31 10 31 25l-3 2.6c-1.6-4.6-4.6-7.4-7.6-8.6l-2.4 4.6-2.6-5.6-3.4 4.8-2.8-5.8-3.4 5.2-2.8-5.4-3 5.6-3.6-4.8-2.6 5.6c-3 1.2-6.4 4.2-8.4 8.4z" fill="url(#skbh)"/><path d="M14 26c0-13 12-21 26-21s26 8 26 21c-8-4-17-6-26-6s-18 2-26 6z" fill="url(#skbc)"/><path d="M40 5.6v14.4M27 8.2c-2 5-3 9-3 13.4M53 8.2c2 5 3 9 3 13.4" stroke="#9a3412" stroke-width=".8" fill="none" opacity=".55"/><ellipse cx="30" cy="11" rx="7" ry="2.6" fill="#fff" opacity=".28" transform="rotate(-14 30 11)"/><path d="M14 26c8-4 17-6 26-6s18 2 26 6l-1.4 3.4c-7.4-3-15.6-4.6-24.6-4.6s-17.2 1.6-24.6 4.6z" fill="#9a3412"/><path d="M15.6 25.4c8-3.6 16-5.4 24.4-5.4s16.4 1.8 24.4 5.4" stroke="#fed7aa" stroke-width=".7" stroke-dasharray="1.6 1.4" fill="none" opacity=".85"/><path d="M45 20.6c12 .6 22 3.6 30 8.4-1 3.4-4.4 4.4-8.6 3-7.4-3-14-4.8-21.4-5.4z" fill="#c2410c"/><path d="M47 22.4c10 .8 18 3.2 25 7" stroke="#fdba74" stroke-width=".7" fill="none" opacity=".6"/><circle cx="40" cy="5.8" r="2.1" fill="#9a3412"/><circle cx="40" cy="14" r="4.4" fill="#facc15" stroke="#a16207" stroke-width="1"/><path d="M38 14l1.5 1.5 3-3" stroke="#a16207" stroke-width="1.2" fill="none" stroke-linecap="round"/></svg><span class="sk-freckles"></span><span class="sk-nose"></span>` },
    cat: { label: "بسّة",
      b: `<svg class="sk-cat-ears" viewBox="0 0 80 34"><defs><linearGradient id="skce" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#7c74a6"/><stop offset="1" stop-color="#b1aacf"/></linearGradient><linearGradient id="skci" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f472b6"/><stop offset="1" stop-color="#fbcfe8"/></linearGradient></defs><path d="M6 34 10 2l22 22z" fill="url(#skce)"/><path d="M74 34 70 2 48 24z" fill="url(#skce)"/><path d="M11 26 13 10l11 11z" fill="url(#skci)"/><path d="M69 26 67 10 56 21z" fill="url(#skci)"/><path d="M13 12l2 9M67 12l-2 9M15 13l3 7M65 13l-3 7" stroke="#fff" stroke-width=".6" opacity=".7"/></svg><svg class="sk-cat-tufts" viewBox="0 0 84 20"><path d="M6 2 0 9l5 1-4 6 7-3 1 5 4-8zM78 2l6 7-5 1 4 6-7-3-1 5-4-8z" fill="#c9c3e2"/></svg>`,
      f: `<svg class="sk-cat-face" viewBox="0 0 60 26"><defs><radialGradient id="skcn" cx=".4" cy=".3" r=".8"><stop offset="0" stop-color="#fbcfe8"/><stop offset="1" stop-color="#db2777"/></radialGradient></defs><path d="M26.6 5.6c0-1 1.6-1.4 3.4-1.4s3.4.4 3.4 1.4c0 1-1.8 3-3.4 3.8-1.6-.8-3.4-2.8-3.4-3.8z" fill="url(#skcn)"/><ellipse cx="29" cy="5" rx="1.2" ry=".5" fill="#fff" opacity=".7"/><path d="M30 9.4v2.4M30 11.8c-1.6 2.2-4.4 2.2-5.4.4M30 11.8c1.6 2.2 4.4 2.2 5.4.4" stroke="#2f2a4a" stroke-width="1.2" fill="none" stroke-linecap="round"/><path d="M3 6.4l16 2.6M2 12l17 .8M4 17l15-3M41 9l16-2.6M41 12.8 58 12M41 14l15 3" stroke="#4b4470" stroke-width=".7" opacity=".5" stroke-linecap="round"/><g fill="#8a82b0" opacity=".5"><circle cx="21" cy="9" r=".5"/><circle cx="20" cy="11" r=".5"/><circle cx="39" cy="9" r=".5"/><circle cx="40" cy="11" r=".5"/></g></svg><svg class="sk-cat-stripes" viewBox="0 0 30 12"><path d="M15 1v9M8 2l2 7M22 2l-2 7" stroke="#8a82b0" stroke-width="2.4" stroke-linecap="round" opacity=".75"/></svg>` },
    cup: { label: "فنجان قهوة",
      b: `<svg class="sk-cup-saucer" viewBox="0 0 90 22"><defs><linearGradient id="sksa" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset=".6" stop-color="#e6e3f3"/><stop offset="1" stop-color="#bdb8d8"/></linearGradient></defs><ellipse cx="45" cy="12" rx="44" ry="9" fill="url(#sksa)"/><ellipse cx="45" cy="10" rx="30" ry="5" fill="#d9d5ec"/><path d="M8 11c10 4 64 4 74 0" stroke="#fff" stroke-width="1.2" fill="none" opacity=".8"/></svg><svg class="sk-cup-handle" viewBox="0 0 22 30"><defs><linearGradient id="skch" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#cfcbe4"/><stop offset=".5" stop-color="#ffffff"/><stop offset="1" stop-color="#bdb8d8"/></linearGradient></defs><path d="M2 4c12-2 18 4 18 11S14 28 2 26" fill="none" stroke="url(#skch)" stroke-width="6" stroke-linecap="round"/><path d="M4 5.6c9-1 13 4 13 9.4" fill="none" stroke="#fff" stroke-width="1.4" stroke-linecap="round" opacity=".8"/></svg>`,
      f: `<svg class="sk-cup-top" viewBox="0 0 68 14"><defs><radialGradient id="skcc" cx=".5" cy=".5" r=".55"><stop offset="0" stop-color="#a0663a"/><stop offset=".7" stop-color="#7a4a2a"/><stop offset="1" stop-color="#4a2a16"/></radialGradient></defs><ellipse cx="34" cy="7" rx="32" ry="6.4" fill="#f4f2fb"/><ellipse cx="34" cy="7" rx="32" ry="6.4" fill="none" stroke="#c9c5df" stroke-width=".8"/><ellipse cx="34" cy="7.4" rx="27" ry="4.6" fill="url(#skcc)"/><path d="M34 10.6c-3.4-2.2-5.8-3.6-5.8-5.1 0-1.3 1.1-2 2.1-2 1.5 0 2.8 1 3.7 2.1.9-1.1 2.2-2.1 3.7-2.1 1 0 2.1.7 2.1 2 0 1.5-2.4 2.9-5.8 5.1z" fill="#f8e7cc"/><path d="M34 5v5" stroke="#c99a6a" stroke-width=".5"/><ellipse cx="22" cy="5.4" rx="4" ry=".9" fill="#fff" opacity=".35"/></svg><svg class="sk-steam" viewBox="0 0 40 26"><path d="M12 24c-4-5 4-8 0-13s4-8 0-11M28 24c-4-5 4-8 0-13s4-8 0-11" stroke="#c7c3dd" stroke-width="2.6" fill="none" stroke-linecap="round"/></svg><span class="sk-band"></span><span class="sk-shine"></span>` },
  };
  function applySkin() {
    if (!bot) return;
    const k = SKINS[prefs().skin] ? prefs().skin : "robot";
    bot.dataset.skin = k;
    const b = bot.querySelector(".nb-skin-b"), f = bot.querySelector(".nb-skin-f");
    if (b) b.innerHTML = SKINS[k].b;
    if (f) f.innerHTML = SKINS[k].f;
  }

  // إكسسوارات بيختارها المالك (مش مناسبات)
  SEASONS.crown = { label: "تاج", svg: `<svg class="acc-crown" viewBox="0 0 40 24"><path d="M3 21 1 6l10 7 9-12 9 12 10-7-2 15z" fill="#facc15" stroke="#b45309" stroke-width="1.4" stroke-linejoin="round"/><rect x="3" y="18" width="34" height="5" rx="2" fill="#f59e0b"/><circle cx="20" cy="13" r="2.6" fill="#ec4899"/><circle cx="10" cy="16" r="1.8" fill="#6366f1"/><circle cx="30" cy="16" r="1.8" fill="#6366f1"/></svg>` };
  SEASONS.bow = { label: "فيونكة", svg: `<svg class="acc-bow" viewBox="0 0 36 20"><path d="M18 10 3 2c-3 4-3 12 0 16zM18 10l15-8c3 4 3 12 0 16z" fill="#ec4899" stroke="#be185d" stroke-width="1.3" stroke-linejoin="round"/><rect x="14" y="6" width="8" height="8" rx="3" fill="#f472b6" stroke="#be185d" stroke-width="1.3"/></svg>` };
  SEASONS.headphones = { label: "سماعات", svg: `<svg class="acc-phones" viewBox="0 0 80 50"><path d="M8 34C8 14 22 4 40 4s32 10 32 30" fill="none" stroke="#312e81" stroke-width="5" stroke-linecap="round"/><rect x="0" y="28" width="14" height="20" rx="6" fill="#6366f1" stroke="#312e81" stroke-width="2"/><rect x="66" y="28" width="14" height="20" rx="6" fill="#6366f1" stroke="#312e81" stroke-width="2"/></svg>` };
  SEASONS.balloons = { label: "بالونات", svg: `<svg class="acc-balloons" viewBox="0 0 44 70"><path d="M22 68 12 30M22 68 22 24M22 68 33 32" stroke="#64748b" stroke-width="1"/><ellipse cx="12" cy="20" rx="10" ry="12" fill="#ec4899"/><ellipse cx="33" cy="22" rx="10" ry="12" fill="#f97316"/><ellipse cx="22" cy="13" rx="11" ry="13" fill="#6366f1"/><ellipse cx="18" cy="8" rx="3" ry="4.4" fill="#fff" opacity=".45"/><ellipse cx="8" cy="15" rx="2.4" ry="3.6" fill="#fff" opacity=".45"/><ellipse cx="29" cy="17" rx="2.4" ry="3.6" fill="#fff" opacity=".45"/></svg>` };
  let worn = null; // إكسسوار مؤقت (مثلاً تاج بيوم قياسي)
  function wear(k) { worn = k; applySeason(); }
  function seasonNow() {
    const p = prefs().season || "auto";
    if (p === "auto" && worn && SEASONS[worn]) return worn;
    if (p === "off") return null;
    if (SEASONS[p]) return p;
    return typeof olvBrainSeason === "function" ? olvBrainSeason(today()) : null;
  }
  function applySeason() {
    if (!bot) return;
    const s = seasonNow();
    bot.dataset.season = s || "";
    const acc = bot.querySelector(".nb-acc");
    if (acc) acc.innerHTML = s ? SEASONS[s].svg : "";
  }

  // ---------------- الفحص وإنت بتكتب ----------------
  // على صفحتي المصروفات وفواتير المشتريات: لما تكتب تاريخ أو مبلغ أو رقم فاتورة، بيفحص قبل ما تحفظ.
  // بيعلّم الخانة بإطار أحمر وبيحكيلك، وإذا في تصحيح أكيد (تاريخ) بتكبس على الفقاعة وبيصحّحه بالخانة (ما بيحفظ شي).
  const GUARD = {
    "expenses.html": { date: "#expense_date", amount: "#amount", desc: "#description", form: "#add-group", edit: () => /تعديل/.test((document.getElementById("add-title") || {}).textContent || "") },
    "purchase-invoices.html": { date: "#pi-date", supplier: "#pi-supplier", no: "#pi-no", total: "#pi-total", edit: () => !!document.getElementById("pi-edit-banner") },
  };
  const said = new Map(); // نفس الملاحظة ما بتنعاد
  function sayOnce(key, text, kind, fixLabel, fix) {
    if (said.get(key) && Date.now() - said.get(key) < 10 * 60e3) return;
    said.set(key, Date.now());
    feel("worried", 2600); pulse("wiggle", 700);
    say._fixLabel = fixLabel || "";
    speak(text, 9000, kind);
    if (kind === "fix") say._fix = fix;
  }
  function flag(el, on) { if (el) el.classList.toggle("olv-guard-flag", !!on); }
  function setValue(el, v) {
    el.value = v;
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
  }
  function setupGuard(g) {
    const q = (sel) => (sel ? document.querySelector(sel) : null);
    let t = 0;
    const run = async (target) => {
      try {
        await ensureLive();
        const db = window.supabaseClient;
        const td = today();
        const dEl = q(g.date);
        const date = dEl && dEl.value;
        // 1) التاريخ
        if (dEl && (!target || target === dEl)) {
          const bad = olvGuardDate(date, td);
          flag(dEl, bad);
          if (bad) sayOnce("date:" + date, bad.text, "fix", "خلّيه " + bad.suggest, () => { setValue(dEl, bad.suggest); flag(dEl, false); });
          if (bad) return;
        }
        if (!date || g.edit()) return;
        // 2) مصروف مكرر
        if (g.amount) {
          const aEl = q(g.amount), amount = aEl && aEl.value;
          if (!(Number(amount) > 0)) return;
          const hit = olvGuardDupExpense(await olvGuardLoadExpenses(db, date), { amount, description: (q(g.desc) || {}).value });
          flag(aEl, hit);
          if (hit) sayOnce("exp:" + date + ":" + amount + ":" + hit.hit.id, hit.text, "must");
        }
        // 3) فاتورة مكررة
        if (g.supplier) {
          const sEl = q(g.supplier), sup = sEl && sEl.value;
          if (!sup) return;
          const nEl = q(g.no);
          const total = Number(String((q(g.total) || {}).textContent || "").replace(/[^\d.]/g, "")) || 0;
          const hit = olvGuardDupInvoice(await olvGuardLoadInvoices(db, sup, date), { invoice_no: nEl && nEl.value, total });
          flag(nEl, hit && hit.sev === "high");
          if (hit) sayOnce("inv:" + sup + ":" + date + ":" + hit.hit.id + ":" + hit.sev, hit.text, "must");
        }
      } catch (e) { console.warn("[olv-bot] فحص الخانات:", e); }
    };
    const sels = [g.date, g.amount, g.desc, g.supplier, g.no].filter(Boolean).join(",");
    document.addEventListener("change", (e) => {
      const el = e.target;
      if (!el.matches || !el.matches(sels)) return;
      clearTimeout(t);
      t = setTimeout(() => run(el), 500);
    });
  }

  // ---------------- السحب والمداعبة ----------------
  const POS_KEY = "olv_audit_bot_pos_v1";
  function restorePos() {
    try {
      const p = JSON.parse(localStorage.getItem(POS_KEY) || "null");
      if (!p) return;
      const y = Math.max(70, Math.min(innerHeight - 100, p.y * innerHeight));
      bot.style.top = y + "px"; bot.style.bottom = "auto";
      if (p.side === "left") { bot.style.left = "14px"; bot.style.right = "auto"; } else { bot.style.right = "14px"; bot.style.left = "auto"; }
    } catch (_) { /* المكان الافتراضي */ }
  }
  function enableDrag() {
    let start = null, moved = false, justDragged = false, turns = [], lastDx = 0, lastX = 0, trail = [];
    bot.addEventListener("pointerdown", (e) => {
      if (e.button !== 0) return;
      const r = bot.getBoundingClientRect();
      start = { x: e.clientX, y: e.clientY, ox: e.clientX - r.left, oy: e.clientY - r.top };
      moved = false; turns = []; lastX = e.clientX; lastDx = 0; trail = [];
      bot.setPointerCapture(e.pointerId);
    });
    bot.addEventListener("pointermove", (e) => {
      if (!start) return;
      if (!moved && Math.hypot(e.clientX - start.x, e.clientY - start.y) < 7) return;
      if (!moved) { moved = true; bot.classList.add("dragging"); show("surprised"); lookAhead(); if (say) say.classList.remove("on"); }
      // هزّ سريع يمين وشمال = بيدوخ
      const dx = e.clientX - lastX; lastX = e.clientX;
      if (Math.abs(dx) > 6 && Math.sign(dx) !== Math.sign(lastDx || dx)) { turns.push(Date.now()); turns = turns.filter((t) => Date.now() - t < 900); }
      if (dx) lastDx = dx;
      if (turns.length >= 4 && mood !== "dizzy") show("dizzy");
      trail.push({ t: performance.now(), x: e.clientX, y: e.clientY }); if (trail.length > 8) trail.shift();
      bot.style.left = Math.max(4, Math.min(innerWidth - 80, e.clientX - start.ox)) + "px";
      bot.style.top = Math.max(60, Math.min(innerHeight - 90, e.clientY - start.oy)) + "px";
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
        e.preventDefault();
        // رمي: إذا فلّته وهو ماشي بسرعة بيطير وبيرتطم بالأطراف (bot-alive.js) وبعدين بيلزق عالطرف
        const now = performance.now(), rec = trail.filter((p) => now - p.t < 90);
        const a = rec[0], b = rec[rec.length - 1];
        const vx = a && b && b.t > a.t ? (b.x - a.x) / (b.t - a.t) : 0, vy = a && b && b.t > a.t ? (b.y - a.y) / (b.t - a.t) : 0;
        if (Math.hypot(vx, vy) > 0.9 && mood !== "dizzy" && window.__olvBotAlive) { window.__olvBotAlive.fling(vx, vy, snap); return; }
        if (mood === "dizzy") { feel("dizzy", 1600); setTimeout(() => speak("دوّختني!", 2200), 200); }
        else { feel("happy", 1100); pulse("hop", 600); }
        snap();
      }
    };
    function snap() {
        const r = bot.getBoundingClientRect();
        const side = r.left + r.width / 2 < innerWidth / 2 ? "left" : "right";
        bot.style.transition = reduce ? "" : "left .35s cubic-bezier(.34,1.56,.64,1)";
        bot.style.left = side === "left" ? "14px" : (innerWidth - 14 - r.width) + "px";
        setTimeout(() => { bot.style.transition = ""; if (side === "right") { bot.style.right = "14px"; bot.style.left = "auto"; } if (panel && panel.classList.contains("on")) placePanel(); }, 380);
        try { localStorage.setItem(POS_KEY, JSON.stringify({ side, y: r.top / innerHeight })); } catch (_) { /* */ }
    }
    bot.addEventListener("pointerup", end);
    bot.addEventListener("pointercancel", end);
    bot.addEventListener("click", () => {
      if (justDragged) return;
      activity();
      if (window.__olvBotAlive && window.__olvBotAlive.onClick()) return; // لعبة الغميضة: لقيته
      if (panel && panel.classList.contains("on")) { closePanel(); feel("happy", 900); return; }
      feel("wink", 420); pulse("hop", 600);
      setTimeout(openPanel, reduce ? 0 : 260);
    });
    // مداعبة: تمرير الماوس فوقه رايح جاي = بينبسط وبتطلع قلوب
    let pet = [], petDir = 0, petX = 0;
    bot.addEventListener("pointermove", (e) => {
      if (start || e.pointerType === "touch") return;
      const d = Math.sign(e.clientX - petX); petX = e.clientX;
      if (d && d !== petDir) { petDir = d; pet.push(Date.now()); pet = pet.filter((t) => Date.now() - t < 1400); }
      if (pet.length >= 5 && mood !== "love") { pet = []; feel("love", 1800); hearts(5); speak("هههه بتدغدغني!", 1800); }
    });
    bot.addEventListener("mouseenter", () => { if (!BUSY.includes(mood) && !transientT && !(panel && panel.classList.contains("on"))) feel(base === "worried" ? "curious" : "happy", 1200); });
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
    bot.innerHTML = BODY;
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
    setTimeout(microLoop, 6000);
    setInterval(lifeTick, 1000);
    hookToasts();
    say.addEventListener("click", () => {
      if (!say.classList.contains("act")) return;
      say.classList.remove("on");
      if (say._fix) { const f = say._fix; say._fix = null; f(); feel("happy", 1200); pulse("nod", 700); return; }
      openPanel();
    });
    if (GUARD[page]) setupGuard(GUARD[page]);
    applyPrefs();
    setInterval(chattyTick, 6 * 60e3);
    if (page === "expenses.html") setTimeout(() => ensureLive().then(pendingCommand).catch(() => {}), 600);
    if (page === "suppliers.html") setTimeout(() => ensureLive().then(pendingPayment).catch(() => {}), 600);
    if (page === "purchase-invoices.html") setTimeout(() => pendingInvoice().catch((e) => console.warn("[olv-bot] الفاتورة:", e)), 600);
    setupDrop();
    // «الرفيق عايش» (bot-alive.js): حركات الماوس والمشاعر الزيادة والشخصية. بيحكي مع الرفيق من هالواجهة بس.
    window.__olvBot = {
      el: bot, reduce, show, feel, setMood, pulse, hearts, speak, prefs, today,
      mood: () => mood, isOpen: () => !!(panel && panel.classList.contains("on")), panel: () => panel,
      busyNow: () => BUSY.includes(mood) || !!transientT || bot.classList.contains("dragging"),
      wear, applyPrefs,
      offer(text, label, fn) { say._fixLabel = label; speak(text, 9000, "fix"); say._fix = fn; },
    };
    need("bot-alive.js").catch((e) => console.warn("[olv-bot] الحركات:", e));
    ensureLive().then(applySeason).catch(() => {});
    setTimeout(() => watch(false), 6000);
    setInterval(() => { if (!document.hidden) watch(false); }, WATCH_MS);
    document.addEventListener("visibilitychange", () => { if (!document.hidden && Date.now() - lastWatch > WATCH_MS) watch(false); });
    document.addEventListener("pointermove", onMove, { passive: true });
    ["keydown", "scroll", "touchstart"].forEach((ev) => document.addEventListener(ev, activity, { passive: true }));
    document.addEventListener("keydown", (e) => { if (e.key === "Escape" && panel && panel.classList.contains("on")) { closePanel(); bot.focus(); } });
    document.addEventListener("pointerdown", (e) => {
      if (panel && panel.classList.contains("on") && !panel.contains(e.target) && !bot.contains(e.target)) closePanel();
    });
    addEventListener("resize", () => { if (panel && panel.classList.contains("on")) placePanel(); });
    // ملاحظات مهمة من آخر فحص: قلقان وبيهز راسه كل شوي، ومرة بالجلسة بيحكي كم ملاحظة لهالصفحة
    const n = showBadge();
    if (n) setMood("worried");
    const greeted = greet();
    if (n) {
      const k = "olv_bot_said_" + page;
      if (!greeted && !sessionStorage.getItem(k) && !PENDING.some((k) => sessionStorage.getItem(k))) { sessionStorage.setItem(k, "1"); setTimeout(() => { pulse("wiggle", 700); speak(`لقيت ${n} ${n === 1 ? "ملاحظة" : "ملاحظات"} ${area ? "بـ" + AREA_LABEL[area] : ""}. اكبس عليّ`); }, 1600); }
      setInterval(() => { if (base === "worried" && mood === "worried" && !document.hidden && !(panel && panel.classList.contains("on"))) pulse("wiggle", 700); }, 24000);
    }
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
