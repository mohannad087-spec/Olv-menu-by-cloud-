// ودجت «الأوردرات بتطير للطابعات»: لوحة حيّة بتعرض كل طابعة بلمبتها (شغّالة / عم تطبع / مفصولة)
// وكل مهمة طباعة جديدة بتطير من «الكاشير والمنيو» لطابعتها. الحالة من جدول printers وprint_jobs
// ونبض برنامج الطباعة، وبتتحدث كل ٤ ثواني. للقراءة بس، ما بتغيّر أي إعداد.
const OlvPrinterFlow = (function () {
  const POLL_MS = 4000;
  const HEARTBEAT_STALE_MS = 120000;
  const STUCK_PENDING_MS = 60000;
  const ERROR_WINDOW_MS = 10 * 60000;

  const CSS = `
  .pf{position:relative;border-radius:20px;overflow:hidden;background:#1a1838;color:#fff;direction:ltr}
  .pf svg{position:absolute;inset:0;width:100%;height:100%;pointer-events:none}
  .pf .pf-path{fill:none;stroke:rgba(255,255,255,.2);stroke-width:2;stroke-dasharray:4 6;animation:pfdash 1.5s linear infinite}
  @keyframes pfdash{to{stroke-dashoffset:-20}}
  .pf-src{position:absolute;right:12px;top:50%;transform:translateY(-50%);background:linear-gradient(150deg,#7a46e6,#4254e8);border-radius:16px;padding:12px 10px;font-weight:800;font-size:13px;line-height:1.5;text-align:center;direction:rtl;box-shadow:0 0 24px rgba(122,70,230,.6)}
  .pf-dst{--c:#0f9d83;position:absolute;left:10px;width:min(190px,46%);transform:translateY(-50%);background:#fff;color:#25223a;border-radius:14px;padding:8px 10px;display:flex;align-items:center;gap:8px;font-weight:800;font-size:13.5px;border:2px solid var(--c);box-shadow:0 0 18px color-mix(in srgb,var(--c) 55%,transparent);direction:rtl}
  .pf-dst[data-s="busy"]{--c:#e8920b}.pf-dst[data-s="off"]{--c:#e0363e}
  .pf-dst i{flex:none;width:10px;height:10px;border-radius:50%;background:var(--c);box-shadow:0 0 8px var(--c)}
  .pf-dst[data-s="busy"] i{animation:pfbeat .9s ease-in-out infinite}
  .pf-dst .nm{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .pf-dst .tx{display:block;font-size:11px;font-weight:700;color:var(--c)}
  .pf-dst em{margin-inline-start:auto;font-style:normal;color:var(--c);font-variant-numeric:tabular-nums}
  .pf-dst.hit{animation:pfhit .5s}
  @keyframes pfhit{40%{transform:translateY(-50%) scale(1.1)}}
  @keyframes pfbeat{50%{transform:scale(1.6)}}
  .pf-pk{position:absolute;left:0;top:0;width:14px;height:14px;border-radius:4px;background:#fff;box-shadow:0 0 14px #fff;will-change:transform}
  .pf-empty{padding:40px 16px;text-align:center;direction:rtl;font-size:14px;opacity:.85}
  .pf-bridge{position:absolute;top:8px;right:12px;left:12px;direction:rtl;font-size:12px;font-weight:700;color:#ff8a90;display:none}
  .pf.bridge-down .pf-bridge{display:block}
  @media (prefers-reduced-motion:reduce){.pf *{animation:none!important}}
  `;

  function injectCss() {
    if (document.getElementById("pf-css")) return;
    const st = document.createElement("style");
    st.id = "pf-css";
    st.textContent = CSS;
    document.head.appendChild(st);
  }

  // حالة طابعة من مهامها الأخيرة: off = مفصولة/فاشلة، busy = فيها مهام بالدور، ok = شغّالة
  function stateOf(printer, jobs, bridgeDown, now) {
    if (!printer.enabled || bridgeDown) return { s: "off", pending: 0 };
    const mine = jobs.filter((j) => j.printer_id === printer.id);
    const pending = mine.filter((j) => j.status === "pending");
    const stuck = pending.some((j) => now - new Date(j.created_at).getTime() > STUCK_PENDING_MS);
    const lastErr = mine
      .filter((j) => j.status === "error" && j.job_type !== "test" && now - new Date(j.created_at).getTime() < ERROR_WINDOW_MS)
      .map((j) => new Date(j.created_at).getTime()).sort().pop() || 0;
    const lastOk = mine
      .filter((j) => j.status === "printed" && j.printed_at)
      .map((j) => new Date(j.printed_at).getTime()).sort().pop() || 0;
    if (stuck || (lastErr && lastErr > lastOk)) return { s: "off", pending: pending.length };
    if (pending.length) return { s: "busy", pending: pending.length };
    return { s: "ok", pending: 0 };
  }

  function mount(root, sb) {
    injectCss();
    root.classList.add("pf");
    root.style.minHeight = "220px";
    const NS = "http://www.w3.org/2000/svg";
    let printers = [];
    let nodes = {};
    let paths = {};
    let counts = {};
    let seen = null; // أحدث وقت مهمة شفناها، للي بعده بنطيّر طرد
    let svg, timer;
    const reduce = window.matchMedia && matchMedia("(prefers-reduced-motion:reduce)").matches;

    function build() {
      root.innerHTML = "";
      if (!printers.length) {
        root.style.height = "auto";
        root.innerHTML = '<div class="pf-empty">ما في طابعات معرّفة بعد.</div>';
        return;
      }
      const h = Math.max(220, printers.length * 66 + 40);
      root.style.height = h + "px";
      const w = root.clientWidth || 320;
      svg = document.createElementNS(NS, "svg");
      svg.setAttribute("viewBox", `0 0 ${w} ${h}`);
      root.appendChild(svg);
      const bridge = document.createElement("div");
      bridge.className = "pf-bridge";
      bridge.textContent = "برنامج الطباعة متوقف";
      root.appendChild(bridge);
      const src = document.createElement("div");
      src.className = "pf-src";
      src.innerHTML = "الكاشير<br>والمنيو";
      root.appendChild(src);
      nodes = {}; paths = {};
      const x0 = w - 84;
      const x1 = Math.min(200, w * 0.48) + 6;
      printers.forEach((p, i) => {
        const y = (h * (i + 1)) / (printers.length + 1);
        const pa = document.createElementNS(NS, "path");
        pa.setAttribute("class", "pf-path");
        const mid = (x0 + x1) / 2;
        pa.setAttribute("d", `M${x0} ${h / 2} C ${mid} ${h / 2}, ${mid} ${y}, ${x1} ${y}`);
        svg.appendChild(pa);
        paths[p.id] = pa;
        const d = document.createElement("div");
        d.className = "pf-dst";
        d.dataset.s = "ok";
        d.style.top = y + "px";
        d.innerHTML = '<i></i><span class="nm"></span><em></em>';
        d.querySelector(".nm").textContent = p.name;
        root.appendChild(d);
        nodes[p.id] = d;
      });
    }

    function paint(states) {
      printers.forEach((p) => {
        const d = nodes[p.id]; if (!d) return;
        const st = states[p.id] || { s: "ok", pending: 0 };
        d.dataset.s = st.s;
        const label = st.s === "off" ? "مفصولة" : st.s === "busy" ? "عم تطبع" : "شغّالة";
        d.querySelector(".nm").innerHTML = "";
        const nm = d.querySelector(".nm");
        nm.textContent = p.name;
        const tx = document.createElement("span");
        tx.className = "tx";
        tx.textContent = label;
        nm.appendChild(tx);
        d.querySelector("em").textContent = st.s === "busy" ? st.pending : (counts[p.id] || 0);
      });
    }

    function fly(printerId, off) {
      if (reduce) return;
      const pa = paths[printerId]; if (!pa) return;
      const len = pa.getTotalLength();
      const el = document.createElement("div");
      el.className = "pf-pk";
      root.appendChild(el);
      let t0 = null;
      const dur = 1300;
      function f(t) {
        if (t0 === null) t0 = t;
        const k = Math.min((t - t0) / dur, 1);
        const e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
        const u = off ? Math.sin(e * Math.PI) * 0.55 : e;
        const pt = pa.getPointAtLength(len * u);
        el.style.transform = `translate(${pt.x - 7}px,${pt.y - 7}px)`;
        el.style.background = off ? "#ff6b73" : "#fff";
        if (k < 1) { requestAnimationFrame(f); return; }
        el.remove();
        const d = nodes[printerId];
        if (d && !off) { d.classList.remove("hit"); void d.offsetWidth; d.classList.add("hit"); }
      }
      requestAnimationFrame(f);
    }

    async function tick() {
      try {
        const since = new Date(Date.now() - 24 * 3600000).toISOString();
        const [pr, jr, hr] = await Promise.all([
          sb.from("printers").select("id, name, enabled").order("sort_order").order("created_at"),
          sb.from("print_jobs").select("id, printer_id, job_type, status, created_at, printed_at").gte("created_at", since).order("created_at", { ascending: false }).limit(300),
          sb.from("app_settings").select("value").eq("key", "print_bridge_heartbeat").maybeSingle(),
        ]);
        if (pr.error || jr.error) return;
        const list = pr.data || [];
        if (list.map((p) => p.id + p.name).join() !== printers.map((p) => p.id + p.name).join()) {
          printers = list;
          build();
        }
        const jobs = jr.data || [];
        const now = Date.now();
        const hb = hr.data && hr.data.value ? new Date(hr.data.value).getTime() : 0;
        const bridgeDown = !hb || now - hb > HEARTBEAT_STALE_MS;
        root.classList.toggle("bridge-down", bridgeDown);
        counts = {};
        jobs.forEach((j) => { if (j.printer_id && j.status === "printed" && j.job_type !== "test") counts[j.printer_id] = (counts[j.printer_id] || 0) + 1; });
        const states = {};
        printers.forEach((p) => { states[p.id] = stateOf(p, jobs, bridgeDown, now); });
        // طرود جديدة: مهام ظهرت بعد آخر مرة
        const newest = jobs.length ? new Date(jobs[0].created_at).getTime() : 0;
        if (seen !== null) {
          jobs.filter((j) => new Date(j.created_at).getTime() > seen && j.printer_id && j.job_type !== "test")
            .slice(0, 6)
            .forEach((j, i) => setTimeout(() => fly(j.printer_id, states[j.printer_id] && states[j.printer_id].s === "off"), i * 250));
        }
        seen = Math.max(seen || 0, newest);
        paint(states);
      } catch (e) { /* ودجت عرض فقط، تجاهل أي فشل */ }
    }

    window.addEventListener("resize", () => { if (printers.length) { build(); tick(); } });
    tick();
    timer = setInterval(tick, POLL_MS);
    return { refresh: tick, stop: () => clearInterval(timer) };
  }

  return { mount };
})();
