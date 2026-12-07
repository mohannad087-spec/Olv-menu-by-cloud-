// «الرفيق عايش»: حركات ومشاعر وشخصية للرفيق (audit-bot.js بيحمّله بعد ما يركّب). ما بيقرا ولا بيكتب بالقاعدة.
// الماوس: بيميل بجسمه كله لعند الماوس، إذا قرّبت كتير بيعمل حاله رح يعضّه أو بيتخبّى، بينرمى وبيرتطم بالأطراف،
//   دغدغة (لفّ الماوس حواليه) بتضحّكه، وبيراقب أزرار الحفظ والحذف (الحذف بيوتّره).
// المشاعر: حسب أرقام اليوم (رقص وقصاصات ملوّنة، أو زعل ودمعة)، مصروف كبير بيصدمه، ملل وغيرة إذا ما حدا حاكاه،
//   حواجب ودموع وعرق، احتفال لما يتقفّل الدرج مزبوط أو نوصل الهدف، خوف لما ينقطع النت، ومزاج حسب ساعة اليوم.
// الشخصية: بيتذكّرك بالاسم وبيشتاقلك، لعبة غميضة، أصوات صغيرة (بتنطفي من الإعدادات)، وإكسسوارات.
// كل الحركة بتوقف مع prefers-reduced-motion (الأصوات والتعابير الثابتة بتضل).

// ---------- دوال نقية (مختبرة بـ tests/bot-alive.test.mjs) ----------
// فترة اليوم حسب ساعة عمّان: early قبل 8، peak 8-13 (أزحم وقت بالمحل)، day لـ 18، calm لـ 23، night بعدها
function olvAliveTod(h) {
  if (h >= 23 || h < 5) return "night";
  if (h < 8) return "early";
  if (h < 13) return "peak";
  if (h < 18) return "day";
  return "calm";
}
// الدغدغة: مجموع حركة الماوس حوالين الرفيق (بأي اتجاه، لأنه عادةً لازق بطرف الشاشة وما بتقدر تلف لفّة كاملة).
// زاوية 3π (لفّة ونص) خلال ثانيتين = دغدغة. فوقه مباشرة (أقل من 26px) هاي «مداعبة» مش دغدغة.
function olvAliveSpin(state, pt, center, now) {
  const s = state || { last: null, sum: 0, at: now };
  const dx = pt.x - center.x, dy = pt.y - center.y;
  const dist = Math.hypot(dx, dy);
  if (dist > 130 || dist < 26) return { last: null, sum: 0, at: now, tickled: false };
  const a = Math.atan2(dy, dx);
  let sum = now - s.at > 2000 ? 0 : s.sum;
  const at = now - s.at > 2000 ? now : s.at;
  if (s.last != null) {
    let d = a - s.last;
    if (d > Math.PI) d -= 2 * Math.PI;
    if (d < -Math.PI) d += 2 * Math.PI;
    sum += Math.abs(d);
  }
  const tickled = sum >= 3 * Math.PI;
  return { last: a, sum: tickled ? 0 : sum, at: tickled ? now : at, tickled };
}
// الرمي: خطوة فيزياء وحدة (احتكاك + ارتداد عن الأطراف). بترجع المكان والسرعة الجديدة وإذا ارتطم
function olvAliveFlingStep(p, box, dt) {
  const f = Math.pow(0.9975, dt); // احتكاك لكل ملّي ثانية
  let { x, y, vx, vy } = p;
  x += vx * dt; y += vy * dt;
  let hit = false;
  if (x < box.minX) { x = box.minX; vx = Math.abs(vx) * 0.55; hit = true; }
  if (x > box.maxX) { x = box.maxX; vx = -Math.abs(vx) * 0.55; hit = true; }
  if (y < box.minY) { y = box.minY; vy = Math.abs(vy) * 0.55; hit = true; }
  if (y > box.maxY) { y = box.maxY; vy = -Math.abs(vy) * 0.55; hit = true; }
  vx *= f; vy *= f;
  return { x, y, vx, vy, hit, done: Math.hypot(vx, vy) < 0.05 };
}
// ترحيب حسب آخر زيارة: بالاسم، وإذا غبت يومين أو أكتر بيشتاقلك
function olvAliveWelcome({ name, lastSeen, today, hour }) {
  const nm = (name || "").trim().split(/\s+/)[0] || "";
  const gap = lastSeen ? Math.round((Date.parse(today + "T12:00:00Z") - Date.parse(lastSeen + "T12:00:00Z")) / 864e5) : null;
  const hi = hour < 5 ? "سهرانين" : hour < 12 ? "صباح الخير" : hour < 18 ? "أهلين" : "مسا الخير";
  if (gap != null && gap >= 2) return { miss: true, text: `${nm ? nm + "! " : ""}اشتقتلك! صرلك ${gap === 2 ? "يومين" : gap <= 10 ? gap + " أيام" : gap + " يوم"} ما شفتك` };
  return { miss: false, text: `${hi}${nm ? " يا " + nm : ""}! اكبس عليّ وبفحصلك أي صفحة` };
}

(function () {
  if (typeof window === "undefined" || typeof document === "undefined") return;
  const B = window.__olvBot;
  if (!B || !B.el || window.__olvBotAlive) return;
  const bot = B.el;
  const reduce = B.reduce;
  const page = (location.pathname.split("/").pop() || "index.html").toLowerCase();
  const open = () => B.isOpen();
  const free = () => !open() && !B.busyNow() && !game && !flying;
  let lastTouch = Date.now(); // آخر مرة حدا لمس الرفيق نفسه
  let flying = false, game = null;

  // ---------- الشكل الإضافي: حواجب، دمعة، عرق، طابة، قصاصات ----------
  const CSS = `
  #olv-bot .nb-stage{transform:translateX(var(--shift,0px)) rotate(var(--lean,0deg)) scale(var(--sx,1),var(--sy,1));transform-origin:50% 90%;transition:transform .35s cubic-bezier(.22,1.2,.36,1);}
  #olv-bot.flying .nb-stage{transition:none;}
  #olv-bot .nb-brow{position:absolute;top:3px;width:12px;height:3px;border-radius:2px;background:var(--eye);box-shadow:0 0 5px var(--glow);opacity:0;transition:all .28s cubic-bezier(.34,1.4,.64,1);}
  #olv-bot .nb-brow.l{left:12px;} #olv-bot .nb-brow.r{right:12px;}
  #olv-bot .nb-tear{position:absolute;left:14px;top:27px;width:5px;height:7px;border-radius:50% 50% 50% 50%/60% 60% 40% 40%;background:#7dd3fc;opacity:0;}
  #olv-bot .nb-sweat{position:absolute;right:2px;top:8px;width:7px;height:10px;border-radius:50% 50% 50% 50%/60% 60% 40% 40%;background:linear-gradient(#e0f2fe,#7dd3fc);box-shadow:0 0 0 1px rgba(255,255,255,.7);opacity:0;z-index:2;}
  #olv-bot.sweat .nb-sweat{opacity:1;animation:naSweat 1.4s ease-in infinite;}
  #olv-bot.tear .nb-tear{opacity:1;animation:naTear 1.6s ease-in infinite;}
  #olv-bot .na-ball{position:absolute;left:-14px;bottom:8px;width:12px;height:12px;border-radius:50%;background:radial-gradient(circle at 35% 30%,#fff,#f472b6 45%,#be185d);pointer-events:none;animation:naBall .7s cubic-bezier(.3,0,.7,1) infinite alternate;}
  .na-bits{position:fixed;pointer-events:none;z-index:48;}
  .na-bits i{position:absolute;left:0;top:0;width:7px;height:10px;border-radius:2px;opacity:0;animation:naBit 1.3s cubic-bezier(.2,.7,.4,1) forwards;}
  .na-bits b{position:absolute;left:0;top:0;font:800 16px/1 Tajawal,sans-serif;color:var(--gold);opacity:0;animation:naBit 1s ease-out forwards;}
  #olv-bot[data-tod="peak"] .nb-bob{animation-duration:2.3s;}
  #olv-bot[data-tod="calm"] .nb-bob{animation-duration:4.6s;}
  #olv-bot[data-tod="night"] .nb-bob{animation-duration:5.4s;}
  #olv-bot[data-tod="night"] .nb-eye{opacity:.8;}
  #olv-bot[data-tod="early"][data-mood="idle"] .nb-eye{height:14px;top:12px;}

  /* حواجب حسب المزاج */
  #olv-bot[data-mood="worried"] .nb-brow,#olv-bot[data-mood="sad"] .nb-brow,#olv-bot[data-mood="surprised"] .nb-brow,#olv-bot[data-mood="curious"] .nb-brow.r,
  #olv-bot[data-mood="pout"] .nb-brow,#olv-bot[data-mood="nervous"] .nb-brow,#olv-bot[data-mood="shock"] .nb-brow,#olv-bot[data-mood="scared"] .nb-brow,#olv-bot[data-mood="chomp"] .nb-brow{opacity:1;}
  #olv-bot[data-mood="worried"] .nb-brow.l,#olv-bot[data-mood="sad"] .nb-brow.l,#olv-bot[data-mood="nervous"] .nb-brow.l,#olv-bot[data-mood="scared"] .nb-brow.l{transform:rotate(-18deg);top:5px;}
  #olv-bot[data-mood="worried"] .nb-brow.r,#olv-bot[data-mood="sad"] .nb-brow.r,#olv-bot[data-mood="nervous"] .nb-brow.r,#olv-bot[data-mood="scared"] .nb-brow.r{transform:rotate(18deg);top:5px;}
  #olv-bot[data-mood="surprised"] .nb-brow,#olv-bot[data-mood="shock"] .nb-brow{top:0;}
  #olv-bot[data-mood="curious"] .nb-brow.r{top:1px;transform:rotate(-10deg);}
  #olv-bot[data-mood="pout"] .nb-brow.l,#olv-bot[data-mood="chomp"] .nb-brow.l{transform:rotate(16deg);top:7px;}
  #olv-bot[data-mood="pout"] .nb-brow.r,#olv-bot[data-mood="chomp"] .nb-brow.r{transform:rotate(-16deg);top:7px;}
  #olv-bot[data-mood="sad"] .nb-tear{opacity:1;animation:naTear 1.6s ease-in infinite;}

  /* مشاعر جديدة */
  #olv-bot[data-mood="laugh"] .nb-eye{height:8px;top:13px;background:transparent;border:3.5px solid var(--eye);border-bottom:0;border-radius:12px 12px 0 0;box-shadow:0 -2px 8px var(--glow);}
  #olv-bot[data-mood="laugh"] .nb-mouth{opacity:1;width:14px;height:8px;margin-left:-7px;border-radius:0 0 10px 10px;border:2px solid var(--eye);background:color-mix(in srgb,var(--eye) 35%,transparent);}
  #olv-bot[data-mood="laugh"] .nb-blush{opacity:.9;}
  #olv-bot[data-mood="laugh"]{--ring:#ff6fa8;}
  #olv-bot[data-mood="laugh"] .nb-head{animation:naShake .16s linear infinite;}
  #olv-bot[data-mood="pout"] .nb-eye{height:8px;top:15px;border-radius:2px 2px 7px 7px;}
  #olv-bot[data-mood="pout"] .nb-mouth{opacity:1;width:6px;margin-left:-3px;height:0;border-radius:2px;border-width:2px 0 0;border-top:2px solid var(--eye);bottom:7px;}
  #olv-bot[data-mood="pout"]{--rz:8deg;}
  #olv-bot[data-mood="nervous"] .nb-eye{width:9px;height:12px;top:12px;}
  #olv-bot[data-mood="nervous"] .nb-mouth{opacity:1;width:14px;height:4px;margin-left:-7px;border:0;border-radius:0;background:repeating-linear-gradient(90deg,var(--eye) 0 3px,transparent 3px 5px);bottom:6px;}
  #olv-bot[data-mood="shock"] .nb-eye{width:15px;height:15px;top:8px;border-radius:50%;background:transparent;border:3px solid var(--eye);}
  #olv-bot[data-mood="shock"] .nb-eye.l{left:9px;} #olv-bot[data-mood="shock"] .nb-eye.r{right:9px;}
  #olv-bot[data-mood="shock"] .nb-mouth{opacity:1;width:9px;height:9px;margin-left:-4.5px;border:2px solid var(--eye);border-radius:50%;}
  #olv-bot[data-mood="shock"],#olv-bot[data-mood="scared"]{--ring:var(--danger);}
  #olv-bot[data-mood="scared"] .nb-eye{width:8px;height:10px;top:12px;border-radius:50%;}
  #olv-bot[data-mood="scared"] .nb-head{animation:naShake .09s linear infinite;}
  #olv-bot[data-mood="chomp"] .nb-eye{height:9px;top:12px;border-radius:2px 2px 8px 8px;}
  #olv-bot[data-mood="chomp"] .nb-mouth{opacity:1;width:16px;height:9px;margin-left:-8px;border:2px solid var(--eye);border-radius:3px 3px 9px 9px;background:repeating-linear-gradient(90deg,var(--eye) 0 2px,transparent 2px 4px) top/100% 3px no-repeat;animation:naChomp .22s ease-in-out 3 alternate;}
  #olv-bot[data-mood="hide"] .nb-eye{height:6px;width:9px;top:24px;border-radius:5px 5px 2px 2px;}
  #olv-bot[data-mood="hide"] .nb-blush{opacity:.9;}
  #olv-bot[data-mood="hide"]{--rx:24deg;--ry:0deg;}
  #olv-bot[data-mood="hide"] .nb-stage{--sy:.88;}
  #olv-bot[data-mood="yawn"] .nb-eye{height:3px;top:16px;border-radius:2px;}
  #olv-bot[data-mood="yawn"] .nb-mouth{opacity:1;width:10px;height:12px;margin-left:-5px;border:2px solid var(--eye);border-radius:50%;bottom:2px;animation:naYawn 1.6s ease-in-out;}
  #olv-bot[data-mood="yawn"]{--rx:-12deg;}
  #olv-bot[data-mood="peek"] .nb-eye{width:9px;height:9px;top:14px;border-radius:50%;}
  #olv-bot[data-mood="peek"] .nb-face{transform:translate(var(--px,0px),0);}
  #olv-bot.dance .nb-bob{animation:naDance .5s ease-in-out infinite alternate;}
  #olv-bot.bump .nb-stage{animation:naBump .3s cubic-bezier(.3,1.6,.5,1);}
  #olv-bot.hiding{transition:left .55s cubic-bezier(.34,1.3,.64,1),top .55s cubic-bezier(.34,1.3,.64,1);}
  @keyframes naSweat{0%{transform:translateY(0);opacity:0}25%{opacity:1}100%{transform:translateY(16px);opacity:0}}
  @keyframes naTear{0%{transform:translateY(0);opacity:0}20%{opacity:1}100%{transform:translateY(12px);opacity:0}}
  @keyframes naShake{0%,100%{transform:rotateX(var(--rx)) rotateY(var(--ry)) translateX(0)}50%{transform:rotateX(var(--rx)) rotateY(var(--ry)) translateX(1.6px) rotateZ(2deg)}}
  @keyframes naChomp{from{transform:scaleY(1)}to{transform:scaleY(.25)}}
  @keyframes naYawn{0%{transform:scale(.3)}40%,70%{transform:scale(1.15)}100%{transform:scale(.4)}}
  @keyframes naDance{from{transform:translateY(0) rotate(-9deg)}to{transform:translateY(-8px) rotate(9deg)}}
  @keyframes naBump{0%{transform:scale(1.2,.8)}60%{transform:scale(.92,1.08)}100%{transform:none}}
  @keyframes naBall{from{transform:translateY(0)}to{transform:translateY(-26px)}}
  @keyframes naBit{0%{opacity:1;transform:translate(0,0) rotate(0)}100%{opacity:0;transform:translate(var(--bx),var(--by)) rotate(var(--br))}}
  @media (prefers-reduced-motion:reduce){
    #olv-bot .nb-stage{transition:none!important;}
    #olv-bot.dance .nb-bob,#olv-bot .na-ball,#olv-bot[data-mood="laugh"] .nb-head,#olv-bot[data-mood="scared"] .nb-head,#olv-bot.bump .nb-stage,
    #olv-bot .nb-mouth,#olv-bot.sweat .nb-sweat,#olv-bot.tear .nb-tear,#olv-bot[data-mood="sad"] .nb-tear{animation:none!important;}
    .na-bits{display:none;}
  }`;
  const st = document.createElement("style");
  st.textContent = CSS;
  document.head.appendChild(st);
  const face = bot.querySelector(".nb-face");
  if (face && !face.querySelector(".nb-brow")) face.insertAdjacentHTML("afterbegin", `<span class="nb-brow l"></span><span class="nb-brow r"></span><span class="nb-tear"></span>`);
  const head = bot.querySelector(".nb-head");
  if (head && !head.querySelector(".nb-sweat")) head.insertAdjacentHTML("beforeend", `<span class="nb-sweat"></span>`);

  const cls = (c, ms) => { bot.classList.add(c); if (ms) setTimeout(() => bot.classList.remove(c), ms); };
  const center = () => { const r = bot.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, r }; };

  // ---------- الأصوات (مصنوعة بالمتصفح، بدون ملفات) ----------
  let ac = null;
  const sfxOn = () => (B.prefs().sfx || "on") === "on";
  function audio() {
    if (!ac) { const A = window.AudioContext || window.webkitAudioContext; if (!A) return null; try { ac = new A(); } catch (_) { return null; } }
    if (ac.state === "suspended") ac.resume().catch(() => {});
    return ac;
  }
  document.addEventListener("pointerdown", () => { if (sfxOn()) audio(); }, { once: true, passive: true });
  function tone(f0, f1, dur, at = 0, type = "sine", vol = 0.07) {
    const a = audio(); if (!a) return;
    const t = a.currentTime + at;
    const o = a.createOscillator(), g = a.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(40, f1), t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(a.destination); o.start(t); o.stop(t + dur + 0.02);
  }
  const SFX = {
    pop: () => tone(520, 900, 0.09),
    giggle: () => { for (let i = 0; i < 5; i++) tone(900 + (i % 2) * 180, 1200, 0.07, i * 0.09, "triangle", 0.05); },
    sigh: () => tone(420, 190, 0.7, 0, "sine", 0.05),
    wow: () => { tone(300, 700, 0.25, 0, "triangle"); tone(700, 520, 0.2, 0.25, "triangle"); },
    yawn: () => tone(380, 160, 1.1, 0, "sine", 0.05),
    chomp: () => { tone(220, 120, 0.06, 0, "square", 0.04); tone(220, 120, 0.06, 0.13, "square", 0.04); },
    boing: () => tone(160, 480, 0.18, 0, "triangle", 0.06),
    yay: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, f, 0.12, i * 0.09, "triangle", 0.05)),
    gasp: () => tone(600, 1100, 0.12, 0, "sine", 0.05),
    sad: () => { tone(392, 370, 0.3, 0, "sine", 0.05); tone(330, 300, 0.45, 0.3, "sine", 0.05); },
  };
  function sfx(n) { if (sfxOn() && SFX[n] && ac) try { SFX[n](); } catch (_) { /* */ } }

  // ---------- قصاصات ملوّنة ونجوم تصفيق ----------
  const BIT_COLORS = ["#6366f1", "#a78bfa", "#ec4899", "#f97316", "#facc15", "#38bdf8"];
  function confetti(n = 22) {
    if (reduce) return;
    const c = center();
    const box = document.createElement("div");
    box.className = "na-bits"; box.style.left = c.x + "px"; box.style.top = c.y - 20 + "px";
    for (let i = 0; i < n; i++) {
      const b = document.createElement("i");
      const ang = -Math.PI / 2 + (Math.random() - .5) * 2.4, sp = 50 + Math.random() * 90;
      b.style.background = BIT_COLORS[i % BIT_COLORS.length];
      b.style.setProperty("--bx", (Math.cos(ang) * sp).toFixed(0) + "px");
      b.style.setProperty("--by", (Math.sin(ang) * sp + 60).toFixed(0) + "px");
      b.style.setProperty("--br", (Math.random() * 720 - 360).toFixed(0) + "deg");
      b.style.animationDelay = (Math.random() * 120).toFixed(0) + "ms";
      box.appendChild(b);
    }
    document.body.appendChild(box);
    setTimeout(() => box.remove(), 1600);
  }
  function clap(times = 3) {
    if (reduce) return;
    for (let k = 0; k < times; k++) setTimeout(() => {
      B.pulse("hop", 500);
      const c = center();
      const box = document.createElement("div");
      box.className = "na-bits"; box.style.left = c.x + "px"; box.style.top = c.y - 30 + "px";
      for (let i = 0; i < 4; i++) { const s = document.createElement("b"); s.textContent = "✦"; s.style.setProperty("--bx", (i - 1.5) * 18 + "px"); s.style.setProperty("--by", "-26px"); s.style.setProperty("--br", "40deg"); box.appendChild(s); }
      document.body.appendChild(box); setTimeout(() => box.remove(), 1100);
    }, k * 520);
  }

  // ---------- 1) بيميل بجسمه كله لعند الماوس ----------
  let raf = 0, pt = null, near = 0, nearCool = 0, spin = null, lastTickle = 0;
  function body(e) {
    if (!pt) return;
    const c = center();
    const dx = pt.x - c.x, dy = pt.y - c.y, dist = Math.hypot(dx, dy);
    if (!reduce && free() && !bot.classList.contains("dragging")) {
      const nx = Math.max(-1, Math.min(1, dx / 380));
      const pull = Math.max(0, 1 - dist / 260); // كل ما قرّب أكتر بيتمطّى لعنده
      bot.style.setProperty("--lean", (nx * 9).toFixed(1) + "deg");
      bot.style.setProperty("--shift", (nx * (3 + pull * 6)).toFixed(1) + "px");
      bot.style.setProperty("--sy", (1 + pull * 0.05).toFixed(3));
      bot.style.setProperty("--sx", (1 - pull * 0.03).toFixed(3));
    }
    // 2) الماوس قرّب كتير (بس مش فوقه): بعد شوي بيعمل حاله رح يعضّه أو بيتخبّى
    const over = dist < c.r.width / 2;
    if (dist < 95 && !over && free() && Date.now() > nearCool) {
      if (!near) near = Date.now();
      else if (Date.now() - near > 800) {
        near = 0; nearCool = Date.now() + 25e3; lastTouch = Date.now();
        if (Math.random() < .55) {
          B.feel("chomp", 900); sfx("chomp");
          bot.style.setProperty("--shift", (Math.sign(dx) * 14).toFixed(0) + "px");
          if (Math.random() < .4) B.speak("هاام! بعضّ الماوس!", 1700);
        } else { B.feel("hide", 1500); sfx("gasp"); if (Math.random() < .4) B.speak("لا تقرّب! بستحي", 1600); }
      }
    } else if (dist >= 95 || over) near = 0;
    // 4) دغدغة: لفّ الماوس حواليه
    spin = olvAliveSpin(spin, pt, c, Date.now());
    if (spin.tickled && Date.now() - lastTickle > 4000 && !open() && !game) {
      lastTickle = Date.now(); lastTouch = Date.now();
      B.feel("laugh", 2000); sfx("giggle"); B.hearts(3);
      B.speak(["هههههه خلص خلص!", "بتدغدغني! هههه", "ههههه بطني!"][Math.floor(Math.random() * 3)], 1900);
    }
  }
  document.addEventListener("pointermove", (e) => {
    if (e.pointerType === "touch") return;
    pt = { x: e.clientX, y: e.clientY };
    if (!raf) raf = requestAnimationFrame(() => { raf = 0; body(); });
  }, { passive: true });
  document.addEventListener("mouseleave", () => ["--lean", "--shift", "--sx", "--sy"].forEach((k) => bot.style.removeProperty(k)));

  // ---------- 5) بيراقب أزرار الحفظ والحذف ----------
  const SAVE_RE = /^(حفظ|احفظ|سجّل|سجل|أضف|اضف|إضافة|تأكيد|أكّد)/, DEL_RE = /(حذف|احذف|امسح|مسح|إلغاء البيعة|ألغِ)/;
  let watchEl = null, saidDel = 0;
  document.addEventListener("pointerover", (e) => {
    const b = e.target.closest && e.target.closest("button,a.btn,[role=button]");
    if (!b || b === watchEl || bot.contains(b) || (B.panel() && B.panel().contains(b))) return;
    watchEl = b;
    const t = (b.textContent || b.getAttribute("aria-label") || "").trim();
    if (!t || !free()) return;
    if (DEL_RE.test(t)) {
      B.feel("nervous", 1600); cls("sweat", 1600);
      if (Date.now() - saidDel > 10 * 60e3) { saidDel = Date.now(); B.speak("متأكد بدك تحذف؟", 1800); }
    } else if (SAVE_RE.test(t)) { B.feel("curious", 1100); }
  }, { passive: true });
  document.addEventListener("pointerout", (e) => { if (watchEl && e.target.closest && e.target.closest("button,a.btn,[role=button]") === watchEl) watchEl = null; }, { passive: true });
  document.addEventListener("click", (e) => {
    const b = e.target.closest && e.target.closest("button,a.btn,[role=button]");
    if (!b || bot.contains(b) || (B.panel() && B.panel().contains(b))) return;
    const t = (b.textContent || "").trim();
    if (DEL_RE.test(t) && free()) { B.feel("scared", 900); sfx("gasp"); }
    else if (SAVE_RE.test(t) && free()) B.pulse("nod", 700);
  }, true);

  // ---------- 3) الرمي: audit-bot بينادي fling لما تفلته وهو ماشي بسرعة ----------
  function fling(vx, vy, done) {
    if (reduce || game) { done(); return; }
    flying = true; bot.classList.add("flying");
    B.show("surprised"); sfx("boing");
    const r = bot.getBoundingClientRect();
    let p = { x: r.left, y: r.top, vx: Math.max(-3, Math.min(3, vx)), vy: Math.max(-3, Math.min(3, vy)) };
    const box = { minX: 4, maxX: innerWidth - r.width - 4, minY: 60, maxY: innerHeight - r.height - 6 };
    let t0 = performance.now(), hits = 0;
    const step = (now) => {
      const dt = Math.min(32, now - t0); t0 = now;
      p = olvAliveFlingStep(p, box, dt);
      bot.style.left = p.x + "px"; bot.style.top = p.y + "px"; bot.style.right = "auto"; bot.style.bottom = "auto";
      if (p.hit) { hits++; cls("bump", 300); sfx("pop"); B.show(hits > 1 ? "dizzy" : "surprised"); }
      if (p.done) {
        flying = false; bot.classList.remove("flying");
        if (hits) { B.feel("dizzy", 1300); setTimeout(() => B.speak(hits > 2 ? "وووه! دخت!" : "آخ! بس كان حلو", 1800), 150); }
        else B.feel("happy", 1000);
        done();
        return;
      }
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  // ---------- 6 + 9) مشاعر حسب الأرقام والأحداث ----------
  function celebrate(text, big) {
    B.feel("love", 2600); B.hearts(big ? 8 : 4); confetti(big ? 30 : 18); clap(3); sfx("yay");
    if (!reduce) { cls("dance", 2400); }
    if (text) setTimeout(() => B.speak(text, 5000, "must"), 300);
  }
  addEventListener("olv-bot:day", (e) => {
    const m = e.detail || {};
    if (m.state === "record" || m.state === "great") {
      cls("dance", m.state === "record" ? 3200 : 2000);
      confetti(m.state === "record" ? 30 : 14); sfx("yay");
      if (m.state === "record" && (B.prefs().season || "auto") === "auto") B.wear("crown");
    } else if (m.state === "slow") { B.feel("sad", 2600); cls("tear", 2600); sfx("sad"); }
  });
  addEventListener("olv-bot:goal", () => celebrate("", true));
  addEventListener("olv-bot:alerts", (e) => {
    const a = (e.detail || []).find((x) => /^exp_spike:/.test(x.key) || x.sev === "high");
    if (!a) return;
    B.feel(/^exp_spike:/.test(a.key) ? "shock" : "scared", 1800); sfx("gasp");
  });
  // مصروف كبير وقت الحفظ (صفحة المصروفات)، وتقفيل الدرج مزبوط
  let lastAmount = 0;
  document.addEventListener("input", (e) => { if (e.target && e.target.id === "amount") lastAmount = Number(e.target.value) || 0; }, true);
  addEventListener("olv-bot:toast", (e) => {
    const { type, msg } = e.detail || {};
    if (type !== "ok") return;
    if (page === "expenses.html" && lastAmount >= 50) {
      const v = lastAmount; lastAmount = 0;
      setTimeout(() => { B.feel("shock", 1800); sfx("wow"); B.speak(`أوف! مصروف كبير: ${v} دينار`, 3500); }, 200);
    } else if (page === "cash-register.html" && /انقفلت الخزينة: مزبوطة/.test(msg || "")) {
      setTimeout(() => celebrate("الدرج مزبوط عالقرش! يعطيك العافية"), 200);
    } else if (page === "cash-register.html" && /انقفلت الخزينة/.test(msg || "")) {
      setTimeout(() => { B.feel("worried", 2200); cls("sweat", 2200); }, 200);
    }
  });
  // انقطاع النت
  addEventListener("offline", () => { B.feel("scared", 2600); cls("sweat", 2600); sfx("gasp"); B.speak("انقطع النت! لا تخاف، البيع بيكمل وبيترحّل لما يرجع", 6000, "must"); });
  addEventListener("online", () => { B.feel("happy", 1600); B.pulse("hop", 600); sfx("yay"); B.speak("رجع النت، كل شي تمام", 3000); });

  // ---------- 10) مزاج حسب ساعة اليوم ----------
  const ammanHour = () => Number(new Intl.DateTimeFormat("en-GB", { hour: "numeric", hourCycle: "h23", timeZone: "Asia/Amman" }).format(new Date()));
  function tod() {
    const t = olvAliveTod(ammanHour());
    bot.dataset.tod = t;
    // بالذروة إذا اليوم ماشي قوي: بيعرق من الشغل
    const busyDay = window.__olvBotDay && ["record", "great"].includes(window.__olvBotDay.state);
    bot.classList.toggle("sweat", t === "peak" && !!busyDay && !reduce);
  }
  tod(); setInterval(tod, 5 * 60e3);

  // ---------- 7) ملل وغيرة ----------
  let lastBored = Date.now(), jealous = false, userAct = Date.now();
  ["pointermove", "keydown", "scroll"].forEach((ev) => document.addEventListener(ev, () => { userAct = Date.now(); }, { passive: true }));
  bot.addEventListener("pointerenter", () => { lastTouch = Date.now(); });
  bot.addEventListener("click", () => { lastTouch = Date.now(); });
  function ball(ms) {
    if (reduce || bot.querySelector(".na-ball")) return;
    const b = document.createElement("span"); b.className = "na-ball"; bot.appendChild(b);
    setTimeout(() => b.remove(), ms);
  }
  setInterval(() => {
    if (document.hidden || !free() || B.mood() === "sleep" || B.mood() === "sleepy") return;
    const ignored = Date.now() - lastTouch, active = Date.now() - userAct < 60e3;
    if (!active) return;
    if (ignored > 45 * 60e3 && !jealous && !sessionStorage.getItem("olv_bot_jealous")) {
      jealous = true; sessionStorage.setItem("olv_bot_jealous", "1");
      B.feel("pout", 3000); sfx("sigh");
      B.offer("نسيتني؟ صرلك ساعة ما حكيتني… بتلعب معي غميضة؟", "يلا نلعب", startGame);
      return;
    }
    if (ignored > 20 * 60e3 && Date.now() - lastBored > 20 * 60e3) {
      lastBored = Date.now();
      B.feel("yawn", 1700); sfx("yawn");
      setTimeout(() => { if (free()) { ball(4200); B.feel("happy", 4200); } }, 1800);
    }
  }, 30e3);

  // ---------- 12) لعبة غميضة ----------
  function startGame() {
    if (game || open()) return;
    const r = bot.getBoundingClientRect();
    const home = { left: bot.style.left, top: bot.style.top, right: bot.style.right, bottom: bot.style.bottom };
    B.speak("غمّض عيونك… وهلأ دوّر عليّ!", 2200);
    sfx("pop");
    game = { at: Date.now(), home };
    setTimeout(() => {
      if (!game) return;
      const side = ["left", "right", "top", "bottom"][Math.floor(Math.random() * 4)];
      const w = r.width, h = r.height;
      let x, y;
      if (side === "left") { x = -w * 0.62; y = 90 + Math.random() * (innerHeight - 220); }
      else if (side === "right") { x = innerWidth - w * 0.38; y = 90 + Math.random() * (innerHeight - 220); }
      else if (side === "top") { x = 40 + Math.random() * (innerWidth - 160); y = -h * 0.55; }
      else { x = 40 + Math.random() * (innerWidth - 160); y = innerHeight - h * 0.42; }
      bot.classList.add("hiding");
      bot.style.left = x + "px"; bot.style.top = y + "px"; bot.style.right = "auto"; bot.style.bottom = "auto";
      bot.style.setProperty("--px", side === "left" ? "6px" : side === "right" ? "-6px" : "0px");
      B.setMood("peek");
      game.t = setTimeout(() => endGame(false), 60e3);
      game.peek = setInterval(() => { if (game && !reduce) B.pulse("wiggle", 700); }, 6000);
    }, 2300);
  }
  function endGame(found) {
    if (!game) return;
    clearTimeout(game.t); clearInterval(game.peek);
    const secs = Math.max(1, Math.round((Date.now() - game.at - 2300) / 1000));
    const home = game.home;
    game = null;
    B.setMood("idle");
    bot.style.removeProperty("--px");
    Object.assign(bot.style, home);
    setTimeout(() => bot.classList.remove("hiding"), 600);
    if (found) { B.feel("love", 2200); B.hearts(6); confetti(16); sfx("yay"); B.speak(`لقيتني! بـ ${secs} ${secs <= 10 ? "ثواني" : "ثانية"}. شاطر!`, 3500); }
    else { B.feel("laugh", 1800); sfx("giggle"); B.speak("هههه ما لقيتني! مرة تانية", 3000); }
    lastTouch = Date.now();
  }

  // ---------- 11) بيتذكّرك ----------
  function welcome() {
    const nm = (document.getElementById("olv-acct-fullname") || document.getElementById("olv-user-name") || {}).textContent || "";
    const d = B.today();
    let last = null;
    try { last = localStorage.getItem("olv_bot_seen_v1"); localStorage.setItem("olv_bot_seen_v1", d); } catch (_) { /* */ }
    return olvAliveWelcome({ name: nm === "—" ? "" : nm, lastSeen: last, today: d, hour: ammanHour() });
  }

  window.__olvBotAlive = {
    fling,
    // كبسة عالرفيق وقت اللعبة = لقيته (ما بتفتح النافذة)
    onClick() { if (game) { endGame(true); return true; } return false; },
    game: startGame,
    welcome,
    sfx,
    celebrate,
  };
})();
