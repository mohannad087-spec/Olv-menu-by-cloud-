// سكرين سيفر غرفة المراقبة: بعد دقيقتين خمول داخل التطبيق بيطلع شبكة التايلات الحيّة،
// ولو تايل انعطل بيطلع كبير فوق الكل مع تنبيه أحمر. أي حركة بترجّعك للصفحة.
// اختصار التشغيل الفوري: Ctrl+Alt+M أو زر «تشغيل السكرين سيفر» بقائمة الحساب. للمالك والمدير بس، وما بيشتغل بصفحات البيع السريع والمطبخ والطلبات الواردة وطلبات الوايتر.
(function () {
  if (window.OlvSaver) return;
  // وضع مستقل (saver.html): بيشغّله سكرين سيفر ويندوز (ملف .scr)، وويندوز هو اللي بيقفله، فما في خمول ولا استيقاظ هون
  const STANDALONE = !!window.OLV_SAVER_STANDALONE;
  const IDLE_MS = 2 * 60 * 1000;
  const SKIP = ["pos.html", "kitchen.html", "incoming-orders.html", "waiter-orders.html", "login.html", "monitor.html", "printer-check.html"];
  const page = (location.pathname.split("/").pop() || "index.html");
  if (!STANDALONE && SKIP.includes(page)) return;
  // جهاز المحل بيفتح التطبيق من سيرفر المحل (127.0.0.1 أو عنوان الشبكة الداخلية): ما بدنا سكرين سيفر عليه حتى لو دخل مدير
  if (!STANDALONE && /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(location.hostname)) return;

  const CSS = `
  .svr{position:fixed; inset:0; z-index:2147483000; background:#0d0b26; overflow:hidden; direction:rtl; color:#fff; font-family:'Tajawal',sans-serif; opacity:0; transition:opacity .35s ease-out; cursor:none;}
  .svr.on{opacity:1;}
  .svr *{box-sizing:border-box;}
  .svr-bg{position:absolute; inset:0; overflow:hidden; background:radial-gradient(120% 90% at 50% 0%,#1b1760 0%,#0d0b26 60%,#08071a 100%);}
  .svr-orb{position:absolute; width:60vw; height:60vw; border-radius:50%; opacity:.5;}
  .svr-orb.a{background:radial-gradient(circle,rgba(66,84,232,.75),transparent 68%); left:-14vw; top:-18vw;} .svr-orb.b{background:radial-gradient(circle,rgba(224,54,122,.6),transparent 68%); right:-16vw; bottom:-26vw;} .svr-orb.c{background:radial-gradient(circle,rgba(15,157,131,.5),transparent 68%); left:30vw; top:20vh; width:40vw; height:40vw;}
  .svr-cv{position:absolute; left:50%; top:50%; width:1600px; height:900px; transform-origin:0 0; direction:rtl;}
  .svr-hd{position:absolute; inset:0 0 auto 0; height:96px; display:flex; align-items:center; justify-content:space-between; padding:0 56px;}
  .svr-brand{display:flex; align-items:center; gap:16px;}
  .svr-mark{width:54px; height:54px; border-radius:16px; background:#0b0a08; display:grid; place-items:center; border:1px solid rgba(217,180,90,.4); overflow:hidden;} .svr-mark img{width:42px; height:42px; object-fit:contain; display:block;}
  .svr-brand b{font-size:26px; font-weight:800;} .svr-brand small{display:block; opacity:.65; font-size:15px; font-weight:700;}
  .svr-clock{text-align:end;} .svr-clock b{display:block; font-size:46px; font-weight:800; font-variant-numeric:tabular-nums; line-height:1;} .svr-clock small{opacity:.65; font-size:16px; font-weight:700;}
  .svr-body{position:absolute; inset:96px 0 70px 0;}
  .svr-gw{position:absolute; inset:0; transition:transform 9s ease-in-out;}
  .svr-tw{position:absolute;}
  .svr .mt{width:380px; height:400px; cursor:default; transform:scale(.84); transform-origin:0 0; pointer-events:none;}
  .svr-tw.alert .mt{box-shadow:0 0 0 4px #ff5a64; border-radius:26px;}
  .svr .mt-f::before{display:none;} .svr .mt-led::before{animation:none;} .svr .m-glow{filter:none;} .svr .mt-f,.svr .mt-b{box-shadow:none;}
  .svr-ft{position:absolute; inset:auto 0 0 0; height:70px; display:flex; align-items:center; justify-content:center; gap:12px; padding:0 56px;}
  .svr-pill{display:flex; align-items:center; gap:8px; padding:6px 14px; border-radius:999px; background:rgba(255,255,255,.08); font-weight:700; font-size:15px; border:1px solid rgba(255,255,255,.12);}
  .svr-pill i{width:10px; height:10px; border-radius:50%; background:#b2abd0;} .svr-pill[data-s="ok"] i{background:#2be0b4; box-shadow:0 0 10px #2be0b4;} .svr-pill[data-s="warn"] i{background:#ffb340; box-shadow:0 0 10px #ffb340;} .svr-pill[data-s="off"] i{background:#ff5a64; box-shadow:0 0 10px #ff5a64;}
  .svr-pill[data-s="off"]{border-color:rgba(255,90,100,.6); background:rgba(255,90,100,.14);}
  .svr-stage{position:absolute; inset:0; z-index:2; pointer-events:none;}
  .svr-shade{position:absolute; inset:0; background:rgba(6,5,22,.74);}
  .svr-big{position:absolute; left:50%; top:50%; width:380px; height:400px; margin:-200px 0 0 -190px; transform:scale(1.6);}
  .svr-big .mt{transform:none; width:380px; height:400px;}
  .svr-big.in{animation:svr-bin .45s cubic-bezier(.23,1,.32,1);}
  @keyframes svr-bin{from{opacity:0;transform:scale(1.5)}to{opacity:1;transform:scale(1.6)}}
  .svr-banner{position:absolute; left:50%; top:104px; transform:translate(-50%,-30px); opacity:0; background:#ff3d4a; color:#fff; font-weight:800; font-size:26px; padding:12px 30px; border-radius:999px; box-shadow:0 12px 40px -8px rgba(255,61,74,.7); z-index:5; white-space:nowrap;}
  .svr-banner.on{opacity:1; transform:translate(-50%,0); transition:transform .22s cubic-bezier(.23,1,.32,1),opacity .15s;}
  .svr-flash{position:absolute; inset:0; pointer-events:none; z-index:4; opacity:0; background:radial-gradient(ellipse at center,transparent 45%,rgba(255,61,74,.85) 100%);}
  .svr-flash.on{animation:svr-fl 1.2s ease-out;}
  @keyframes svr-fl{0%{opacity:1}100%{opacity:0}}
  .svr-vig{position:absolute; inset:0; pointer-events:none; z-index:3; opacity:0; background:radial-gradient(ellipse at center,transparent 55%,rgba(255,61,74,.4) 100%);} .svr-vig.on{opacity:1;}
  .svr-hint[hidden]{display:none;}
  .svr-hint{position:absolute; inset:auto 0 76px 0; text-align:center; font-weight:700; font-size:17px; opacity:.6; transition:opacity 1s; z-index:1;}
  /* وقت السكرين سيفر: الصفحة اللي تحته بتنخفي وكل حركاتها بتوقف (عشان المتصفح يشتغل على السكرين سيفر بس) */
  html.olv-saver-on body > :not(.svr){visibility:hidden!important;}
  html.olv-saver-on body > :not(.svr), html.olv-saver-on body > :not(.svr) *{animation-play-state:paused!important; transition:none!important;}
  @media (prefers-reduced-motion:reduce){.svr,.svr-gw{transition:none} .svr-big.in,.svr-flash.on{animation:none!important}}
  `;

  let pausedSvgs = [], overlay = null, mon = null, obs = null, timers = [], last = Date.now(), active = false, grace = 0, lastXY = null;
  const $ = (s, r) => (r || overlay).querySelector(s);
  const eligible = () => window.olvRole === "owner" || window.olvRole === "manager";
  const reduce = window.matchMedia && matchMedia("(prefers-reduced-motion:reduce)").matches;

  function loadMonitor() {
    if (typeof OlvMonitor !== "undefined") return Promise.resolve(); // const مش خاصية على window، فنفحصه بـtypeof
    return new Promise((res, rej) => {
      const s = document.createElement("script");
      s.src = "assets/monitor-tiles.js"; s.onload = res; s.onerror = rej;
      document.head.appendChild(s);
    });
  }

  async function show() {
    if (active || !eligible() || (document.hidden && !STANDALONE) || !window.supabaseClient) return;
    active = true;
    try { await loadMonitor(); } catch (e) { active = false; last = Date.now(); return; }
    if (!document.getElementById("svr-css")) { const st = document.createElement("style"); st.id = "svr-css"; st.textContent = CSS; document.head.appendChild(st); }
    overlay = document.createElement("div");
    overlay.className = "svr"; overlay.setAttribute("role", "presentation");
    overlay.innerHTML = '<div class="svr-bg"><div class="svr-orb a"></div><div class="svr-orb b"></div><div class="svr-orb c"></div></div>' +
      '<div class="svr-cv"><div class="svr-hd"><div class="svr-brand"><div class="svr-mark"><img src="assets/brand/olv-mark.png" alt=""></div><div><b>غرفة المراقبة</b><small>كل أنظمة المحل بنظرة</small></div></div><div class="svr-clock"><b class="svr-clk"></b><small class="svr-dt"></small></div></div>' +
      '<div class="svr-body"><div class="svr-gw"></div><div class="svr-stage"></div></div><div class="svr-hint"' + (STANDALONE ? ' hidden' : '') + '>حرّك الماوس أو المس الشاشة للرجوع</div><div class="svr-ft"></div><div class="svr-flash"></div><div class="svr-vig"></div><div class="svr-banner"></div></div>';
    document.body.appendChild(overlay);
    document.documentElement.style.overflow = "hidden";
    document.documentElement.classList.add("olv-saver-on");
    pausedSvgs = [...document.querySelectorAll("svg")].filter((v) => !overlay.contains(v) && v.pauseAnimations);
    pausedSvgs.forEach((v) => { try { v.pauseAnimations(); } catch (e) {} });
    fit(); window.addEventListener("resize", fit);

    // التايلات الحقيقية: نفس رسومات صفحة المراقبة وبياناتها، بمعرّفات sv- حتى ما تتعارض مع الرئيسية
    const tmp = document.createElement("div"); tmp.style.display = "none"; overlay.appendChild(tmp);
    mon = OlvMonitor.mount(tmp, window.supabaseClient, { prefix: "sv-", canFlip: () => false });
    const ids = OlvMonitor.titles.map((x) => x[0]);
    const K = 0.84, W = 380 * K, Hh = 400 * K, gap = 26, gw = $(".svr-gw");
    [ids.slice(0, 4), ids.slice(4)].forEach((row, ri) => {
      const x0 = (1600 - (row.length * W + (row.length - 1) * gap)) / 2, y0 = ri * (Hh + gap) + (740 - (2 * Hh + gap)) / 2;
      row.forEach((id, i) => {
        const el = document.getElementById("sv-" + id); if (!el) return;
        const tw = document.createElement("div"); tw.className = "svr-tw"; tw.dataset.id = id;
        tw.style.cssText = "left:" + (x0 + i * (W + gap)) + "px;top:" + y0 + "px;width:" + W + "px;height:" + Hh + "px";
        tw.appendChild(el); gw.appendChild(tw);
      });
    });
    tmp.remove();
    tickClock(); timers.push(setInterval(tickClock, 5000));
    timers.push(setInterval(() => { const g = $(".svr-gw"); if (g) g.style.transform = "translate(" + Math.round(Math.random() * 28 - 14) + "px," + Math.round(Math.random() * 16 - 8) + "px)"; }, 45000));
    seen = new Set(); curId = null;
    // نراقب تغيّر حالة أي تايل (data-s) ومحتواه
    obs = new MutationObserver(onChange);
    obs.observe(gw, { attributes: true, attributeFilter: ["data-s"], subtree: true, childList: true, characterData: true });
    onChange();
    grace = Date.now() + 600; lastXY = null;
    requestAnimationFrame(() => overlay && overlay.classList.add("on"));
    timers.push(setTimeout(() => { const h = $(".svr-hint"); if (h) h.style.opacity = 0; }, 8000));
  }

  function fit() {
    if (!overlay) return;
    const k = Math.min(innerWidth / 1600, innerHeight / 900), cv = $(".svr-cv");
    cv.style.transform = "translate(" + (-800 * k) + "px," + (-450 * k) + "px) scale(" + k + ")";
  }
  function tickClock() {
    if (!overlay) return; const d = new Date();
    $(".svr-clk").textContent = d.toLocaleTimeString("ar-JO", { hour: "2-digit", minute: "2-digit" });
    $(".svr-dt").textContent = d.toLocaleDateString("ar-JO", { weekday: "long", day: "numeric", month: "long" });
  }

  // ───── التقاط الأعطال ─────
  let seen = new Set(), curId = null, rot = null, ptimer = null;
  const tileEl = (id) => document.getElementById("sv-" + id);
  const stateOf = (id) => { const e = tileEl(id); return e ? e.dataset.s : "na"; };
  function offIds() { return OlvMonitor.titles.map((x) => x[0]).filter((id) => stateOf(id) === "off"); }
  function onChange() {
    if (!overlay) return;
    cancelAnimationFrame(ptimer); ptimer = requestAnimationFrame(sync);
  }
  function sync() {
    if (!overlay) return;
    const offs = offIds(), titles = Object.fromEntries(OlvMonitor.titles);
    overlay.querySelectorAll(".svr-tw").forEach((tw) => tw.classList.toggle("alert", stateOf(tw.dataset.id) === "off"));
    $(".svr-ft").innerHTML = OlvMonitor.titles.map((x) => '<div class="svr-pill" data-s="' + stateOf(x[0]) + '"><i></i>' + x[1] + "</div>").join("");
    $(".svr-vig").classList.toggle("on", offs.length > 0);
    const fresh = offs.filter((id) => !seen.has(id));
    seen = new Set(offs);
    if (!offs.length) { clearStage(); return; }
    if (fresh.length) { takeover(fresh[0], true); banner(titles[fresh[0]]); }
    else if (!curId || !offs.includes(curId)) takeover(offs[0], false);
    else syncClone();
    // لو أكتر من عطل: ندوّر بينهم كل ١٠ ثواني
    clearInterval(rot); rot = null;
    if (offs.length > 1) rot = setInterval(() => { const o = offIds(); if (!o.length) return; takeover(o[(o.indexOf(curId) + 1) % o.length], false); }, 10000);
  }
  function stageEl() { return $(".svr-stage"); }
  function clearStage() { clearInterval(rot); rot = null; curId = null; if (overlay) { stageEl().innerHTML = ""; $(".svr-gw").style.display = ""; } }
  function takeover(id, instant) {
    const src = tileEl(id); if (!src) return;
    curId = id;
    $(".svr-gw").style.display = "none"; // الشبكة مخفية: تايل واحد بس بيتحرك (أخف على جهاز المحل)
    const st = stageEl(); st.innerHTML = '';
    const big = document.createElement("div"); big.className = "svr-big" + (reduce ? "" : " in");
    const c = src.cloneNode(true); c.removeAttribute("id"); c.classList.remove("flip");
    big.appendChild(c); st.appendChild(big);
  }
  function syncClone() {
    const src = tileEl(curId), c = $(".svr-big .mt"); if (!src || !c) return;
    c.dataset.s = src.dataset.s;
    [".mt-kpis", ".mt-badge", ".mt-art"].forEach((s) => { const a = src.querySelector(s), b = c.querySelector(s); if (a && b && a.innerHTML !== b.innerHTML) b.innerHTML = a.innerHTML; });
  }
  function banner(name) {
    const b = $(".svr-banner"), f = $(".svr-flash");
    b.textContent = "تنبيه: " + name + " معطّل"; b.classList.add("on");
    f.classList.remove("on"); void f.offsetWidth; f.classList.add("on");
    timers.push(setTimeout(() => b && b.classList.remove("on"), 7000));
  }

  function hide() {
    if (!active) return;
    active = false;
    // أول شي: نشيل الشاشة ونرجّع الصفحة، وبعدين ننضّف (كل خطوة بـtry عشان خطأ بوحدة ما يبقّي السكرين سيفر ظاهر)
    const o = overlay; overlay = null;
    try { if (o) o.remove(); } catch (e) {}
    document.documentElement.style.overflow = "";
    document.documentElement.classList.remove("olv-saver-on");
    last = Date.now();
    const safe = (f) => { try { f(); } catch (e) {} };
    safe(() => cancelAnimationFrame(ptimer));
    safe(() => { clearInterval(rot); rot = null; });
    safe(() => { timers.forEach((t) => { clearTimeout(t); clearInterval(t); }); timers = []; });
    safe(() => { if (obs) { obs.disconnect(); obs = null; } });
    safe(() => { if (mon && mon.stop) mon.stop(); mon = null; });
    safe(() => window.removeEventListener("resize", fit));
    safe(() => { pausedSvgs.forEach((v) => { try { v.unpauseAnimations(); } catch (e) {} }); pausedSvgs = []; });
  }

  // ───── الخمول والاستيقاظ ─────
  function activity(e) {
    if (STANDALONE) { if (e.type === "keydown" && e.key === "Escape") window.close(); return; }
    if (!active) { last = Date.now(); return; }
    if (Date.now() < grace) return;
    if (e.type === "pointermove" || e.type === "mousemove") {
      if (!lastXY) { lastXY = [e.clientX, e.clientY]; return; }
      if (Math.hypot(e.clientX - lastXY[0], e.clientY - lastXY[1]) < 3) return;
    }
    hide();
  }
  // اختصار: Ctrl+Alt+M بيشغّل السكرين سيفر فورًا (بدون ما تنتظر دقيقتين)
  document.addEventListener("keydown", (e) => { if (e.ctrlKey && e.altKey && (e.code === "KeyM")) { e.preventDefault(); if (!active) show(); } }, true);
  ["pointermove", "mousemove", "pointerdown", "mousedown", "keydown", "wheel", "touchstart", "scroll"].forEach((ev) => document.addEventListener(ev, activity, { passive: true, capture: true }));
  // خيار التعطيل (لكل جهاز): لو مطفي بيبطل يطلع لحاله بعد الخمول، وبتظل تشغّله يدوي بالاختصار أو بالزر
  const autoOff = () => { try { return localStorage.getItem("olv-saver-off") === "1"; } catch (e) { return false; } };
  if (!STANDALONE) setInterval(() => { if (!active && !autoOff() && Date.now() - last >= IDLE_MS) show(); }, 1000);

  window.OlvSaver = { show, hide, isActive: () => active, setLast: (t) => { last = t; } };
})();
