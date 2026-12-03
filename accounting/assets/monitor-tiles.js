// تايلات غرفة المراقبة (مشتركة بين صفحة المراقبة والرئيسية): رسومات حيّة ببيانات حقيقية وقلب بالضغط
const OlvMonitor = (function () {
  const CSS = `
  /* التايلات: وجه أمامي برسمة حيّة + وجه خلفي بالتفاصيل */
  .mt-grid{display:grid; grid-template-columns:repeat(auto-fit,minmax(290px,1fr)); gap:16px; margin-bottom:6px;}
  .mt{--c:#2be0b4; --t1:#4254e8; --t2:#7a46e6; position:relative; height:400px; cursor:pointer; outline:none; -webkit-tap-highlight-color:transparent; user-select:none;}
  .mt[data-s="warn"]{--c:#ffb340;} .mt[data-s="off"]{--c:#ff5a64;} .mt[data-s="na"]{--c:#b2abd0;}
  .mt-in{position:absolute; inset:0;}
  /* قلب بسيط وسريع (2026-12): تبديل بين الوجهين بتلاشي + تكبير خفيف، بدون دوران ثلاثي الأبعاد */
  .mt-f,.mt-b{transition:opacity .2s cubic-bezier(.23,1,.32,1),transform .22s cubic-bezier(.23,1,.32,1);}
  .mt-f{opacity:1; transform:none;}
  .mt-b{opacity:0; transform:scale(.96); pointer-events:none;}
  .mt.flip .mt-f{opacity:0; transform:scale(.96); pointer-events:none;}
  .mt.flip .mt-b{opacity:1; transform:none; pointer-events:auto;}
  @media (prefers-reduced-motion:reduce){.mt-f,.mt-b{transition:opacity .15s ease; transform:none!important;}}
  .mt:focus-visible .mt-in{outline:3px solid #fff; outline-offset:3px; border-radius:28px;}
  .mt-f,.mt-b{position:absolute; inset:0; border-radius:26px; padding:16px; color:#fff; overflow:hidden; isolation:isolate; background:linear-gradient(155deg,var(--t1),var(--t2) 60%,#15123a); box-shadow:0 22px 40px -18px color-mix(in srgb,var(--t1) 80%,transparent), inset 0 1px 0 rgba(255,255,255,.4);}
  .mt-f{display:grid; grid-template-rows:auto minmax(0,1fr) auto; gap:6px;}
  .mt-f::before{content:""; position:absolute; inset:-40%; background:linear-gradient(115deg,transparent 42%,rgba(255,255,255,.25) 50%,transparent 58%); transform:translateX(-60%); animation:mk-gloss 6s ease-in-out infinite; z-index:-1; pointer-events:none;}
  .mt-b{background:linear-gradient(160deg,color-mix(in srgb,var(--t1) 45%,#15123a),#15123a 85%); display:flex; flex-direction:column; gap:10px;}
  @keyframes mk-gloss{0%,55%{transform:translateX(-60%)}100%{transform:translateX(60%)}}
  .mt-hd{display:flex; align-items:center; gap:8px;}
  .mt h3{color:#fff;} .mt-hd h3{margin:0; font-size:18px; font-weight:800; flex:1; min-width:0;}
  .mt-led{position:relative; width:14px; height:14px; border-radius:50%; background:var(--c); box-shadow:0 0 0 3px rgba(255,255,255,.3),0 0 14px var(--c); flex:none;}
  .mt-led::before{content:""; position:absolute; inset:0; border-radius:50%; border:2px solid var(--c); animation:mk-rad 2.2s ease-out infinite;}
  .mt[data-s="off"] .mt-led::before,.mt[data-s="na"] .mt-led::before{animation:none; opacity:0;}
  @keyframes mk-rad{from{transform:scale(1);opacity:.9}to{transform:scale(4);opacity:0}}
  .mt-art{min-height:0;} .mt-art svg{width:100%; height:100%; display:block; overflow:visible; direction:ltr;}
  .mt-art svg *{transform-box:fill-box;}
  .mt[data-s="off"] .mt-art,.mt[data-s="na"] .mt-art{filter:grayscale(.9) brightness(.72);}
  .mt[data-s="off"] .mt-art *,.mt[data-s="na"] .mt-art *{animation-play-state:paused!important;}
  .mt-ft{display:flex; justify-content:space-between; align-items:flex-end; gap:8px;}
  .mt-kpis{display:flex; gap:16px;} .mt-kpi b{display:block; font-size:22px; font-weight:800; font-variant-numeric:tabular-nums; line-height:1.1;} .mt-kpi small{opacity:.85; font-weight:700; font-size:11.5px;}
  .mt-badge{font-weight:800; font-size:12.5px; background:rgba(0,0,0,.3); padding:4px 10px; border-radius:999px; color:var(--c); border:1px solid color-mix(in srgb,var(--c) 60%,transparent); white-space:nowrap;}
  .mt-flipcue{position:absolute; top:14px; inset-inline-start:46px; font-size:11px; font-weight:700; opacity:.7; pointer-events:none;}
  /* الوجه الخلفي */
  .mt-b .mt-hd h3{font-size:17px;}
  .mt-rows{display:grid; gap:4px; align-content:start; flex:1; min-height:0; overflow:auto;}
  .mt-rows .r{display:flex; justify-content:space-between; align-items:baseline; gap:10px; padding:5px 10px; border-radius:10px; background:rgba(255,255,255,.1); font-size:12.5px;}
  .mt-rows .r span{opacity:.85; font-weight:700;} .mt-rows .r b{font-weight:800; text-align:end; font-variant-numeric:tabular-nums;}
  .tn-ok{color:#2be0b4;} .tn-warn{color:#ffb340;} .tn-bad{color:#ff8a90;}
  .mt-tlh{display:flex; justify-content:space-between; font-size:11.5px; font-weight:700; opacity:.85;}
  .mt-tl{direction:ltr; position:relative; height:14px; border-radius:7px; background:rgba(43,224,180,.78); overflow:hidden;}
  .mt-tl.na{background:rgba(255,255,255,.2);}
  .mt-tl i{position:absolute; top:0; bottom:0; background:#ff5a64; min-width:3px;}
  .mt-bars{direction:ltr; display:flex; align-items:flex-end; gap:2px; height:40px;}
  .mt-bars i{flex:1; background:rgba(255,255,255,.85); border-radius:2px 2px 0 0; min-height:2px;}
  .mt-axis{direction:ltr; display:flex; justify-content:space-between; font-size:10.5px; font-weight:700; opacity:.7;}
  .mt-last{font-size:12.5px; font-weight:700; opacity:.9; line-height:1.5;}
  .mt-hint{font-size:11px; opacity:.6; text-align:center;}

  /* رسومات الوجه الأمامي */
  .m-w{fill:#fff;} .m-wl{stroke:#fff; fill:none;} .m-cf{fill:var(--c);} .m-cl{stroke:var(--c); fill:none;} .m-glow{filter:drop-shadow(0 0 4px var(--c));}
  .m-ring{fill:none; stroke:var(--c); stroke-width:2; transform-origin:center; animation:mk-rng 2.2s ease-out infinite;} .m-ring.m-r2{animation-delay:1.1s;}
  @keyframes mk-rng{from{transform:scale(.5);opacity:.9}to{transform:scale(3);opacity:0}}
  .m-blink{animation:mk-blk 1s steps(2) infinite;} @keyframes mk-blk{50%{opacity:.15}}
  .m-pm{animation:mk-pm 3.6s infinite;} @keyframes mk-pm{0%{transform:translateY(26px);opacity:0}15%{opacity:1}70%{transform:translateY(-4px);opacity:1}100%{transform:translateY(-8px);opacity:0}}
  .m-wv{fill:none; stroke:#fff; stroke-width:3; stroke-linecap:round; transform-origin:150px 160px; transform-box:view-box; animation:mk-wv 2.4s ease-out infinite;} .m-wv:nth-of-type(2){animation-delay:.6s;} .m-wv:nth-of-type(3){animation-delay:1.2s;}
  @keyframes mk-wv{0%{transform:scale(.3);opacity:0}25%{opacity:.95}100%{transform:scale(1.35);opacity:0}}
  .m-sg{transform-origin:bottom; animation:mk-sg 2.4s ease-out infinite;} @keyframes mk-sg{0%,20%{opacity:.25}35%,100%{opacity:1}}
  .m-core{transform-origin:center; animation:mk-cr 2s ease-in-out infinite;} @keyframes mk-cr{50%{transform:scale(1.12)}}
  .m-hand{animation:mk-spin 60s linear infinite;} @keyframes mk-spin{to{transform:rotate(360deg)}}
  .m-card{animation:mk-card 4s infinite;} @keyframes mk-card{0%{transform:translateY(-50px)}25%,55%{transform:translateY(0)}80%,100%{transform:translateY(-50px)}}
  .m-stamp{transform-origin:center; animation:mk-stp 4s infinite;} @keyframes mk-stp{0%,38%{transform:scale(2.6);opacity:0}46%{transform:scale(1);opacity:1}56%,76%{opacity:1}90%,100%{opacity:0}}
  .m-bell{transform-origin:50% 0; animation:mk-bell 8s infinite;}
  @keyframes mk-bell{0%,44%,54%,94%,100%{transform:rotate(0)}47%{transform:rotate(22deg)}49%{transform:rotate(-18deg)}51%{transform:rotate(12deg)}97%{transform:rotate(-15deg)}}
  .m-hot{animation:mk-hot 1.6s ease-in-out infinite;} @keyframes mk-hot{50%{opacity:.55}}
  @media (prefers-reduced-motion:reduce){.mt *{animation:none!important} .mt-in{transition:none}}
`;
  function mount(grid, client, o) {
    o = o || {};
    const P = o.prefix || "mt-"; // بادئة معرّفات التايلات (السكرين سيفر بيستعمل "sv-" عشان ما يتعارض مع تايلات الرئيسية)
    if (!document.getElementById("mt-css")) { const st = document.createElement("style"); st.id = "mt-css"; st.textContent = CSS; document.head.appendChild(st); }
    const sb = () => client;
    const H = 3600000, DAY = 24 * H;
    const FRESH_MS = 90000;          // قياسات برنامج الطباعة أقدم من هيك = قديمة
    const HB_STALE_MS = 120000;      // نبض جسر الطباعة
    const ago = (ms) => {
      if (!ms) return "—";
      const s = Math.max(0, Math.round((Date.now() - ms) / 1000));
      if (s < 60) return "قبل " + s + " ثانية";
      if (s < 3600) return "قبل " + Math.round(s / 60) + " دقيقة";
      if (s < 86400) return "قبل " + Math.round(s / 3600) + " ساعة";
      return "قبل " + Math.round(s / 86400) + " يوم";
    };
    const dur = (a, b) => { const m = Math.max(1, Math.round((b - a) / 60000)); return m < 60 ? m + " دقيقة" : Math.floor(m / 60) + " س " + (m % 60) + " د"; };
    const fmt = (ms) => new Date(ms).toLocaleString("ar-JO", { weekday: "short", hour: "numeric", minute: "2-digit", hour12: true });
    const hhmm = (ms) => { const d = new Date(ms); return String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0"); };
    const short = (t, n) => { t = String(t || ""); return t.length > n ? t.slice(0, n - 1) + "…" : t; };
    const esc = (t) => olvEsc(String(t == null ? "" : t));

    // ───────── رسومات الوجه الأمامي (SVG حيّة) ─────────
    const S = (inner, h) => '<svg viewBox="0 0 300 ' + (h || 200) + '" preserveAspectRatio="xMidYMid meet" aria-hidden="true">' + inner + "</svg>";
    const rg = (x, y) => '<circle class="m-ring" cx="' + x + '" cy="' + y + '" r="12"/><circle class="m-ring m-r2" cx="' + x + '" cy="' + y + '" r="12"/>';
    const mot = (path, dur, begin, r, cls) => '<circle class="' + (cls || "m-w") + '" r="' + (r || 3.5) + '"><animateMotion dur="' + dur + 's" begin="' + (begin > 0 ? -begin : begin) + 's" repeatCount="indefinite" path="' + path + '"/></circle>';
    const ST = { ok: "#2be0b4", busy: "#ffb340", off: "#ff5a64" };
    const TXT = (x, y, t, o) => '<text x="' + x + '" y="' + y + '" text-anchor="' + ((o && o.a) || "middle") + '" fill="' + ((o && o.f) || "#fff") + '" font-size="' + ((o && o.s) || 11) + '" font-weight="800" font-family="Tajawal"' + ((o && o.op) ? ' fill-opacity="' + o.op + '"' : "") + ">" + esc(t) + "</text>";
    const emptyScene = (msg) => S(TXT(150, 104, msg, { s: 14, op: 0.9 }));

    // الطابعات: طابعات مصغّرة بحالاتها ومهام طايرة من الجذع لكل وحدة
    function sceneP(list) {
      const n = Math.min(list.length, 6);
      if (!n) return emptyScene("ما في طابعات معرّفة");
      const rows = Math.ceil(n / 2), Hh = 62 + (rows - 1) * 100 + 60;
      let out = "", lines = "", moving = "";
      const yl = 62 + (rows - 1) * 100 + 18;
      lines += '<path d="M150 14V' + yl + '" class="m-wl" style="stroke-opacity:.35;stroke-dasharray:4 5"/>';
      moving += mot("M150 14L150 " + (62 + 18), 1.3, 0, 3.5);
      list.slice(0, n).forEach((p, i) => {
        const r = Math.floor(i / 2), c = i % 2, single = n === 1;
        const x = single ? 110 : (c ? 194 : 26), y = 62 + r * 100, st = p.st, off = st === "off";
        const id = "pc" + i, d = (i * 0.7).toFixed(1);
        out += '<g transform="translate(' + x + "," + y + ')"><clipPath id="' + id + '"><rect x="14" y="-44" width="52" height="48"/></clipPath>' +
          (off ? "" : '<g clip-path="url(#' + id + ')"><g class="m-pm" style="animation-delay:' + d + 's;animation-duration:' + (st === "busy" ? 2.2 : 3.6) + 's"><rect x="18" y="-34" width="44" height="52" rx="2" fill="#fff"/><path class="m-wl" style="stroke:#cfcbe8;stroke-width:3" d="M24 -26h28M24 -17h20M24 -8h26M24 1h14"/></g></g>') +
          '<rect x="0" y="0" width="80" height="34" rx="11" fill="#fff"/><rect x="12" y="6" width="56" height="5" rx="2.5" fill="#1c1a36"/><circle cx="66" cy="23" r="4" fill="' + ST[st] + '"' + (st === "busy" ? ' class="m-blink"' : "") + "/>" +
          (off ? '<path d="M24 -26l22 22M46 -26l-22 22" stroke="#ff5a64" stroke-width="4" stroke-linecap="round"/>' : "") +
          TXT(40, 49, short(p.name, 10), { s: 11 }) + "</g>";
        if (!single) {
          const bx = c ? 190 : 106;
          lines += '<path d="M150 ' + (y + 18) + "H" + bx + '" class="m-wl" style="stroke-opacity:.35;stroke-dasharray:4 5"/>';
          if (!off) moving += mot("M150 " + (y + 18) + "L" + bx + " " + (y + 18), st === "busy" ? 0.9 : 1.6, i * 0.35, 3.5);
          if (st === "busy") moving += mot("M150 " + (y + 18) + "L" + bx + " " + (y + 18), 0.9, i * 0.35 + 0.45, 3.5);
        }
      });
      return S(out + lines + moving, Hh);
    }

    // الراوتر: هوائيات وموجات واي فاي، وكل جهاز بعمود إشارة حسب زمن ردّه الحقيقي
    function sceneR(devs, ip) {
      const slots = [[56, 52], [150, 30], [244, 52], [34, 112], [266, 112]];
      let s = "";
      devs.slice(0, 5).forEach((d, i) => {
        const x = slots[i][0], y = slots[i][1], bad = d.bars === 0;
        s += '<g><rect x="' + (x - 30) + '" y="' + (y - 14) + '" width="60" height="28" rx="9" fill="#fff"' + (bad ? ' stroke="#ff5a64" stroke-width="2"' : "") + "/>" + TXT(x + 8, y + 4, short(d.name, 7), { s: 10.5, f: bad ? "#d93a3a" : "#25223a" });
        if (d.bars == null) s += '<circle cx="' + (x - 17) + '" cy="' + y + '" r="4" fill="' + (d.ok ? "#0f9d83" : "#ff5a64") + '"/>';
        else for (let k = 0; k < 4; k++) s += '<rect class="' + (k < d.bars ? "m-sg" : "") + '" style="animation-delay:' + (i * 0.3 + k * 0.12) + 's" x="' + (x - 24 + k * 4.5) + '" y="' + (y + 6 - k * 3.4) + '" width="3" height="' + (3 + k * 3.4) + '" rx="1" fill="' + (k < d.bars ? "#0f9d83" : "#c9c5e0") + '"/>';
        s += "</g>";
      });
      return S('<path class="m-wv" d="M70 160A80 80 0 0 1 230 160"/><path class="m-wv" d="M96 160A54 54 0 0 1 204 160"/><path class="m-wv" d="M120 160A30 30 0 0 1 180 160"/>' + s +
        '<g><path d="M118 168l-12-30M182 168l12-30M150 168v-32" class="m-wl" stroke-width="4" stroke-linecap="round"/><circle cx="106" cy="138" r="4" class="m-w"/><circle cx="194" cy="138" r="4" class="m-w"/><circle cx="150" cy="136" r="4" class="m-w"/><rect x="92" y="164" width="116" height="26" rx="10" fill="#fff"/><circle class="m-cf m-blink" cx="112" cy="177" r="3.5"/><circle class="m-cf m-blink" style="animation-delay:.3s" cx="126" cy="177" r="3.5"/><circle class="m-cf m-blink" style="animation-delay:.6s" cx="140" cy="177" r="3.5"/>' + TXT(180, 181, ip || "الراوتر", { s: 10, f: "#25223a" }) + "</g>");
    }

    // الإنترنت: شاشة نبض (أوسيلوسكوب) برسم قياساتنا الحقيقية، وخط مسح بيعيد الرسم
    function sceneN(d) {
      const ser = d.series, n = ser.length;
      const X = (i) => (n > 1 ? 10 + (i * 280) / (n - 1) : 150), Y = (ms) => 128 - Math.min(1, ms / 250) * 82;
      let P = "", pen = false, marks = "";
      ser.forEach((ms, i) => {
        if (ms == null) { pen = false; marks += '<text x="' + X(i).toFixed(1) + '" y="132" text-anchor="middle" fill="#ff5a64" font-size="15" font-weight="800">×</text>'; return; }
        P += (pen ? " L" : " M") + X(i).toFixed(1) + " " + Y(ms).toFixed(1); pen = true;
      });
      if (n === 1 && ser[0] != null) P = "M10 " + Y(ser[0]).toFixed(1) + " L290 " + Y(ser[0]).toFixed(1);
      let grid = ""; for (let g = 0; g <= 280; g += 28) grid += '<path d="M' + (10 + g) + ' 22V150"/>'; for (let h = 0; h <= 128; h += 32) grid += '<path d="M10 ' + (22 + h) + 'H290"/>';
      const T = '5s" repeatCount="indefinite"';
      const chips = d.chips.map((c, i) => '<g transform="translate(' + (6 + i * 96) + ',166)"><rect width="92" height="22" rx="11" fill="rgba(0,0,0,.28)"/><circle cx="14" cy="11" r="3.5" fill="' + (c[2] ? "#2be0b4" : "#ff5a64") + '"/>' + TXT(24, 15, c[0], { a: "start", s: 9.5 }) + TXT(88, 15, c[1], { a: "end", s: 9.5, op: 0.85 }) + "</g>").join("");
      return S('<rect x="6" y="14" width="288" height="144" rx="14" fill="#0c0b1f"/><g class="m-wl" style="stroke-opacity:.12">' + grid + "</g>" +
        '<path class="m-cl" style="stroke-opacity:.28" stroke-width="2.2" stroke-linejoin="round" d="' + P + '"/>' +
        '<clipPath id="oc"><rect x="10" y="22" width="0" height="128"><animate attributeName="width" values="0;280;280" keyTimes="0;.8;1" dur="' + T + '/></rect></clipPath>' +
        '<g clip-path="url(#oc)"><path class="m-cl m-glow" stroke-width="2.8" stroke-linejoin="round" d="' + P + '"/>' + marks + "</g>" +
        '<path class="m-cl" style="stroke-opacity:.7" d="M0 22V150" stroke-dasharray="3 3"><animateTransform attributeName="transform" type="translate" values="10 0;290 0;290 0" keyTimes="0;.8;1" dur="' + T + "/></path>" +
        TXT(20, 42, d.big, { a: "start", s: 26 }) + TXT(20, 58, d.sub1, { a: "start", s: 10.5, op: 0.8 }) + TXT(280, 42, d.sub2, { a: "end", s: 10.5, op: 0.8 }) + chips);
    }

    // سيرفر المحل: نواة :8080 وحواليها أجهزة بتدور (لون كل واحد حسب حالته)
    function sceneL(d) {
      const orb = (rx, ry) => "M" + (150 - rx) + " 100a" + rx + " " + ry + " 0 1 0 " + 2 * rx + " 0a" + rx + " " + ry + " 0 1 0 " + (-2 * rx) + " 0";
      const chip = (c, p, b, dur) => '<g><rect x="-27" y="-11" width="54" height="22" rx="11" fill="' + c.fill + '"/>' + TXT(0, 4, c.name, { s: 10.5, f: c.ink }) + '<animateMotion dur="' + dur + 's" begin="' + b + 's" repeatCount="indefinite" path="' + p + '"/></g>';
      const [a, b, c, e] = d.chips;
      return S('<g class="m-wl" style="stroke-opacity:.35;stroke-dasharray:3 5"><ellipse cx="150" cy="100" rx="52" ry="52"/><ellipse cx="150" cy="100" rx="105" ry="38"/><ellipse cx="150" cy="100" rx="136" ry="66"/></g>' + rg(150, 100) +
        '<g class="m-core"><path d="M150 72l24 14v28l-24 14-24-14V86z" fill="#fff"/><path d="M150 82l16 9v18l-16 9-16-9V91z" class="m-cf"/></g>' + TXT(150, 105, ":8080", { s: 9 }) +
        chip(a, orb(52, 52), 0, 7) + chip(b, orb(105, 38), -1.5, 9) + chip(c, orb(136, 66), -3, 11) + chip(e, orb(105, 38), -6, 9));
    }

    // جسر الطباعة: أنابيب كبسولات هوائية من القاعدة لكل طابعة، والأحمر بيروح ويرجع
    function sceneB(list) {
      const n = Math.min(list.length, 4);
      if (!n) return emptyScene("ما في طابعات للجسر");
      const ys = { 1: [100], 2: [64, 136], 3: [44, 100, 156], 4: [32, 77, 123, 168] }[n];
      let t = "", caps = "", nodes = "";
      list.slice(0, n).forEach((p, i) => {
        const y = ys[i], bad = p.st === "off", busy = p.st === "busy";
        const full = y === 100 ? "M52 100H262" : "M52 100H150C196 100 214 " + y + " 262 " + y;
        const part = y === 100 ? "M52 100H200" : "M52 100H150C196 100 214 " + y + " 232 " + y;
        t += '<path d="' + full + '" fill="none" stroke="#fff" stroke-opacity=".25" stroke-width="16" stroke-linecap="round"/><path d="' + full + '" fill="none" stroke="#fff" stroke-opacity=".5" stroke-width="2"/>';
        const cnt = busy ? 4 : 3, dd = busy ? 1.8 : 2.6;
        for (let k = 0; k < cnt; k++) {
          const b0 = (k * dd) / cnt + i * 0.35;
          caps += '<g><rect x="-11" y="-6" width="22" height="12" rx="6" fill="' + (bad ? "#ff8a90" : "#ffe9a8") + '"/><rect x="-11" y="-6" width="9" height="12" rx="6" fill="#fff" opacity=".7"/><animateMotion dur="' + (bad ? 2.8 : dd) + 's" begin="-' + (b0 + 0.01).toFixed(2) + 's" repeatCount="indefinite" path="' + (bad ? part : full) + '"' + (bad ? ' keyPoints="0;1;0" keyTimes="0;.5;1" calcMode="linear"' : "") + "/></g>";
        }
        nodes += '<g><rect x="262" y="' + (y - 14) + '" width="34" height="28" rx="8" fill="#fff"/><circle cx="289" cy="' + (y + 9) + '" r="3" fill="' + ST[p.st] + '"/><rect x="268" y="' + (y - 8) + '" width="20" height="4" rx="2" fill="#1c1a36"/>' + TXT(279, y - 18, short(p.name, 6), { s: 9, op: 0.9 }) + "</g>";
      });
      return S(t + '<circle cx="150" cy="100" r="11" fill="#fff"/><circle class="m-cf" cx="150" cy="100" r="5"/>' + rg(150, 100) + caps + '<rect x="6" y="80" width="46" height="40" rx="10" fill="#fff"/>' + TXT(29, 104, "القاعدة", { s: 10, f: "#25223a" }) + nodes);
    }

    // جسر البصمة: ساعة بوقت حقيقي وبطاقة دوام بتنزل وبتنختم باسم آخر موظف بصّم
    function sceneA(d) {
      let tk = "";
      for (let i = 0; i < 12; i++) { const a = (i * 30 * Math.PI) / 180; tk += '<path d="M' + (105 + Math.sin(a) * 52).toFixed(1) + " " + (100 - Math.cos(a) * 52).toFixed(1) + "L" + (105 + Math.sin(a) * 60).toFixed(1) + " " + (100 - Math.cos(a) * 60).toFixed(1) + '" stroke="#25223a" stroke-width="' + (i % 3 ? 2 : 4) + '" stroke-linecap="round"/>'; }
      const now = new Date(), hA = ((now.getHours() % 12) + now.getMinutes() / 60) * 30, mA = now.getMinutes() * 6;
      let card = "", dots = "";
      if (d.last) {
        card = '<g class="m-card"><rect x="204" y="14" width="76" height="86" rx="8" fill="#fff"/>' + TXT(242, 36, short(d.last.name, 9), { s: 12, f: "#25223a" }) + '<rect x="212" y="46" width="58" height="5" rx="2.5" fill="#d9d5f3"/><rect x="212" y="56" width="48" height="5" rx="2.5" fill="#d9d5f3"/><rect x="212" y="66" width="54" height="5" rx="2.5" fill="#d9d5f3"/>' + TXT(242, 90, hhmm(d.last.at), { s: 12, f: "#625d78" }) + "</g>";
      }
      for (let i = 0; i < Math.min(d.people, 6); i++) dots += '<circle cx="' + (282 - i * 18) + '" cy="176" r="7" fill="#2be0b4"/>';
      return S('<circle cx="105" cy="100" r="74" fill="#fff"/><circle cx="105" cy="100" r="74" fill="none" stroke="#25223a" stroke-width="5"/>' + tk +
        '<path d="M105 100L105 66" stroke="#25223a" stroke-width="6" stroke-linecap="round" style="transform-origin:105px 100px;transform-box:view-box;transform:rotate(' + hA.toFixed(1) + 'deg)"/><path d="M105 100L105 52" stroke="#25223a" stroke-width="4" stroke-linecap="round" style="transform-origin:105px 100px;transform-box:view-box;transform:rotate(' + mA + 'deg)"/>' +
        '<g class="m-hand" style="transform-origin:105px 100px;transform-box:view-box;animation-delay:-' + now.getSeconds() + 's"><path d="M105 112V40" stroke="var(--c)" stroke-width="2.5" stroke-linecap="round"/></g><circle cx="105" cy="100" r="6" fill="#25223a"/>' +
        '<rect x="190" y="84" width="104" height="16" rx="8" fill="#14122b"/><clipPath id="ck"><rect x="190" y="10" width="104" height="76"/></clipPath><g clip-path="url(#ck)">' + card + "</g>" +
        (d.last ? '<g class="m-stamp"><circle cx="250" cy="134" r="22" fill="none" stroke="var(--c)" stroke-width="4"/>' + TXT(250, 139, hhmm(d.last.at), { s: 13, f: "var(--c)" }) + "</g>" : "") + dots + TXT(292, 196, d.people + " موظف بصّموا", { a: "end", s: 10 }));
    }

    // تابلت الوايتر: خريطة الطاولات (المشغولة بالأصفر) وطلباتها طايرة لجرس المطبخ
    function sceneT(d) {
      const pos = [[46, 56], [104, 56], [162, 56], [46, 132], [104, 132], [162, 132]];
      const tables = d.tables.length ? d.tables.slice(0, 6) : [1, 2, 3, 4, 5, 6].map((n) => ({ no: String(n), occ: false, ghost: true }));
      let s = "", tk = "", k = 0;
      tables.forEach((t, i) => {
        const [x, y] = pos[i];
        s += '<g' + (t.ghost ? ' opacity=".35"' : "") + '><circle class="' + (t.occ ? "m-hot" : "") + '" cx="' + x + '" cy="' + y + '" r="17" fill="' + (t.occ ? "#ffb340" : "#fff") + '"/>' + TXT(x, y + 5, short(t.no, 3), { s: 13, f: "#25223a" }) +
          [[-24, 0], [24, 0], [0, -24], [0, 24]].map((c) => '<circle cx="' + (x + c[0]) + '" cy="' + (y + c[1]) + '" r="3.5" fill="#fff" opacity=".6"/>').join("") + "</g>";
        if (t.occ && k < 3) {
          const p = "M" + x + " " + y + "C" + (x + 60) + " " + y + " 200 " + (y < 90 ? 80 : 120) + " 236 100";
          tk += '<g><rect x="-9" y="-6" width="18" height="12" rx="3" fill="#ffe9a8"/><animateMotion dur="8s" begin="' + -(k * 2.6 + 0.01).toFixed(2) + 's" repeatCount="indefinite" path="' + p + '" keyPoints="0;0;1;1" keyTimes="0;.12;.45;1" calcMode="linear"/></g>';
          k++;
        }
      });
      const more = d.tables.length > 6 ? TXT(112, 188, "+" + (d.tables.length - 6) + " طاولات", { s: 10, op: 0.8 }) : "";
      return S('<rect x="10" y="10" width="206" height="180" rx="16" fill="rgba(255,255,255,.1)" stroke="#fff" stroke-opacity=".3"/>' + s + more + tk +
        '<rect x="226" y="66" width="68" height="68" rx="14" fill="#fff"/><g class="m-bell"><path d="M260 78c-9 0-14 7-14 15v9l-5 6h38l-5-6v-9c0-8-5-15-14-15z" fill="#25223a"/><circle cx="260" cy="116" r="4" fill="#25223a"/></g>' + TXT(260, 146, "المطبخ", { s: 11 }));
    }

    // ───────── جمع البيانات ─────────
    const jparse = (v) => { try { return v ? JSON.parse(v) : null; } catch (_) { return null; } };
    async function gather() {
      const since24 = new Date(Date.now() - DAY).toISOString(), since7 = new Date(Date.now() - 7 * DAY).toISOString();
      const [set, pr, jr, out, hb, pu, rt, oc] = await Promise.all([
        sb().from("app_settings").select("key, value").in("key", ["print_bridge_heartbeat", "shop_network_status"]),
        sb().from("printers").select("id, name, enabled").order("sort_order").order("created_at"),
        sb().from("print_jobs").select("id, printer_id, job_type, status, error_message, created_at, printed_at").gte("created_at", since24).order("created_at", { ascending: false }).limit(800),
        sb().from("device_outages").select("device, label, offline_from, online_at").gte("online_at", since7).order("online_at", { ascending: false }).limit(300),
        sb().from("device_heartbeats").select("device, label, last_seen").order("last_seen", { ascending: false }),
        sb().from("employee_punches").select("profile_id, punched_at").neq("source", "excluded").gte("punched_at", since24).order("punched_at", { ascending: false }).limit(300),
        sb().from("restaurant_tables").select("table_number, sort_order").order("sort_order").order("table_number"),
        sb().from("table_occupancy").select("table_number, is_occupied"),
      ]);
      const val = (k) => { const r = (set.data || []).find((x) => x.key === k); return r ? r.value : null; };
      const D = {
        now: Date.now(),
        hb: val("print_bridge_heartbeat") ? new Date(val("print_bridge_heartbeat")).getTime() : 0,
        net: jparse(val("shop_network_status")),
        printers: (pr.data || []).filter((p) => p.enabled),
        jobs: jr.data || [],
        outages: out.error ? null : out.data || [],
        beats: hb.error ? null : hb.data || [],
        punches: pu.error ? [] : pu.data || [],
        tables: rt.error ? [] : rt.data || [],
        occ: oc.error ? [] : oc.data || [],
        failed: !!(pr.error || jr.error || set.error),
      };
      D.netAt = D.net && D.net.at ? new Date(D.net.at).getTime() : 0;
      D.netFresh = !!D.net && D.now - D.netAt < FRESH_MS;
      D.bridgeDown = !D.hb || D.now - D.hb > HB_STALE_MS;
      const last = D.punches[0];
      if (last) {
        const { data } = await sb().from("profiles").select("full_name").eq("id", last.profile_id).maybeSingle();
        D.lastPunch = { at: new Date(last.punched_at).getTime(), name: (data && data.full_name) || "موظف" };
      }
      return D;
    }

    // مقاطع الانقطاع خلال ٢٤ ساعة لجهاز (أو أكتر)، ومعاها الانقطاع الجاري إن وُجد
    function segsFor(D, match, ongoingFrom) {
      if (!D.outages) return null;
      const lo = D.now - DAY, segs = [];
      D.outages.filter((o) => match(o.device)).forEach((o) => { const a = new Date(o.offline_from).getTime(), b = new Date(o.online_at).getTime(); if (b > lo) segs.push({ a: Math.max(a, lo), b }); });
      if (ongoingFrom) segs.push({ a: Math.max(ongoingFrom, lo), b: D.now });
      return segs;
    }
    function lastOutage(D, match, ongoingFrom) {
      if (ongoingFrom) return "الآن منقطع من " + dur(ongoingFrom, D.now) + " (من " + fmt(ongoingFrom) + ")";
      if (!D.outages) return "سجل الانقطاعات غير مفعّل بعد";
      const o = D.outages.find((x) => match(x.device));
      if (!o) return "ما سُجّل انقطاع آخر ٧ أيام. ممتاز.";
      const a = new Date(o.offline_from).getTime(), b = new Date(o.online_at).getTime();
      return "آخر انقطاع " + ago(b) + ": " + dur(a, b) + " (من " + fmt(a) + ")";
    }
    const bars24 = (D, times) => { const v = new Array(24).fill(0); times.forEach((t) => { const k = Math.floor((t - (D.now - DAY)) / H); if (k >= 0 && k < 24) v[k]++; }); return v; };

    // حالة طابعة (نفس منطق ودجت حركة الطباعة) + فحص اتصال TCP الحقيقي من برنامج الطباعة
    function printerState(D, p) {
      if (D.bridgeDown) return { st: "off", pending: 0, why: "برنامج الطباعة متوقف" };
      const mine = D.jobs.filter((j) => j.printer_id === p.id);
      const pend = mine.filter((j) => j.status === "pending");
      const stuck = pend.some((j) => D.now - new Date(j.created_at).getTime() > 60000);
      const lastErr = Math.max(0, ...mine.filter((j) => j.status === "error" && j.job_type !== "test" && D.now - new Date(j.created_at).getTime() < 600000).map((j) => new Date(j.created_at).getTime()));
      const lastOk = Math.max(0, ...mine.filter((j) => j.status === "printed" && j.printed_at).map((j) => new Date(j.printed_at).getTime()));
      const probe = D.netFresh && (D.net.devices || []).find((x) => x.id === p.id);
      if (probe && !probe.ok) return { st: "off", pending: pend.length, lastOk, why: "ما بترد على الشبكة (افحص الكهربا والكيبل)" };
      if (stuck) return { st: "off", pending: pend.length, lastOk, why: "مهمة عالقة من أكتر من دقيقة" };
      if (lastErr && lastErr > lastOk) return { st: "off", pending: pend.length, lastOk, why: "آخر طباعة فشلت" };
      if (pend.length) return { st: "busy", pending: pend.length, lastOk, why: "عم تطبع " + pend.length };
      return { st: "ok", pending: 0, lastOk, why: "شغّالة" };
    }
    const NOT_YET = "لسا ما وصل قياس: حدّث برنامج الطباعة بكمبيوتر المحل (update.bat) وأعد تشغيله";
    function staleNote(D) { return D.net ? "برنامج الطباعة متوقف، آخر قياس " + ago(D.netAt) : NOT_YET; }

    // ───────── حساب التايلات ─────────
    const TILES = [
      { id: "print", title: "الطابعات", t: ["#f0731a", "#e0367a"], calc(D) {
        const ps = D.printers.map((p) => Object.assign({ name: p.name }, printerState(D, p)));
        const offN = ps.filter((p) => p.st === "off").length;
        const s = !ps.length ? "na" : offN === ps.length ? "off" : offN ? "warn" : "ok";
        const done = D.jobs.filter((j) => j.status === "printed" && j.job_type !== "test");
        const pend = ps.reduce((a, p) => a + p.pending, 0);
        const lastErr = D.jobs.find((j) => j.status === "error" && j.job_type !== "test");
        return {
          s, label: !ps.length ? "ما في طابعات" : offN === ps.length ? "كلها متوقفة" : offN ? offN + " متوقفة" : "كلها شغّالة",
          kpis: [["طُبع آخر ٢٤ س", done.length], ["بالدور", pend]],
          rows: ps.slice(0, 6).map((p) => [p.name, p.why + (p.lastOk ? " · " + ago(p.lastOk) : ""), p.st === "off" ? "bad" : p.st === "busy" ? "warn" : "ok"]).concat(lastErr ? [["آخر فشل", ago(new Date(lastErr.created_at).getTime()), "warn"]] : []),
          tl: { bars: bars24(D, done.map((j) => new Date(j.printed_at || j.created_at).getTime())), unit: "طباعة بالساعة" },
          last: ps.length ? "الحالة من مهام الطباعة الفعلية وفحص اتصال كل طابعة بالشبكة." : "ضيف طابعات من الإعدادات.",
          sig: "p" + ps.map((p) => p.name + p.st).join("|"), art: () => sceneP(ps),
        };
      } },
      { id: "router", title: "الراوتر", t: ["#0b86c9", "#4254e8"], calc(D) {
        const n = D.net, fresh = D.netFresh;
        const tab = D.beats && D.beats[0];
        const tabOk = tab && D.now - new Date(tab.last_seen).getTime() < 150000;
        const bars = (ms) => (ms == null ? 0 : ms < 8 ? 4 : ms < 25 ? 3 : ms < 80 ? 2 : 1);
        const devs = n ? (n.devices || []).map((d) => ({ name: d.name, ok: d.ok, ms: d.ms, bars: bars(d.ms) })) : [];
        if (tab) devs.push({ name: "التابلت", ok: !!tabOk, bars: null });
        const match = (d) => d === "net:router", ongoing = fresh && n.router && !n.router.ok ? chanSince(D, "net:router") : 0;
        const base = { kpis: null, tl: { segs: segsFor(D, match, ongoing) } };
        if (!n || !fresh) return Object.assign(base, { s: "na", label: "غير متوفر", kpis: [["زمن الرد", "—"], ["أجهزة", "—"]], rows: [["القياس", staleNote(D), "warn"], ["الراوتر", (n && n.router && n.router.ip) || "—"]], last: lastOutage(D, match, 0), sig: "r-na", art: () => sceneR([], "—") });
        const up = devs.filter((d) => d.ok).length, bad = devs.length - up, ms = n.router.ms;
        const s = !n.router.ok ? "off" : bad || (ms != null && ms > 150) ? "warn" : "ok";
        return Object.assign(base, {
          s, label: !n.router.ok ? "ما بيرد" : bad ? bad + " جهاز مفصول" : "شغّال",
          kpis: [["زمن الرد ms", ms == null ? "—" : ms], ["أجهزة شغّالة", up + "/" + devs.length]],
          rows: [["عنوان الراوتر", n.router.ip], ["زمن الرد", n.router.ok ? ms + " ms" : "ما رد", n.router.ok ? "ok" : "bad"]].concat(devs.slice(0, 4).map((d) => [d.name, d.ok ? (d.ms != null ? d.ms + " ms" : "متصل") : "مفصول", d.ok ? "ok" : "bad"])),
          last: lastOutage(D, match, ongoing), sig: "r" + (n.router.ok ? 1 : 0) + devs.map((d) => d.name + d.bars + d.ok).join("|"), art: () => sceneR(devs, n.router.ip),
        });
      } },
      { id: "net", title: "الإنترنت", t: ["#7a46e6", "#e0367a"], calc(D) {
        const n = D.net, match = (d) => d === "net:internet";
        if (!n || !D.netFresh) return { s: "na", label: "غير متوفر", kpis: [["زمن الرد ms", "—"], ["فقد %", "—"]], rows: [["القياس", staleNote(D), "warn"]], tl: { segs: segsFor(D, match, 0) }, last: lastOutage(D, match, 0), sig: "n-na", art: () => sceneN({ series: [], chips: [["سوبابيس", "—", 0], ["كلاودفلير", "—", 0], ["DNS", "—", 0]], big: "—", sub1: "", sub2: "" }) };
        const i = n.internet, ser = (i.series || []).slice(-40), okv = ser.filter((x) => x != null);
        const loss = ser.length ? Math.round((100 * (ser.length - okv.length)) / ser.length) : 0;
        const avg = okv.length ? okv.reduce((a, b) => a + b, 0) / okv.length : 0;
        const jit = okv.length > 1 ? Math.round(okv.slice(1).reduce((a, v, k) => a + Math.abs(v - okv[k]), 0) / (okv.length - 1)) : 0;
        const s = !i.ok ? "off" : i.supabase_ms == null || loss >= 10 || (i.supabase_ms || 0) > 1500 ? "warn" : "ok";
        const ongoing = !i.ok ? chanSince(D, "net:internet") : 0;
        const f = (v) => (v == null ? "ما ردّ" : v + " ms");
        return {
          s, label: !i.ok ? "مقطوع" : i.supabase_ms == null ? "سوبابيس ما ردّ" : loss >= 10 ? "متقطّع" : "شغّال",
          kpis: [["زمن الرد ms", i.supabase_ms == null ? "—" : i.supabase_ms], ["فقد %", loss]],
          rows: [["سوبابيس (القاعدة)", f(i.supabase_ms), i.supabase_ms == null ? "bad" : "ok"], ["كلاودفلير", f(i.cloudflare_ms), i.cloudflare_ms == null ? "bad" : "ok"], ["فحص الأسماء DNS", f(i.dns_ms), i.dns_ms == null ? "warn" : "ok"], ["تذبذب", "±" + jit + " ms"], ["فقد الحزم (١٠ دقايق)", loss + "%", loss >= 10 ? "warn" : "ok"], ["متوسط", Math.round(avg) + " ms"]],
          tl: { segs: segsFor(D, match, ongoing) }, last: lastOutage(D, match, ongoing),
          sig: "n" + ser.join(",") + i.ok, art: () => sceneN({ series: ser, big: i.supabase_ms == null ? "—" : i.supabase_ms + "ms", sub1: "تذبذب ±" + jit, sub2: "فقد " + loss + "%", chips: [["سوبابيس", i.supabase_ms == null ? "×" : i.supabase_ms + "ms", i.supabase_ms != null], ["كلاودفلير", i.cloudflare_ms == null ? "×" : i.cloudflare_ms + "ms", i.cloudflare_ms != null], ["DNS", i.dns_ms == null ? "×" : i.dns_ms + "ms", i.dns_ms != null]] }),
        };
      } },
      { id: "local", title: "سيرفر المحل", t: ["#4254e8", "#5b47e6"], calc(D) {
        const n = D.net, match = (d) => d === "local-server";
        if (!n || !D.netFresh) return { s: "na", label: "غير متوفر", kpis: [["مهام بالدور", "—"], ["زمن الرد ms", "—"]], rows: [["القياس", staleNote(D), "warn"]], tl: { segs: segsFor(D, match, 0) }, last: lastOutage(D, match, 0), sig: "l-na", art: () => sceneL({ chips: [0, 1, 2, 3].map((k) => ({ name: ["الكاشير", "المطبخ", "الطابعات", "السحابة"][k], fill: "#fff", ink: "#25223a" })) }) };
        const l = n.local, ongoing = !l.ok ? chanSince(D, "local-server") : 0;
        const s = !l.ok ? "off" : !l.online || l.print_pending > 0 ? "warn" : "ok";
        const W = { fill: "#fff", ink: "#25223a" }, R = { fill: "#ff8a90", ink: "#3a0a0e" }, Y = { fill: "#ffe9a8", ink: "#3a2300" };
        const chips = [Object.assign({ name: "الكاشير" }, l.ok ? W : R), Object.assign({ name: "المطبخ" }, l.ok ? W : R), Object.assign({ name: "الطابعات" }, !l.ok ? R : l.print_pending ? Y : W), Object.assign({ name: "السحابة" }, !l.ok ? R : l.online ? W : R)];
        return {
          s, label: !l.ok ? "ما ردّ" : !l.online ? "بدون إنترنت" : l.print_pending ? "شغّال، طباعة بالدور" : "شغّال",
          kpis: [["مهام بالدور", l.print_pending], ["زمن الرد ms", l.ms == null ? "—" : l.ms]],
          rows: [["السيرفر", l.ok ? "رد" : "ما رد", l.ok ? "ok" : "bad"], ["المزامنة مع السحابة", l.online ? "متزامن" : "منقطع (وضع الطوارئ)", l.online ? "ok" : "warn"], ["طباعة محلية بالدور", String(l.print_pending), l.print_pending ? "warn" : "ok"], ["زمن الرد", l.ms == null ? "—" : l.ms + " ms"], ["آخر قياس", ago(D.netAt)]],
          tl: { segs: segsFor(D, match, ongoing) }, last: lastOutage(D, match, ongoing),
          sig: "l" + l.ok + l.online + l.print_pending, art: () => sceneL({ chips }),
        };
      } },
      { id: "bridge", title: "جسر الطباعة", t: ["#e0367a", "#7a46e6"], calc(D) {
        const match = (d) => d === "print-bridge", age = D.hb ? Math.round((D.now - D.hb) / 1000) : null;
        const ps = D.printers.map((p) => Object.assign({ name: p.name }, printerState(D, p)));
        const pend = D.jobs.filter((j) => j.status === "pending"), stuck = pend.filter((j) => D.now - new Date(j.created_at).getTime() > 60000).length;
        const errJobs = D.jobs.filter((j) => j.status === "error" && j.job_type !== "test" && D.now - new Date(j.created_at).getTime() < 3 * H), errs = errJobs.length;
        const JT = { kitchen: "تذكرة مطبخ", receipt: "فاتورة", bar: "تذكرة بار" };
        const pname = (j) => { const p = D.printers.find((x) => x.id === j.printer_id); return p ? p.name : "طابعة غير معروفة"; };
        const failRows = errJobs.slice(0, 3).map((j) => [pname(j) + " · " + (JT[j.job_type] || j.job_type || "طباعة") + " · " + hhmm(new Date(j.created_at).getTime()), short(j.error_message || "سبب غير معروف", 60), "bad"]);
        const failNames = [...new Set(errJobs.map(pname))].join("، ");
        const done = D.jobs.filter((j) => j.status === "printed" && j.job_type !== "test").length;
        const s = D.bridgeDown ? "off" : stuck || errs ? "warn" : "ok";
        const ongoing = D.bridgeDown && D.hb ? D.hb : 0;
        const lanes = ps.map((p) => ({ name: p.name, st: D.bridgeDown ? "off" : p.st }));
        return {
          s, label: D.bridgeDown ? "متوقف" : stuck ? "في عالق" : errs ? "فشل: " + short(failNames, 22) : "شغّال",
          kpis: [["نبض الجسر ث", age == null ? "—" : age], ["مهام عالقة", stuck]],
          rows: [["آخر نبض", D.hb ? ago(D.hb) : "ما وصل نبض", D.bridgeDown ? "bad" : "ok"], ["مهام بالدور", String(pend.length), pend.length ? "warn" : "ok"], ["عالقة (+دقيقة)", String(stuck), stuck ? "bad" : "ok"], ["فشل آخر ٣ ساعات", String(errs), errs ? "warn" : "ok"]].concat(failRows, [["طُبع آخر ٢٤ س", String(done)], ["يفحص كل", "٤ ثواني"]]),
          tl: { segs: segsFor(D, match, ongoing) }, last: lastOutage(D, match, ongoing),
          sig: "b" + errs + "|" + lanes.map((p) => p.name + p.st).join("|"), art: () => sceneB(lanes),
        };
      } },
      { id: "att", title: "جسر البصمة", t: ["#0f9d83", "#0b86c9"], calc(D) {
        const lp = D.lastPunch, hrs = lp ? (D.now - lp.at) / H : null;
        const who = new Set(D.punches.map((p) => p.profile_id)).size;
        const s = !lp ? "na" : hrs > 36 ? "warn" : "ok";
        const min = new Date(D.now).getMinutes() + ":" + new Date(D.now).getHours();
        return {
          s, label: !lp ? "ما في بصمات" : hrs > 36 ? "من زمان ما إجت بصمة" : "شغّال",
          kpis: [["بصمات ٢٤ س", D.punches.length], ["آخر بصمة", lp ? (hrs < 1 ? Math.max(1, Math.round(hrs * 60)) + " د" : hrs < 24 ? Math.round(hrs) + " س" : Math.round(hrs / 24) + " يوم") : "—"]],
          rows: [["آخر بصمة", lp ? lp.name + " · " + hhmm(lp.at) : "—"], ["قبل", lp ? ago(lp.at) : "—"], ["بصمات آخر ٢٤ س", String(D.punches.length)], ["موظفين بصّموا", String(who)], ["طريقة الفحص", "من آخر بصمة (ما في نبض مباشر)", "warn"]],
          tl: { bars: bars24(D, D.punches.map((p) => new Date(p.punched_at).getTime())), unit: "بصمات بالساعة" },
          last: "البصمة بتنسجّل وقت الدوام بس، فسكوت ساعات ممكن يكون عادي.",
          sig: "a" + min + (lp ? lp.at : 0) + who, art: () => sceneA({ last: lp, people: who }),
        };
      } },
      { id: "tablet", title: "تابلت الوايتر", t: ["#e0367a", "#f0731a"], calc(D) {
        const match = (d) => !/^net:|^local-server$|^print-bridge$/.test(d);
        const occMap = {}; D.occ.forEach((o) => (occMap[o.table_number] = o.is_occupied));
        const tables = D.tables.map((t) => ({ no: t.table_number, occ: !!occMap[t.table_number] }));
        const occN = tables.filter((t) => t.occ).length;
        const common = { tl: { segs: segsFor(D, match, 0) }, kpis: [["طاولات مشغولة", tables.length ? occN + "/" + tables.length : "—"], ["آخر ظهور", "—"]] };
        if (!D.beats) return Object.assign(common, { s: "na", label: "غير مفعّل", rows: [["النبض", "شغّل ملف schema-device-heartbeat.sql", "warn"]], last: "سجل الانقطاعات غير مفعّل بعد", sig: "t-na", art: () => sceneT({ tables }) });
        if (!D.beats.length) return Object.assign(common, { s: "na", label: "ما وصل نبض", rows: [["النبض", "افتح صفحة الوايتر على التابلت", "warn"]], last: lastOutage(D, match, 0), sig: "t-nb", art: () => sceneT({ tables }) });
        const b = D.beats[0], at = new Date(b.last_seen).getTime(), age = (D.now - at) / 1000;
        const s = age < 150 ? "ok" : age < 600 ? "warn" : "off";
        const ongoing = age >= 150 ? at : 0;
        common.tl = { segs: segsFor(D, match, ongoing) };
        return Object.assign(common, {
          s, label: s === "ok" ? "متصل" : s === "warn" ? "انقطع من شوي" : "أوفلاين",
          kpis: [["طاولات مشغولة", tables.length ? occN + "/" + tables.length : "—"], ["آخر ظهور", age < 60 ? Math.round(age) + " ث" : age < 3600 ? Math.round(age / 60) + " د" : Math.round(age / 3600) + " س"]],
          rows: [["الحساب", b.label || "التابلت"], ["آخر نبض", ago(at), s === "ok" ? "ok" : s === "warn" ? "warn" : "bad"], ["طاولات مشغولة", tables.length ? occN + " من " + tables.length : "ما في طاولات معرّفة"], ["النبض كل", "دقيقة"]],
          last: lastOutage(D, match, ongoing), sig: "t" + tables.map((t) => t.no + t.occ).join("|"), art: () => sceneT({ tables }),
        });
      } },
    ];
    // آخر وقت كان فيه القناة سليمة، لرسم الانقطاع الجاري (بنقدّره من آخر قياس سليم بسجل الانقطاعات أو من وقت أول فشل نعرفه)
    const downSince = {};
    function chanSince(D, key) { return downSince[key] || (downSince[key] = D.netAt || D.now); }

    // ───────── العرض ─────────
    const INNER = (t) => '<div class="mt-in">' +
      '<div class="mt-f"><div class="mt-hd"><h3>' + t.title + '</h3><i class="mt-led"></i></div><div class="mt-art"></div><div class="mt-ft"><div class="mt-kpis"></div><span class="mt-badge"></span></div></div>' +
      '<div class="mt-b"><div class="mt-hd"><h3>' + t.title + '</h3><span class="mt-badge"></span></div><div class="mt-rows"></div><div class="mt-tlbox"></div><div class="mt-last"></div><div class="mt-hint">اضغط للرجوع</div></div></div>';
    if (o.adopt) {
      // تبنّي عناصر جاهزة بالصفحة (الرئيسية): نملّي داخلها بدل ما ننشئها
      TILES.forEach((t) => {
        const el = document.getElementById(P + t.id); if (!el) return;
        el.classList.add("mt"); el.dataset.s = "na"; el.setAttribute("role", "button"); el.tabIndex = 0; el.setAttribute("aria-pressed", "false");
        el.style.setProperty("--t1", t.t[0]); el.style.setProperty("--t2", t.t[1]); el.innerHTML = INNER(t);
      });
    } else {
      grid.innerHTML = TILES.map((t) => '<div class="mt" id="' + P + t.id + '" data-s="na" role="button" tabindex="0" aria-pressed="false" style="--t1:' + t.t[0] + ";--t2:" + t.t[1] + '">' + INNER(t) + "</div>").join("");
    }
    TILES.forEach((t) => {
      const el = document.getElementById(P + t.id);
      let tm; const flip = () => { if (o.canFlip && !o.canFlip()) return; const on = el.classList.toggle("flip"); el.setAttribute("aria-pressed", on); clearTimeout(tm); if (on) tm = setTimeout(() => { el.classList.remove("flip"); el.setAttribute("aria-pressed", "false"); }, 7000); };
      el.addEventListener("click", flip);
      el.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); flip(); } });
    });
    // عمق منظور القلب بيتناسب مع حجم كل تايل
    if (window.ResizeObserver) { const ro = new ResizeObserver((es) => es.forEach((e) => { const r = e.contentRect; e.target.style.setProperty("--pp", Math.round(Math.max(r.width, r.height) * 2.2) + "px"); })); TILES.forEach((t) => { const el = document.getElementById(P + t.id); if (el) ro.observe(el); }); }
    const sigs = {};
    const reduce = window.matchMedia && matchMedia("(prefers-reduced-motion:reduce)").matches;
    function tlHtml(tl, D) {
      if (tl.bars) {
        const mx = Math.max(1, ...tl.bars);
        return '<div class="mt-tlh"><span>آخر ٢٤ ساعة</span><span>' + tl.unit + '</span></div><div class="mt-bars">' + tl.bars.map((v) => '<i style="height:' + Math.max(5, Math.round((v / mx) * 100)) + '%" title="' + v + '"></i>').join("") + '</div><div class="mt-axis"><span>قبل ٢٤ س</span><span>الآن</span></div>';
      }
      if (!tl.segs) return '<div class="mt-tlh"><span>آخر ٢٤ ساعة</span></div><div class="mt-tl na"></div><div class="mt-axis"><span>قبل ٢٤ س</span><span>الآن</span></div>';
      const lo = D.now - DAY;
      return '<div class="mt-tlh"><span>آخر ٢٤ ساعة (الأحمر = انقطاع)</span><span>' + (tl.segs.length ? tl.segs.length + " انقطاع" : "بدون انقطاع") + '</span></div><div class="mt-tl">' +
        tl.segs.map((g) => '<i style="left:' + (((g.a - lo) / DAY) * 100).toFixed(2) + "%;width:" + Math.max(0.5, ((g.b - g.a) / DAY) * 100).toFixed(2) + '%"></i>').join("") + '</div><div class="mt-axis"><span>قبل ٢٤ س</span><span>الآن</span></div>';
    }
    function paintTile(t, D) {
      let r;
      try { r = t.calc(D); } catch (e) { r = { s: "na", label: "غير معروف", kpis: [], rows: [["خطأ", "تعذّر الحساب", "warn"]], tl: {}, last: "", sig: "err", art: () => emptyScene("تعذّر العرض") }; }
      const el = document.getElementById(P + t.id);
      el.dataset.s = r.s;
      el.querySelectorAll(".mt-badge").forEach((b) => (b.textContent = r.label));
      el.querySelector(".mt-kpis").innerHTML = (r.kpis || []).map((k) => '<div class="mt-kpi"><b>' + esc(k[1]) + "</b><small>" + k[0] + "</small></div>").join("");
      el.querySelector(".mt-rows").innerHTML = (r.rows || []).map((x) => '<div class="r"><span>' + esc(x[0]) + "</span><b" + (x[2] ? ' class="tn-' + x[2] + '"' : "") + ">" + (/^[\d±+]/.test(String(x[1])) ? '<bdi dir="ltr">' + esc(x[1]) + "</bdi>" : esc(x[1])) + "</b></div>").join("");
      el.querySelector(".mt-tlbox").innerHTML = tlHtml(r.tl || {}, D);
      el.querySelector(".mt-last").textContent = r.last || "";
      if (sigs[t.id] !== r.sig) { sigs[t.id] = r.sig; el.querySelector(".mt-art").innerHTML = r.art(); }
      const sv = el.querySelector(".mt-art svg");
      if (sv && sv.pauseAnimations) { (r.s === "off" || r.s === "na" || reduce) ? sv.pauseAnimations() : sv.unpauseAnimations(); }
      return r.s;
    }
    async function refresh() {
      let D;
      try { D = await gather(); } catch (e) { if (o.err) { o.err.textContent = "تعذّر الوصول لقاعدة البيانات"; o.err.style.display = "block"; } return; }
      if (o.err) { o.err.style.display = D.failed ? "block" : "none"; if (D.failed) o.err.textContent = "بعض البيانات ما انقرأت، جاري إعادة المحاولة"; }
      Object.keys(downSince).forEach((k) => { if (!D.net || !D.netFresh || (k === "net:router" && D.net.router.ok) || (k === "net:internet" && D.net.internet.ok) || (k === "local-server" && D.net.local.ok)) delete downSince[k]; });
      const res = TILES.map((t) => paintTile(t, D));
      const bad = res.filter((s) => s === "off").length, warn = res.filter((s) => s === "warn").length;
      const sum = o.sum;
      if (sum) {
      if (bad) { sum.dataset.s = "bad"; sum.innerHTML = olvIcon("warning") + " في " + bad + " نظام متوقف، اقلب التايلات الحمرا وشوف السبب"; }
      else if (warn) { sum.dataset.s = "warn"; sum.innerHTML = olvIcon("warning") + " الأنظمة شغّالة بس في " + warn + " بدها انتباه"; }
      else { sum.dataset.s = "ok"; sum.innerHTML = olvIcon("check") + " كل الأنظمة شغّالة تمام"; }
      }
      renderOutages(D);
    }
    const NAMES = { "net:router": "الراوتر", "net:internet": "الإنترنت", "local-server": "سيرفر المحل", "print-bridge": "جسر الطباعة" };
    function renderOutages(D) {
      const box = o.outages;
      if (!box) return;
      if (!D.outages) { box.innerHTML = '<div class="empty">السجل غير مفعّل بعد.</div>'; return; }
      if (!D.outages.length) { box.innerHTML = '<div class="empty">ما سُجّل أي انقطاع آخر ٧ أيام. ممتاز.</div>'; return; }
      box.innerHTML = D.outages.slice(0, 15).map((o) => {
        const a = new Date(o.offline_from).getTime(), b = new Date(o.online_at).getTime();
        return '<div class="row"><b>' + esc(NAMES[o.device] || o.label || "التابلت") + '</b><span class="dur">' + dur(a, b) + "</span><small>انقطع " + fmt(a) + " ورجع " + fmt(b) + "</small></div>";
      }).join("");
    }
    refresh();
    const iv = setInterval(refresh, 10000);
    return { refresh, stop() { clearInterval(iv); } };
  }
  return { mount, titles: [["print", "الطابعات"], ["router", "الراوتر"], ["net", "الإنترنت"], ["local", "سيرفر المحل"], ["bridge", "جسر الطباعة"], ["att", "جسر البصمة"], ["tablet", "تابلت الوايتر"]] };
})();
