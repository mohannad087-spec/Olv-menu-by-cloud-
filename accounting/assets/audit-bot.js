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
  }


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
  }`;

  const HEART = `<svg viewBox="0 0 24 24" width="100%" height="100%"><path fill="#ff6fa8" d="M12 21s-7.5-4.6-9.6-9.2C.8 8.2 3 4.5 6.6 4.5c2.1 0 3.6 1.2 5.4 3.2 1.8-2 3.3-3.2 5.4-3.2 3.6 0 5.8 3.7 4.2 7.3C19.5 16.4 12 21 12 21z"/></svg>`;
  const BODY = `<span class="nb-stage"><span class="nb-bob"><span class="nb-head">
      <span class="nb-ear l"></span><span class="nb-ear r"></span>
      <span class="nb-shell"></span>
      <span class="nb-screen"><span class="nb-face">
        <span class="nb-eye l"><i>${HEART}</i></span><span class="nb-eye r"><i>${HEART}</i></span>
        <span class="nb-blush l"></span><span class="nb-blush r"></span>
        <span class="nb-mouth"></span><span class="nb-dots"><b></b><b></b><b></b></span>
      </span></span>
      <span class="nb-gloss"></span>
    </span></span><span class="nb-base"></span></span>
    <span class="nb-zzz">z z</span><span class="nb-hearts"></span><span class="bdg"></span>`;

  let bot, say, panel, mood = "idle", base = "idle", result = null, loading = null, history = [], fixActs = new Map(), canFix = false;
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
    setTimeout(() => { feel("happy", 1800); pulse("hop", 600); speak(msg, 4500); }, 1500);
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
    let html = liveHtml() + `<div class="bp-score" style="--sc:${c}"><span class="n">${score}</span><span class="bar"><i style="width:0"></i></span><small>${area ? esc(AREA_LABEL[area]) : "كل الأرقام"}: ${g}</small></div>`;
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
    setMood(baseFromLive() || (mine.length ? (high ? "worried" : "curious") : "happy"));
    if (!mine.length) { feel("love", 1600); hearts(6); pulse("hop", 650); } else if (high) pulse("wiggle", 750);
    showBadge();
  }
  async function openPanel() {
    if (!panel) buildPanel();
    panel.hidden = false;
    placePanel();
    requestAnimationFrame(() => panel.classList.add("on"));
    if (say) say.classList.remove("on");
    bot.setAttribute("aria-expanded", "true");
    requestAnimationFrame(() => { const pr = panel.getBoundingClientRect(); lookAt(pr.left + pr.width / 2, pr.top + pr.height / 2); });
    panel.querySelector(".bp-h small").textContent = "عم أفحص " + pageName() + (area ? " (" + AREA_LABEL[area] + ")" : "") + " · آخر 30 يوم";
    if (result && Date.now() - result.at < 10 * 60e3) { render(); return; }
    busy("think");
    panel.querySelector(".bp-b").innerHTML = liveHtml() + `<div class="bp-wait">عم راجع كل أرقام آخر 30 يوم…<br><small>المبيعات، الدرج، الموردين، المصروفات والتكلفة</small></div>`;
    try {
      await check(false);
      if (panel.classList.contains("on")) render(); else { show(base); showBadge(); }
    } catch (err) {
      setMood("worried"); feel("sad", 1800);
      panel.querySelector(".bp-b").innerHTML = `<div class="bp-err">ما قدرت أفحص هلأ: ${esc((err && err.message) || err)}</div>`;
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
    if (!chat) { chat = document.createElement("div"); chat.className = "bp-chat"; panel.querySelector(".bp-b").appendChild(chat); }
    const el = document.createElement("div");
    el.className = "bp-msg " + kind;
    el.textContent = text;
    chat.appendChild(el);
    el.scrollIntoView({ block: "nearest", behavior: reduce ? "auto" : "smooth" });
    return el;
  }
  async function ask(q, opts = {}) {
    q = String(q || "").trim();
    if (!q) return;
    const input = panel.querySelector(".bp-ask input");
    input.value = "";
    if (await runCommand(q, opts)) return;
    if (!result) { try { await check(false); render(); } catch (e) { return; } }
    bubble("me", q);
    const wait = bubble("ai", "عم فكّر…");
    busy("think");
    try {
      await ensureAudit();
      const ctx = `(المالك فاتح صفحة «${pageName()}»${area ? "، قسم " + AREA_LABEL[area] : ""}، وبيسأل عنها) `;
      const r = await olvAuditCallAI(window.supabaseClient, { mode: "ask", facts: result.facts, question: (ctx + q).slice(0, 400), history: history.slice(-6) });
      wait.textContent = r.answer || "ما طلع جواب، جرّب صياغة ثانية.";
      if (opts.voice || prefs().voice === "always") speakAloud(r.answer || "");
      history.push({ role: "user", text: q }, { role: "assistant", text: r.answer || "" });
      show(base); feel("happy", 1400); pulse("nod", 700);
    } catch (err) {
      wait.classList.add("err");
      wait.textContent = (err && err.message) || String(err);
      show(base); feel("sad", 1600);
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
      <form class="bp-ask">${MIC_OK ? `<button type="button" class="bp-mic" aria-label="احكي بصوتك" title="احكي بصوتك">${MIC_SVG}</button>` : ""}<input type="text" placeholder="اسألني، أو قلّي «سجّل مصروف غاز 12»…" aria-label="سؤالك أو أمرك للمدقق" maxlength="300"><button class="btn gold" type="submit">اسأل</button></form>
      <div class="bp-foot"><a href="audit.html">${icon("sparkle")}<span>الفحص الكامل لكل البرنامج</span></a></div>`;
    document.body.appendChild(panel);
    panel.querySelector(".bp-x:not(.bp-gear)").addEventListener("click", closePanel);
    panel.querySelector(".bp-gear").addEventListener("click", toggleSettings);
    const mic = panel.querySelector(".bp-mic");
    if (mic) mic.addEventListener("click", () => listen(mic));
    applyPrefs();
    panel.querySelector(".bp-ask").addEventListener("submit", (e) => { e.preventDefault(); ask(panel.querySelector(".bp-ask input").value); });
    panel.addEventListener("click", (e) => {
      const s = e.target.closest(".bp-sugg button");
      if (s) { ask(s.textContent); return; }
      const dis = e.target.closest("[data-ldis]");
      if (dis) { dismissLive(dis.dataset.ldis); return; }
      const fb = e.target.closest("[data-bfix]");
      if (fb) {
        ensureAudit().then(() => olvAuditApplyFix(window.supabaseClient, fixActs.get(fb.dataset.bfix), fb, async () => {
          result = null; try { sessionStorage.removeItem(CACHE); } catch (_) { /* */ }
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
  function prefs() { return Object.assign({ debtLimit: 300, talk: "normal" }, readJ("olv_bot_prefs_v1", {})); }
  function quiet() { return prefs().talk === "quiet"; }
  function liveActive() {
    const dis = readJ(DIS_KEY, {});
    return liveAlerts.filter((a) => !dis[a.key]);
  }
  function baseFromLive() {
    if (liveActive().some((a) => a.sev === "high")) return "worried";
    if (dayMood && ["record", "great", "good"].includes(dayMood.state)) return "happy";
    return null;
  }
  function liveHtml() {
    let h = "";
    if (dayMood && dayMood.text) h += `<div class="bp-day">${icon("sparkle")}<span>${esc(dayMood.text)}</span></div>`;
    const act = liveActive();
    if (act.length) {
      h += `<div class="bp-live"><h4><i></i>تنبيهات هلأ <small style="color:var(--muted);font-weight:600">(${act.length})</small></h4>${act.slice(0, 5).map((a) =>
        rowHtml({ label: a.title + ": " + a.label, sub: a.sub, amount: a.amount, fix: a.fix }) + `<button type="button" class="bp-dis" data-ldis="${esc(a.key)}">تمام، شفته</button>`).join("")}</div>`;
    }
    return h;
  }
  function dismissLive(key) {
    const dis = readJ(DIS_KEY, {});
    const now = Date.now();
    Object.keys(dis).forEach((k) => { if (now - dis[k] > 7 * 864e5) delete dis[k]; });
    dis[key] = now;
    writeJ(DIS_KEY, dis);
    setMood(baseFromLive() || "idle");
    if (result && panel && panel.classList.contains("on")) render();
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
        liveAlerts = olvLiveAlerts({ ...d, now: Date.now(), debtLimit: prefs().debtLimit });
        let bl = null;
        try { bl = await olvLiveBaseline(db, d.today); } catch (_) { /* المزاج مش أساسي */ }
        const nowMin = Math.round((Date.now() - Date.parse(d.today + "T00:00:00Z")) / 60000);
        dayMood = bl ? olvLiveDayMood({ today: d.today, todaySales: d.todaySales, past: bl.past, nowMin }) : null;
        react(d, bl);
      } catch (e) { console.warn("[olv-bot] العين الحيّة:", e); }
    })();
    try { await watching; } finally { watching = null; }
  }
  // بيتصرّف حسب النتيجة: حكي واحد بالمرة، الأهم أول (تنبيه جديد > تذكير الدرج > ملخص الصبح > مزاج اليوم)
  function react(d, bl) {
    const active = liveActive();
    const { fresh, seen } = olvLiveFresh(active, readJ(SEEN_KEY, {}));
    fresh.forEach((a) => { seen[a.key] = Date.now(); });
    writeJ(SEEN_KEY, seen);
    const nb = baseFromLive();
    const badge = showBadge();
    if (!BUSY.includes(mood) && !transientT) setMood(nb || (badge ? "worried" : "idle")); else base = nb || base;
    const open = panel && panel.classList.contains("on");
    if (open) { if (result) render(); return; }
    if (fresh.length) {
      const top = fresh[0];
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
    if (dayMood && ["record", "great", "slow"].includes(dayMood.state)) {
      const mk = "olv_live_mood_" + d.today + "_" + dayMood.state;
      if (!localStorage.getItem(mk)) {
        localStorage.setItem(mk, "1");
        if (dayMood.state === "record") { feel("love", 2600); hearts(8); pulse("hop", 600); }
        else if (dayMood.state === "great") { feel("happy", 2000); pulse("hop", 600); }
        else feel("curious", 1600);
        speak(dayMood.text, 7000);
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
    const nav = olvParseNavCommand(q);
    if (nav) {
      bubble("me", q);
      const m = `تمام، عم وديك على ${nav.name}`;
      bubble("ai", m);
      if (opts.voice) speakAloud(m);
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
    if (opts.voice) speakAloud(m);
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
    const input = panel.querySelector(".bp-ask input");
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
  let warnedVoice = false;
  function speakAloud(text) {
    if (prefs().voice === "never" || !("speechSynthesis" in window)) return;
    const clean = String(text || "").replace(/^[-•]\s*/gm, "").replace(/[*_#«»]/g, "").slice(0, 600);
    if (!clean) return;
    const go = () => {
      const v = speechSynthesis.getVoices().find((x) => /^ar/i.test(x.lang));
      if (!v) { if (!warnedVoice && panel) { warnedVoice = true; bubble("ai", "(جهازك ما فيه صوت عربي، فبكتبلك الجواب بس. بتقدر تنزّل صوت عربي من إعدادات الجهاز ← اللغة والكلام)"); } return; }
      speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(clean);
      u.voice = v; u.lang = v.lang; u.rate = 1;
      u.onstart = () => bot && bot.classList.add("talking");
      u.onend = u.onerror = () => bot && bot.classList.remove("talking");
      speechSynthesis.speak(u);
    };
    if (speechSynthesis.getVoices().length) go(); else speechSynthesis.addEventListener("voiceschanged", go, { once: true });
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
  }
  function toggleSettings() {
    const set = panel.querySelector(".bp-set"), body = panel.querySelector(".bp-b");
    const opening = set.hidden;
    set.hidden = !opening; body.hidden = opening;
    if (!opening) return;
    const p = prefs();
    const seg = (key, opts) => `<div class="bp-seg" data-k="${key}">${opts.map(([v, l]) => `<button type="button" data-v="${v}" aria-pressed="${String(p[key] || opts[0][0]) === v}">${l}</button>`).join("")}</div>`;
    set.innerHTML = `
      <div><label class="l" for="bp-nm">اسمه</label><input type="text" id="bp-nm" maxlength="20" placeholder="المدقق الذكي" value="${esc(p.name || "")}"></div>
      <div><span class="l" style="display:block;font-weight:700;font-size:13.5px;margin-bottom:6px;">لونه</span><div class="bp-sw">${COLORS.map(([c, l]) => `<button type="button" style="--c:${c}" data-c="${c}" aria-label="${l}" title="${l}" aria-pressed="${(p.color || COLORS[0][0]) === c}"></button>`).join("")}</div></div>
      <div><span class="l" style="display:block;font-weight:700;font-size:13.5px;margin-bottom:6px;">كثرة الحكي</span>${seg("talk", [["normal", "عادي"], ["chatty", "حكواتي"], ["quiet", "قليل الحكي"]])}<small>«قليل الحكي» بيحكي التنبيهات المهمة والتذكيرات بس.</small></div>
      <div><span class="l" style="display:block;font-weight:700;font-size:13.5px;margin-bottom:6px;">يرد بصوت</span>${seg("voice", [["mic", "لما أحكي بالمايك"], ["always", "دايماً"], ["never", "أبداً"]])}</div>
      <div><label class="l" for="bp-debt">نبّهني إذا دين مورّد عدّى</label><input type="number" id="bp-debt" min="10" step="10" inputmode="numeric" value="${esc(p.debtLimit)}"><small>بالدينار. التنبيه بيرجع كل ما زاد الدين 100 كمان.</small></div>
      <button type="button" class="btn gold" data-done>خلص</button>`;
    set.querySelector("#bp-nm").addEventListener("input", (e) => savePrefs({ name: e.target.value.slice(0, 20) }));
    set.querySelector("#bp-debt").addEventListener("change", (e) => { const v = Number(e.target.value); if (v >= 10) savePrefs({ debtLimit: v }); });
    set.onclick = (e) => {
      const sw = e.target.closest("[data-c]");
      if (sw) { savePrefs({ color: sw.dataset.c }); set.querySelectorAll("[data-c]").forEach((b) => b.setAttribute("aria-pressed", String(b === sw))); feel("love", 1200); hearts(3); return; }
      const sb = e.target.closest(".bp-seg button");
      if (sb) { const k = sb.parentElement.dataset.k; savePrefs({ [k]: sb.dataset.v }); sb.parentElement.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(b === sb))); feel("happy", 900); return; }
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
    let start = null, moved = false, justDragged = false, turns = [], lastDx = 0, lastX = 0;
    bot.addEventListener("pointerdown", (e) => {
      if (e.button !== 0) return;
      const r = bot.getBoundingClientRect();
      start = { x: e.clientX, y: e.clientY, ox: e.clientX - r.left, oy: e.clientY - r.top };
      moved = false; turns = []; lastX = e.clientX; lastDx = 0;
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
        if (mood === "dizzy") { feel("dizzy", 1600); setTimeout(() => speak("دوّختني!", 2200), 200); }
        else { feel("happy", 1100); pulse("hop", 600); }
        const r = bot.getBoundingClientRect();
        const side = r.left + r.width / 2 < innerWidth / 2 ? "left" : "right";
        bot.style.transition = reduce ? "" : "left .35s cubic-bezier(.34,1.56,.64,1)";
        bot.style.left = side === "left" ? "14px" : (innerWidth - 14 - r.width) + "px";
        setTimeout(() => { bot.style.transition = ""; if (side === "right") { bot.style.right = "14px"; bot.style.left = "auto"; } if (panel && panel.classList.contains("on")) placePanel(); }, 380);
        try { localStorage.setItem(POS_KEY, JSON.stringify({ side, y: r.top / innerHeight })); } catch (_) { /* */ }
        e.preventDefault();
      }
    };
    bot.addEventListener("pointerup", end);
    bot.addEventListener("pointercancel", end);
    bot.addEventListener("click", () => {
      if (justDragged) return;
      activity();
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
      if (!greeted && !sessionStorage.getItem(k) && !sessionStorage.getItem("olv_bot_cmd")) { sessionStorage.setItem(k, "1"); setTimeout(() => { pulse("wiggle", 700); speak(`لقيت ${n} ${n === 1 ? "ملاحظة" : "ملاحظات"} ${area ? "بـ" + AREA_LABEL[area] : ""}. اكبس عليّ`); }, 1600); }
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
