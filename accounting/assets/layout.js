// مجموعة أيقونات SVG بسيطة (نمط خطوط، بدون إيموجي) تُستخدم بشريط
// التنقل وأماكن تانية بالبرنامج — كل أيقونة مسارات فقط، تُغلَّف بـ
// olvIcon() بعنصر svg موحّد (viewBox 24x24) حتى تاخد نفس المقاس واللون
// (currentColor) تلقائيًا أينما استُخدمت
const OLV_ICON_PATHS = {
  brand: '<path d="M12 3c3 2.5 6 5.8 6 10a6 6 0 01-12 0c0-4.2 3-7.5 6-10z"/><path d="M12 9v9"/><path d="M12 12c-1.5-1.2-3-1-4 0"/>',
  home: '<path d="M4 11L12 4l8 7"/><path d="M6 10v9a1 1 0 001 1h4v-6h2v6h4a1 1 0 001-1v-9"/>',
  bolt: '<path d="M13 3L5 14h6l-1 7 9-11h-6l1-7z"/>',
  receipt: '<path d="M6 3h12v18l-3-2-3 2-3-2-3 2V3z"/><path d="M9 8h6M9 12h6"/>',
  grid: '<rect x="3" y="3" width="8" height="8" rx="1.5"/><rect x="13" y="3" width="8" height="8" rx="1.5"/><rect x="3" y="13" width="8" height="8" rx="1.5"/><rect x="13" y="13" width="8" height="8" rx="1.5"/>',
  bell: '<path d="M18 8a6 6 0 10-12 0c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.7 21a2 2 0 01-3.4 0"/>',
  flame: '<path d="M12 2c1 4-3 5-3 9a3 3 0 006 0c0-1-1-2-1-3 2 1 3 3 3 5a5 5 0 11-10 0c0-5 3-7 5-11z"/>',
  coffee: '<path d="M4 9h13v6a4 4 0 01-4 4H8a4 4 0 01-4-4V9z"/><path d="M17 10h1.5a2.5 2.5 0 010 5H17"/><path d="M8 2.5v2M12 2.5v2"/>',
  box: '<path d="M21 8l-9-5-9 5 9 5 9-5z"/><path d="M3 8v8l9 5 9-5V8"/><path d="M12 13v8"/>',
  archive: '<rect x="3" y="4" width="18" height="4" rx="1"/><path d="M5 8v10a1 1 0 001 1h12a1 1 0 001-1V8"/><path d="M10 12h4"/>',
  cart: '<circle cx="9" cy="20" r="1.3"/><circle cx="17" cy="20" r="1.3"/><path d="M2 3h2l2.4 12.2a2 2 0 002 1.8h8.4a2 2 0 002-1.8L21 7H6"/><path d="M15 4v4M13 6h4"/>',
  minusCircle: '<circle cx="12" cy="12" r="9"/><path d="M7 12h10"/>',
  truck: '<rect x="1" y="7" width="13" height="9" rx="1"/><path d="M14 10h4l3 3v3h-7v-6z"/><circle cx="6" cy="18" r="1.6"/><circle cx="17" cy="18" r="1.6"/>',
  wallet: '<rect x="2" y="6" width="20" height="14" rx="2"/><path d="M16 12.5h3a.8.8 0 01.8.8v1.4a.8.8 0 01-.8.8h-3a1.5 1.5 0 010-3z"/><path d="M2 10h20"/>',
  barChart: '<path d="M6 20v-8M12 20V7M18 20v-5M3 20h18"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 00.3 1.9l.1.1a2 2 0 11-2.8 2.8l-.1-.1a1.7 1.7 0 00-1.9-.3 1.7 1.7 0 00-1 1.6V21a2 2 0 11-4 0v-.2a1.7 1.7 0 00-1-1.5 1.7 1.7 0 00-1.9.3l-.1.1a2 2 0 11-2.8-2.8l.1-.1a1.7 1.7 0 00.3-1.9 1.7 1.7 0 00-1.6-1H3a2 2 0 110-4h.2a1.7 1.7 0 001.5-1 1.7 1.7 0 00-.3-1.9l-.1-.1a2 2 0 112.8-2.8l.1.1a1.7 1.7 0 001.9.3H9a1.7 1.7 0 001-1.6V3a2 2 0 114 0v.2a1.7 1.7 0 001 1.6 1.7 1.7 0 001.9-.3l.1-.1a2 2 0 112.8 2.8l-.1.1a1.7 1.7 0 00-.3 1.9V9a1.7 1.7 0 001.6 1H21a2 2 0 110 4h-.2a1.7 1.7 0 00-1.6 1z"/>',
  sun: '<circle cx="12" cy="12" r="4.2"/><path d="M12 2.5v2.4M12 19v2.5M4.6 4.6l1.7 1.7M17.7 17.7l1.7 1.7M2.5 12h2.4M19 12h2.5M4.6 19.4l1.7-1.7M17.7 6.3l1.7-1.7"/>',
  moon: '<path d="M20 14.5A8.5 8.5 0 019.5 4a8.5 8.5 0 1010.5 10.5z"/>',
  moonAuto: '<circle cx="12" cy="12" r="8.5"/><path d="M12 3.5a8.5 8.5 0 000 17z" style="fill:currentColor;stroke:none"/>',
  externalLink: '<path d="M14 4h6v6"/><path d="M20 4L10 14"/><path d="M18 13v6a1 1 0 01-1 1H5a1 1 0 01-1-1V7a1 1 0 011-1h6"/>',
  logOut: '<path d="M9 21H5a1 1 0 01-1-1V4a1 1 0 011-1h4"/><path d="M16 17l5-5-5-5"/><path d="M21 12H9"/>',

  // ---- دفعة ثانية: أيقونات محتوى الصفحات (بدل الإيموجي) ----
  check: '<path d="M5 12.5l4.5 4.5L19 7"/>',
  checkCircle: '<circle cx="12" cy="12" r="9"/><path d="M8 12.5l2.6 2.6L16 9.5"/>',
  x: '<path d="M6 6l12 12M18 6L6 18"/>',
  note: '<path d="M5 3h11l3 3v15H5z"/><path d="M15 3v4h4"/><path d="M8.5 12h7M8.5 15.5h7"/>',
  dineIn: '<circle cx="12" cy="7" r="4"/><path d="M4 21c0-4 3.5-6.5 8-6.5s8 2.5 8 6.5"/>',
  mapPin: '<path d="M12 21s7-6.1 7-11.5A7 7 0 105 9.5C5 14.9 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.4"/>',
  banknote: '<rect x="2" y="6" width="20" height="12" rx="2"/><circle cx="12" cy="12" r="3"/><path d="M6 9v.01M18 15v.01"/>',
  creditCard: '<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M2 10h20"/><path d="M6 15h4"/>',
  download: '<path d="M12 3v12"/><path d="M7 11l5 5 5-5"/><path d="M5 20h14"/>',
  share: '<circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="M8.6 13.5l6.8 4"/><path d="M15.4 6.5l-6.8 4"/>',
  warning: '<path d="M12 3.5L22 20H2L12 3.5z"/><path d="M12 10v4.5M12 17.2v.01" style="stroke-linecap:round"/>',
  link: '<path d="M9 15l6-6"/><path d="M11 6l1-1a4 4 0 115.6 5.6l-1 1"/><path d="M13 18l-1 1A4 4 0 016.4 13.4l1-1"/>',
  phone: '<path d="M6.5 3.5h3l1.5 4-2 1.5a12 12 0 006 6l1.5-2 4 1.5v3a2 2 0 01-2.2 2A17 17 0 014.5 5.7a2 2 0 012-2.2z"/>',
  message: '<path d="M7.9 20A9 9 0 104 16.1L2 22z"/>',
  refresh: '<path d="M4 12a8 8 0 0113.7-5.7L20 8"/><path d="M20 4v4h-4"/><path d="M20 12a8 8 0 01-13.7 5.7L4 16"/><path d="M4 20v-4h4"/>',
  trash: '<path d="M4 7h16"/><path d="M9 7V4h6v3"/><path d="M6 7l1 13h10l1-13"/><path d="M10 11v6M14 11v6"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-4.3-4.3"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  camera: '<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>',
  person: '<circle cx="12" cy="8" r="4"/><path d="M4 20c0-4 3.6-6.5 8-6.5s8 2.5 8 6.5"/>',
  undo: '<path d="M7 8H3V4"/><path d="M3.5 13a8.5 8.5 0 1 0 2.4-8.4L3 8"/>',
  printer: '<path d="M6 8V3h12v5"/><rect x="4" y="8" width="16" height="8" rx="1.5"/><path d="M6 16v5h12v-5"/>',
  snowflake: '<path d="M12 2v20M4.5 6.5l15 11M19.5 6.5l-15 11"/>',
  star: '<path d="M12 2.5l3 6.5 7 .8-5.2 4.8 1.4 7-6.2-3.6-6.2 3.6 1.4-7L2 9.8l7-.8z"/>',
  clipboard: '<rect x="5" y="4" width="14" height="17" rx="2"/><rect x="8.5" y="2.5" width="7" height="3.5" rx="1"/><path d="M8.5 11h7M8.5 14.5h7"/>',
  tag: '<path d="M11.5 3H4v7.5L14 20.5 21 13.5 11.5 3z"/><circle cx="8" cy="7.5" r="1.3" style="fill:currentColor;stroke:none"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.5 2"/>',
  hourglass: '<path d="M6 3h12M6 21h12"/><path d="M7 3c0 4.5 3 6 5 7-2 1-5 2.5-5 7M17 3c0 4.5-3 6-5 7 2 1 5 2.5 5 7"/>',
  calendar: '<rect x="3.5" y="5" width="17" height="15.5" rx="2"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
  people: '<circle cx="9" cy="8" r="3.2"/><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6"/><path d="M16 5.2a3.2 3.2 0 010 6.1M17.5 14.3c2 .8 3.5 2.9 3.5 5.7"/>',
  sparkle: '<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/><path d="M19 16l.7 1.8 1.8.7-1.8.7L19 21l-.7-1.8-1.8-.7 1.8-.7z"/>',
  chevronDown: '<path d="M6 9l6 6 6-6"/>',
  maximize: '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>',
  minimize: '<path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5"/>',
  chevronUp: '<path d="M6 15l6-6 6 6"/>',

  // ---- أيقونات تصنيفات المنيو (بدل الإيموجي الملوّن بتبويبات بيع سريع) ----
  burger: '<path d="M4 10a8 8 0 0116 0z"/><path d="M3 13h18"/><path d="M4 16h16a1 1 0 01-1 3H5a1 1 0 01-1-3z"/>',
  fries: '<path d="M7 21L6 10h12l-1 11z"/><path d="M9 10V5M12 10V4M15 10V5"/>',
  salad: '<path d="M3 12a9 9 0 0018 0z"/><path d="M12 12V6"/><path d="M12 6c2-1 3-3 2-5-2 1-3 3-2 5z"/>',
  cup: '<path d="M6 3h12l-1.4 15.2A2 2 0 0114.6 20H9.4a2 2 0 01-2-1.8L6 3z"/><path d="M5 3h14"/>',
  iceCream: '<circle cx="12" cy="8" r="4.2"/><path d="M8.3 10.2L12 21l3.7-10.8"/>',
  donut: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="3"/>',
  cake: '<path d="M4 20h16"/><path d="M5 20v-6a2 2 0 012-2h10a2 2 0 012 2v6"/><path d="M9 12V9M12 12V7M15 12V9"/><circle cx="12" cy="5" r="1" style="fill:currentColor;stroke:none"/>',
  shisha: '<path d="M8.5 7h7l-1.2 3h-4.6z"/><path d="M12 10v5.5"/><path d="M7 21c0-3.5 2.2-5.5 5-5.5s5 2 5 5.5"/>',
  dish: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4.3"/>',
};


// ---- مساعدات الحركة (انظر "حركة الواجهة" بـtheme.css) ----
// إغلاق نافذة بحركة خروج قصيرة (140ms) بدل ما تختفي فجأة؛ آمن لو انندهت مرتين
function olvDismiss(el, ms) {
  if (!el || el.__olvClosing) return;
  el.__olvClosing = true;
  el.classList.add("closing");
  setTimeout(() => el.remove(), ms || 140);
}
// عناصر جديدة بالقوائم (صف مصروف جديد، طلب وارد، تذكرة مطبخ): أول رسمة = baseline بدون حركة، وبعدها أي id
// ما انشاف قبل بياخد class olv-new (دخول 180ms) — بس الجديد، مو القائمة كلها مع كل تحديث دوري
function olvNewTracker() {
  let seen = null;
  return {
    diff(ids) {
      const fresh = new Set();
      if (seen !== null) ids.forEach((id) => { if (!seen.has(id)) fresh.add(id); });
      seen = new Set(ids);
      return fresh;
    },
  };
}
// بتحط olv-new على العناصر (data-row-id) اللي ids تبعتها بـfresh، واختياريًا بتمرّر أول واحد للعرض لو كان خارج الشاشة
function olvMarkNew(container, fresh, opts) {
  if (!container || !fresh || !fresh.size) return;
  let first = null;
  container.querySelectorAll("[data-row-id]").forEach((el) => {
    if (fresh.has(el.dataset.rowId)) { el.classList.add("olv-new"); first = first || el; }
  });
  if (first && opts && opts.scroll) {
    const r = first.getBoundingClientRect();
    if (r.top < 0 || r.bottom > window.innerHeight) {
      const reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      first.scrollIntoView({ block: "center", behavior: reduce ? "auto" : "smooth" });
    }
  }
}
// إشعار موحّد: حاوية وحدة أسفل الشاشة، الإشعارات بتتكدّس فوق بعض (أقصى 3)، نفس الرسالة ما بتتكرر (بنمدّد عمرها)،
// والضغط على الإشعار بسكّره. opts: { type: "ok" | "danger" | "gold" | "info", icon, ms }
function olvToast(msg, opts) {
  opts = opts || {};
  let box = document.getElementById("olv-toasts");
  if (!box) {
    box = document.createElement("div");
    box.id = "olv-toasts";
    box.setAttribute("role", "status");
    box.setAttribute("aria-live", "polite");
    document.body.appendChild(box);
  }
  const text = String(msg);
  const ms = opts.ms || 2200;
  const live = () => Array.from(box.children).filter((e) => !e.classList.contains("out"));
  const dup = live().find((e) => e.dataset.msg === text);
  if (dup && !opts.action) { dup._arm(); return dup; }
  live().slice(0, Math.max(0, live().length - 2)).forEach((e) => e._close());

  const el = document.createElement("div");
  el.className = "olv-toast " + (opts.type || "ok");
  el.dataset.msg = text;
  if (opts.icon && typeof olvIcon === "function") el.insertAdjacentHTML("beforeend", olvIcon(opts.icon));
  const span = document.createElement("span");
  span.textContent = text;
  el.appendChild(span);
  let timer = null;
  el._close = () => {
    clearTimeout(timer);
    if (el.classList.contains("out")) return;
    el.classList.remove("in"); el.classList.add("out");
    setTimeout(() => el.remove(), 160);
  };
  el._arm = () => { clearTimeout(timer); timer = setTimeout(el._close, ms); };
  // زر جوا الإشعار (متل «تراجع»): الضغط عليه بينفّذ وبيسكّر الإشعار
  if (opts.action) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "olv-toast-act";
    b.textContent = opts.action.label;
    b.addEventListener("click", (e) => { e.stopPropagation(); el._close(); opts.action.onClick(); });
    el.appendChild(b);
  }
  el.addEventListener("click", el._close);
  box.appendChild(el);
  el.getBoundingClientRect(); // نثبّت الحالة الابتدائية قبل ما نضيف .in حتى تشتغل الحركة
  el.classList.add("in");
  el._arm();
  return el;
}

// حذف مع «تراجع» بدل «متأكد؟»: السطر بيختفي فورًا، وبيطلع إشعار فيه زر تراجع لـ 6 ثواني،
// وبعدها بس بينحذف فعليًا. لو تراجع بيرجع السطر وما بيصير شي. لو الحذف فشل بالسيرفر بيرجع السطر
// وبتطلع الغلطة. لو سكّر الصفحة قبل ما تخلص الثواني، الحذف بينبعت فورًا (وإذا ما وصل، السطر
// بيضل موجود: الغلط هون آمن، ما بيضيع شي)
const olvPendingDeletes = new Set();
function olvUndoDelete(btn, opts) {
  const row = btn.closest("tr, li, .card") || btn;
  const ms = opts.ms || 6000;
  row.hidden = true;
  let done = false;
  const job = {};
  const restore = () => { row.hidden = false; };
  job.commit = async () => {
    if (done) return;
    done = true;
    clearTimeout(job.timer);
    olvPendingDeletes.delete(job);
    try {
      const { error } = await opts.run();
      if (error) throw error;
      if (opts.after) await opts.after();
    } catch (err) {
      restore();
      olvToast((opts.failMsg || "ما انحذف") + ": " + ((err && err.message) || err), { type: "danger", icon: "warning", ms: 5000 });
    }
  };
  job.timer = setTimeout(job.commit, ms);
  olvPendingDeletes.add(job);
  olvToast(opts.msg, {
    type: "info", icon: "trash", ms,
    action: { label: "تراجع", onClick: () => {
      if (done) return;
      done = true; clearTimeout(job.timer); olvPendingDeletes.delete(job);
      restore();
      olvToast("رجّعناه", { type: "ok", icon: "undo" });
    } },
  });
}
function olvFlushDeletes() { olvPendingDeletes.forEach((j) => j.commit()); }
window.addEventListener("pagehide", olvFlushDeletes);
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") olvFlushDeletes(); });

// الجداول العريضة بتنزاح لجنب (.table-wrap): لازم تقدر توصلها بالكيبورد (Tab ثم الأسهم)
// وقارئ الشاشة يعرف شو هي، فبنعطيها tabindex واسم من عنوان القسم
function olvA11yTables(root) {
  (root || document).querySelectorAll(".table-wrap:not([tabindex])").forEach((w) => {
    w.tabIndex = 0;
    w.setAttribute("role", "region");
    const h = w.closest(".group") && w.closest(".group").querySelector("h2, h3");
    w.setAttribute("aria-label", (h && h.textContent.trim()) || "جدول");
  });
}

// ضغط مطوّل للتأكيد (للإجراءات المدمّرة النادرة مثل إلغاء طلب): الزر بيتعبّى أثناء الضغط وبينفّذ لما يكتمل.
// لو فلت الزر قبل الاكتمال بيرجع التعبئة، والضغطة السريعة بتطلع تلميح. بيشتغل كمان بالكيبورد (Enter/Space مضغوط).
function olvHoldConfirm(btn, onConfirm, opts) {
  opts = opts || {};
  const ms = opts.ms || 900;
  let timer = null;
  btn.classList.add("olv-hold");
  btn.style.setProperty("--hold-ms", ms + "ms");
  if (opts.hint) btn.title = opts.hint;
  const start = () => {
    if (btn.disabled || timer) return;
    btn.classList.remove("held");
    btn.classList.add("holding");
    timer = setTimeout(() => {
      timer = null;
      btn.classList.remove("holding");
      btn.classList.add("held");
      Promise.resolve(onConfirm()).finally(() => btn.classList.remove("held"));
    }, ms);
  };
  const cancel = (hint) => {
    if (!timer) return;
    clearTimeout(timer); timer = null;
    btn.classList.remove("holding");
    if (hint && opts.hint && typeof olvToast === "function") olvToast(opts.hint, { type: "info", ms: 3200 });
  };
  btn.addEventListener("pointerdown", (e) => { if (e.button === 0) start(); });
  btn.addEventListener("pointerup", () => cancel(true));
  btn.addEventListener("pointerleave", () => cancel(false));
  btn.addEventListener("pointercancel", () => cancel(false));
  btn.addEventListener("contextmenu", (e) => e.preventDefault());
  btn.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); start(); } });
  btn.addEventListener("keyup", (e) => { if (e.key === "Enter" || e.key === " ") cancel(true); });
  btn.addEventListener("blur", () => cancel(false));
}

// رقم هاتف: أرقام ومسافات و+ و- بس، 7 خانات رقمية على الأقل. بيرجّع نص المشكلة أو "" لو سليم/فاضي
// (غلطة بالرقم بتخلّي واتساب الطلبية يروح لغلط)
function olvPhoneProblem(v) {
  v = String(v || "").trim();
  if (!v) return "";
  if (!/^[+\d\s\-()]+$/.test(v)) return "الهاتف لازم يكون أرقام بس";
  return v.replace(/\D/g, "").length < 7 ? "رقم الهاتف قصير — تأكد منه" : "";
}

function olvIcon(name, cls) {
  const inner = OLV_ICON_PATHS[name] || "";
  return `<svg class="icon${cls ? " " + cls : ""}" viewBox="0 0 24 24">${inner}</svg>`;
}

// أقسام بتجمع أكتر من صفحة تحت رابط واحد بالقائمة، وبتطلع كتبويبات بأعلى كل صفحة منها
const OLV_HUBS = [
  {
    // الموارد البشرية (2026-11-23): الموظفين + الإنذارات والمكافآت + الحضور + الرواتب والسلف. adminOnly = ما بيظهر للكاشير
    navId: "employees",
    tabs: [
      { id: "employees", href: "employees.html", label: "الموظفون", icon: "person", adminOnly: true },
      { id: "hr", href: "hr.html", label: "الإنذارات والمكافآت", short: "الإنذارات", icon: "warning", adminOnly: true },
      { id: "attendance", href: "attendance.html", label: "الحضور", icon: "clock" },
      { id: "payroll", href: "payroll.html", label: "الرواتب والسلف", short: "الرواتب", icon: "banknote", adminOnly: true },
    ],
  },
  {
    navId: "settings",
    tabs: [
      { id: "settings", href: "settings.html", label: "الإعدادات", icon: "gear" },
      { id: "order-controls", href: "order-controls.html", label: "التحكم بالطلبات", icon: "bell" },
      { id: "style-guide", href: "style-guide.html", label: "دليل التصميم", icon: "brand" },
    ],
  },
  {
    navId: "inventory",
    tabs: [
      { id: "inventory", href: "inventory.html", label: "المواد الخام", icon: "box" },
      { id: "supplies", href: "supplies.html", label: "المستلزمات", icon: "archive" },
      { id: "stock-count", href: "stock-count.html", label: "الجرد", icon: "clipboard" },
      { id: "sale-stock-review", href: "sale-stock-review.html", label: "مراجعة المبيعات القديمة", short: "المبيعات القديمة", icon: "clipboard", adminOnly: true },
      { id: "ingredient-duplicates", href: "ingredient-duplicates.html", label: "المواد المكررة", short: "المكررة", icon: "tag", adminOnly: true },
      { id: "missing-costs", href: "missing-costs.html", label: "مواد ناقصة السعر", short: "ناقصة السعر", icon: "warning", adminOnly: true },
    ],
  },
  {
    navId: "product-recipes",
    tabs: [
      { id: "product-recipes", href: "product-recipes.html", label: "وصفات الأصناف", icon: "coffee" },
      { id: "menu-stock", href: "menu-stock.html", label: "المنيو من المخزون", icon: "grid" },
      { id: "recipes", href: "recipes.html", label: "دليل التحضير", icon: "clipboard" },
    ],
  },
  {
    navId: "expenses",
    tabs: [
      { id: "expenses", href: "expenses.html", label: "المصروفات", icon: "minusCircle" },
      { id: "dhamam", href: "dhamam.html", label: "الذمم", icon: "wallet" },
    ],
  },
  {
    navId: "item-cards",
    tabs: [
      { id: "item-cards", href: "item-cards.html", label: "البطاقات", icon: "tag" },
      { id: "item-cards-ai", href: "item-cards-ai.html", label: "المساعد الذكي", icon: "sparkle" },
    ],
  },
  {
    navId: "purchase-invoices",
    tabs: [
      { id: "purchase-invoices", href: "purchase-invoices.html", label: "فواتير المشتريات", icon: "receipt" },
      { id: "purchase-orders", href: "purchase-orders.html", label: "تجهيز طلبية", icon: "clipboard" },
      { id: "suppliers", href: "suppliers.html", label: "الموردون", icon: "truck" },
      { id: "price-history", href: "price-history.html", label: "سجل الأسعار", icon: "barChart" },
      { id: "supplier-report", href: "supplier-report.html", label: "تقرير الموردين", icon: "clipboard" },
    ],
  },
];

// يرسم شريط التنقل العلوي المشترك بين كل صفحات المحاسبة — التبويبات
// اليومية عالية التكرار تضل ظاهرة مباشرة، والباقي مجمّع تحت "المزيد"
// بمجموعات منطقية، حتى ما يصير الشريط جدار عريض من 16 تبويب متراصين
function olvRenderNav(active) {
  // شكل 2026-10: هالة دافئة خلفية + شريط علوي زجاج على كل صفحات البرنامج (theme.css)
  document.body.classList.add("olv-glass");
  const primaryLinks = [
    { id: "dashboard", href: "index.html", label: "الرئيسية", icon: "home" },
    { id: "pos", href: "pos.html", label: "بيع سريع", icon: "bolt" },
    { id: "sales", href: "sales.html", label: "المبيعات", icon: "receipt" },
    { id: "tables", href: "tables.html", label: "الطاولات", icon: "grid", deskOnly: true },
    { id: "incoming-orders", href: "incoming-orders.html", label: "الطلبات الواردة", short: "الطلبات", icon: "bell" },
    { id: "kitchen", href: "kitchen.html", label: "المطبخ", icon: "flame", deskOnly: true },
  ];
  // على الموبايل الشريط بيصير تحت (4 روابط + المزيد)، فالروابط المعلَّمة
  // deskOnly بتنتقل لمجموعة "التشغيل" بأول قائمة المزيد (بتظهر بالموبايل بس)
  const mobileOps = primaryLinks.filter((l) => l.deskOnly);
  const moreGroups = [
    {
      label: "الجرد والمشتريات", icon: "box", hue: 1,
      links: [
        { id: "inventory", href: "inventory.html", label: "المخزون والجرد", icon: "box" },
        { id: "purchase-invoices", href: "purchase-invoices.html", label: "المشتريات والموردون", icon: "receipt" },
        { id: "item-cards", href: "item-cards.html", label: "بطاقة المادة", icon: "tag" },
        { id: "product-recipes", href: "product-recipes.html", label: "الأصناف والوصفات", icon: "coffee", staffHref: "recipes.html", staffLabel: "دليل تحضير المشروبات" },
      ],
    },
    {
      label: "الإدارة المالية", icon: "wallet", hue: 2,
      links: [
        { id: "expenses", href: "expenses.html", label: "المصروفات", icon: "minusCircle" },
        { id: "cash", href: "cash-register.html", label: "الخزينة", icon: "wallet" },
        { id: "reports", href: "reports.html", label: "التقارير", icon: "barChart" },
        { id: "leakage", href: "leakage.html", label: "الهدر والرقابة", icon: "warning" },
        { id: "item-sales", href: "item-sales.html", label: "مبيعات مادة", icon: "search" },
        { id: "food-cost", href: "food-cost.html", label: "تكلفة الطعام والربح", icon: "barChart" },
        { id: "data-health", href: "data-health.html", label: "صحة البيانات", icon: "clipboard" },
      ],
    },
    {
      label: "الموارد البشرية", icon: "people", hue: 5,
      links: [
        { id: "employees", href: "employees.html", label: "الموظفون", icon: "person" },
        { id: "hr", href: "hr.html", label: "الإنذارات والمكافآت", icon: "warning" },
        { id: "attendance", href: "attendance.html", label: "الحضور", icon: "clock" },
        { id: "payroll", href: "payroll.html", label: "الرواتب", icon: "banknote" },
        { id: "staff-meals", href: "staff-meals.html", label: "وجبات الموظفين", icon: "dish" },
      ],
    },
    {
      label: "العملاء والإعدادات", icon: "gear", hue: 3,
      links: [
        { id: "customers", href: "customers.html", label: "العملاء والولاء", icon: "star" },
        { id: "settings", href: "settings.html", label: "الإعدادات", icon: "gear" },
      ],
    },
  ];
  // الصفحات اللي صارت تبويبات جوا قسم واحد بتضوّي رابط القسم بالقائمة
  const hub = OLV_HUBS.find((h) => h.tabs.some((t) => t.id === active));
  const navActive = hub ? hub.navId : active;
  const moreActive = moreGroups.some((g) => g.links.some((l) => l.id === navActive));
  const moreActiveMobile = mobileOps.some((l) => l.id === navActive);

  const tabLinkHtml = (l) =>
    `<a class="tab-link${l.id === active ? " on" : ""}${l.deskOnly ? " desk-only" : ""}" href="${l.href}"${l.id === active ? ' aria-current="page"' : ""}>${olvIcon(l.icon)}<span${l.short ? ` data-short="${l.short}"` : ""}>${l.label}</span></a>`;
  const moreLinkHtml = (l) =>
    `<a class="tab-link tab-more-link${l.id === navActive ? " on" : ""}" href="${l.href}"${l.staffHref ? ` data-staff-href="${l.staffHref}" data-staff-label="${l.staffLabel}"` : ""}>${olvIcon(l.icon)}<span>${l.label}</span></a>`;
  // شريط تبويبات القسم (مثلًا: المواد الخام | المستلزمات | الجرد) تحت القائمة
  const hubHtml = hub
    ? `<nav class="olv-hub-tabs" aria-label="أقسام">${hub.tabs.map((t) =>
        `<a class="olv-hub-tab${t.id === active ? " on" : ""}" href="${t.href}"${t.adminOnly ? " data-staff-hide" : ""}${t.id === active ? ' aria-current="page"' : ""}>${olvIcon(t.icon)}<span>${t.label}</span></a>`).join("")}</nav>`
    : "";

  const nav = document.getElementById("olv-nav");
  if (!nav) return;
  // صف واحد (2026-10-28): الشعار + التبويبات + زر الحساب. الأزرار الثانوية
  // (إدارة المنيو، رابط الموظفين، الطابعات، الإعدادات، الموقع، الخروج) صارت
  // بقائمة الحساب، لأن الصفين القدام كانوا ياكلوا ربع شاشة لابتوب المحل
  nav.innerHTML = `
    <div class="top">
      <a class="olv-brand" href="index.html" aria-label="محاسبة OLV — الرئيسية">
        <span class="brand-mark-sm"><img src="assets/brand/olv-mark.png" alt="OLV" width="84" height="32"></span>
        <span class="brand-text">محاسبة OLV <span>لوحة تحكم المطعم</span></span>
      </a>
      <div class="tabs">
        ${primaryLinks.map(tabLinkHtml).join("")}
        <div class="tab-more" id="olv-nav-more">
          <button type="button" class="tab-link tab-more-btn${moreActive ? " on" : ""}${moreActiveMobile ? " on-mobile" : ""}" id="olv-nav-more-btn">
            ${olvIcon("grid")}<span>المزيد</span>${olvIcon("chevronDown", "tab-more-chevron")}
          </button>
          <div class="tab-more-panel" id="olv-nav-more-panel">
            ${mobileOps.length ? `
              <div class="tab-more-group mobile-only" style="--gc:var(--life-6);--gb:var(--life-6b)">
                <div class="tab-more-group-label"><span class="tab-more-chip">${olvIcon("grid")}</span>التشغيل</div>
                ${mobileOps.map(moreLinkHtml).join("")}
              </div>` : ""}
            ${moreGroups
              .map(
                (g) => `
              <div class="tab-more-group" style="--gc:var(--life-${g.hue});--gb:var(--life-${g.hue}b)">
                <div class="tab-more-group-label"><span class="tab-more-chip">${olvIcon(g.icon)}</span>${g.label}</div>
                ${g.links.map(moreLinkHtml).join("")}
              </div>`
              )
              .join("")}
          </div>
        </div>
      </div>
      <div class="olv-acct" id="olv-acct">
        <button type="button" class="olv-acct-btn" id="olv-user-badge" aria-haspopup="true" aria-expanded="false" aria-label="الحساب والإعدادات">
          ${olvIcon("person")}<span class="olv-acct-name" id="olv-user-name">الحساب</span>${olvIcon("chevronDown", "olv-acct-chevron")}
        </button>
        <div class="olv-acct-panel" id="olv-acct-panel" role="menu">
          <div class="olv-acct-head"><strong id="olv-acct-fullname">—</strong><span id="olv-acct-role"></span></div>
          <button type="button" class="olv-acct-item" id="theme-toggle-btn"></button>
          <button type="button" class="olv-acct-item" id="olv-saver-btn" data-staff-hide title="تشغيل السكرين سيفر هلأ (اختصار: Ctrl+Alt+M)">${olvIcon("check")}<span>تشغيل السكرين سيفر</span></button>
          <button type="button" class="olv-acct-item" id="olv-saver-auto-btn" data-staff-hide title="إيقاف أو تشغيل ظهور السكرين سيفر لحاله بعد دقيقتين خمول (على هالجهاز بس)">${olvIcon("check")}<span></span></button>
          <button type="button" class="olv-acct-item" id="olv-admin-link-btn" data-staff-hide>${olvIcon("link")}<span>إدارة المنيو</span></button>
          <button type="button" class="olv-acct-item" id="olv-tv-control-btn" data-staff-hide>${olvIcon("externalLink")}<span>التحكم بالشاشات</span></button>
          <button type="button" class="olv-acct-item" id="olv-staff-link-btn" data-staff-hide title="نسخ رابط شاشة الموظفين (صالح 14 يوم)">${olvIcon("link")}<span>رابط الموظفين</span></button>
          <a class="olv-acct-item" href="printer-check.html">${olvIcon("printer")}<span>فحص الطابعات</span></a>
          <a class="olv-acct-item" href="monitor.html">${olvIcon("check")}<span>غرفة المراقبة</span></a>
          <a class="olv-acct-item" href="settings.html" data-staff-hide>${olvIcon("gear")}<span>الإعدادات</span></a>
          <a class="olv-acct-item" href="https://olv-menu.pages.dev" target="_blank" rel="noopener">${olvIcon("externalLink")}<span>موقع المنيو</span></a>
          <button type="button" class="olv-acct-item danger" id="olv-logout-btn">${olvIcon("logOut")}<span>خروج</span></button>
        </div>
      </div>
    </div>
    ${hubHtml}
  `;
  const adminLinkBtn = document.getElementById("olv-admin-link-btn");
  if (adminLinkBtn) adminLinkBtn.addEventListener("click", () => olvOpenMenuLink("/admin.html"));
  const tvControlBtn = document.getElementById("olv-tv-control-btn");
  if (tvControlBtn) tvControlBtn.addEventListener("click", () => olvOpenMenuLink("/tv-control.html"));
  const saverBtn = document.getElementById("olv-saver-btn");
  if (saverBtn) saverBtn.addEventListener("click", () => { if (document.getElementById("olv-acct")?.classList.contains("open")) document.getElementById("olv-user-badge")?.click(); if (window.OlvSaver) OlvSaver.show(); else olvToast("السكرين سيفر مو متاح بهالصفحة", { type: "info" }); });
  const saverAutoBtn = document.getElementById("olv-saver-auto-btn");
  if (saverAutoBtn) {
    const isOff = () => { try { return localStorage.getItem("olv-saver-off") === "1"; } catch (e) { return false; } };
    const label = () => { saverAutoBtn.querySelector("span").textContent = isOff() ? "تشغيل السكرين سيفر التلقائي" : "إيقاف السكرين سيفر التلقائي"; };
    label();
    saverAutoBtn.addEventListener("click", () => {
      const off = !isOff();
      try { off ? localStorage.setItem("olv-saver-off", "1") : localStorage.removeItem("olv-saver-off"); } catch (e) {}
      label();
      olvToast(off ? "تم إيقاف السكرين سيفر التلقائي على هالجهاز (بتقدر تشغّله يدوي بـ Ctrl+Alt+M)" : "رجع السكرين سيفر يشتغل لحاله بعد دقيقتين خمول", { type: "info" });
    });
  }
  const staffLinkBtn = document.getElementById("olv-staff-link-btn");
  if (staffLinkBtn) staffLinkBtn.addEventListener("click", () => olvOpenMenuLink("/waiter.html", { copy: true }));
  const logoutBtn = document.getElementById("olv-logout-btn");
  if (logoutBtn) logoutBtn.addEventListener("click", olvLogout);
  olvInitThemeToggle();
  olvInitMoreMenu();
  olvInitAccountMenu();
  olvLoadCurrentUserBadge();
}

// يعرض اسم الموظف المسجّل دخوله ودوره أعلى كل صفحة — بيصير مهم لما أكتر
// من كاشير بيستخدموا نفس الجهاز بنوبات مختلفة، حتى يتأكدوا بلمحة مين
// شغّال حاليًا (خصوصًا بشاشة "بيع سريع"). يعمل بشكل غير متزامن منفصل عن
// olvRenderNav نفسها (اللي بترسم فورًا قبل ما نعرف الجلسة أصلًا) — الشارة
// تضل مخفية لحد ما يوصل رد الاسم فعليًا
const OLV_ROLE_LABELS = { owner: "صاحب المطعم", manager: "مدير", staff: "كاشير" };
// الكاشير ما بيشوف روابط صفحات الإدارة أصلًا (والصفحة نفسها بتحوّله لو فتحها)
// صفحات الإدارة والموظفين بموقع المنيو مقفولة عن الزباين: بتنفتح بس من هون عبر رابط تشغيل موقّع بيطلع من olv-menu-proxy.
// copy = true: بينسخ الرابط (صالح 14 يوم) بدل ما يفتحه، لإرساله لجهاز موظف.
async function olvOpenMenuLink(to, opts = {}) {
  const w = opts.copy ? null : window.open("", "_blank");
  try {
    const { data } = await window.supabaseClient.auth.getSession();
    const token = data && data.session && data.session.access_token;
    if (!token) throw new Error("لا توجد جلسة دخول");
    const base = ((window.OLV_ACCOUNTING_CONFIG || {}).SUPABASE_URL || "").replace(/\/$/, "");
    const res = await fetch(base + "/functions/v1/olv-menu-proxy", {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
      body: JSON.stringify({ action: "staff_link", to, scope: opts.copy ? "staff" : "admin" }),
    });
    const out = await res.json().catch(() => ({}));
    if (!res.ok || !out.url) throw new Error(out.error || "ما انعمل الرابط (تأكد إن olv-menu-proxy منشورة بآخر نسخة)");
    if (opts.copy) {
      await navigator.clipboard.writeText(out.url);
      if (typeof olvToast === "function") olvToast("اننسخ رابط الموظفين (صالح 14 يوم)", { icon: "check" });
    } else if (w) w.location = out.url;
    else location.href = out.url;
  } catch (e) {
    if (w) w.close();
    if (typeof olvToast === "function") olvToast(e.message || "تعذّر فتح الصفحة"); else alert(e.message);
  }
}
window.olvOpenMenuLink = olvOpenMenuLink;

function olvHideAdminLinks() {
  document.querySelectorAll("#olv-nav [data-staff-hide]").forEach((el) => el.remove());
  const allowed = window.OLV_STAFF_PAGES || [];
  // رابط قسم الأصناف بيصير للكاشير "دليل تحضير المشروبات" (الصفحة الوحيدة المسموحة إله بالقسم)
  document.querySelectorAll("#olv-nav a[data-staff-href]").forEach((a) => {
    a.setAttribute("href", a.dataset.staffHref);
    const span = a.querySelector("span");
    if (span && a.dataset.staffLabel) span.textContent = a.dataset.staffLabel;
  });
  document.querySelectorAll("#olv-nav a.olv-hub-tab").forEach((a) => {
    const file = (a.getAttribute("href") || "").split("/").pop();
    if (file && !allowed.includes(file)) a.remove();
  });
  const hubBar = document.querySelector("#olv-nav .olv-hub-tabs");
  if (hubBar && hubBar.querySelectorAll("a").length < 2) hubBar.remove();
  document.querySelectorAll("#olv-nav a.tab-link").forEach((a) => {
    const file = (a.getAttribute("href") || "").split("/").pop();
    if (file && !allowed.includes(file)) a.remove();
  });
  document.querySelectorAll("#olv-nav .tab-more-group").forEach((g) => {
    if (!g.querySelector("a")) g.remove();
  });
  const more = document.getElementById("olv-nav-more");
  if (more && !more.querySelector(".tab-more-group")) more.remove();
}

async function olvLoadCurrentUserBadge() {
  const badge = document.getElementById("olv-user-badge");
  const nameEl = document.getElementById("olv-user-name");
  if (!badge || !nameEl || !window.supabaseClient) return;
  try {
    const { data: { session } } = await window.supabaseClient.auth.getSession();
    if (!session) return;
    const { data: profile } = await window.supabaseClient
      .from("profiles").select("full_name, role").eq("id", session.user.id).single();
    if (!profile) return;
    if (profile.role === "staff") olvHideAdminLinks();
    const roleLabel = OLV_ROLE_LABELS[profile.role] || profile.role;
    // بالزر الاسم الأول بس (عشان الشريط يضل صف واحد)، والاسم الكامل والدور براس القائمة
    const full = profile.full_name || "—";
    nameEl.textContent = full.split(/\s+/)[0];
    const fullEl = document.getElementById("olv-acct-fullname");
    const roleEl = document.getElementById("olv-acct-role");
    if (fullEl) fullEl.textContent = full;
    if (roleEl) roleEl.textContent = roleLabel;
    badge.title = `${full} (${roleLabel})`;
  } catch (e) { /* شارة تعريفية بس — تجاهل أي فشل صامت */ }
}

// أقصى ارتفاع لقائمة منسدلة بتبدأ من top: لحد أسفل الشاشة. لو نافذة المتصفح
// أطول من المساحة الظاهرة فوق شريط ويندوز (متل لابتوب المحل)، منحسب لحد أسفل
// المساحة المتاحة فعليًا من الشاشة (screen.availHeight)
function olvPanelMaxHeight(top) {
  let viewBottom = window.innerHeight;
  try {
    const availBottom = (screen.availTop || 0) + screen.availHeight - window.screenY;
    if (availBottom > 0) viewBottom = Math.min(viewBottom, availBottom);
  } catch (e) { /* نرجع لارتفاع النافذة */ }
  return Math.max(160, viewBottom - top - 16);
}

// قائمة الحساب (يسار الشريط): نفس سلوك "المزيد" — fixed، بتتسكّر بضغطة برّا أو Esc
function olvInitAccountMenu() {
  const wrap = document.getElementById("olv-acct");
  const btn = document.getElementById("olv-user-badge");
  const panel = document.getElementById("olv-acct-panel");
  if (!wrap || !btn || !panel) return;
  function position() {
    const r = btn.getBoundingClientRect();
    const top = Math.round(r.bottom + 8);
    const width = panel.offsetWidth || 240;
    panel.style.top = top + "px";
    // بالـRTL الزر بآخر الشريط (يسار): القائمة بتبدأ من حافة الزر اليسرى
    panel.style.left = Math.round(Math.max(8, Math.min(r.left, window.innerWidth - width - 8))) + "px";
    panel.style.maxHeight = olvPanelMaxHeight(top) + "px";
  }
  function close() {
    wrap.classList.remove("open");
    btn.setAttribute("aria-expanded", "false");
    document.removeEventListener("click", onOutside);
    document.removeEventListener("keydown", onEsc);
    window.removeEventListener("resize", close);
  }
  // composedPath بدل contains: زر الإضاءة بيبدّل محتواه وقت الضغطة، فالعنصر
  // المضغوط بيصير مفصول عن الصفحة وcontains بترجع false وبتسكّر القائمة
  function onOutside(e) { if (!e.composedPath().includes(wrap)) close(); }
  function onEsc(e) { if (e.key === "Escape") close(); }
  btn.onclick = (e) => {
    e.stopPropagation();
    if (wrap.classList.contains("open")) { close(); return; }
    position();
    wrap.classList.add("open");
    btn.setAttribute("aria-expanded", "true");
    document.addEventListener("click", onOutside);
    document.addEventListener("keydown", onEsc);
    window.addEventListener("resize", close);
  };
  // أي اختيار من القائمة بيسكّرها (ما عدا تبديل الإضاءة، عشان يشوف النتيجة ويكمل)
  panel.addEventListener("click", (e) => {
    const item = e.target.closest(".olv-acct-item");
    if (item && item.id !== "theme-toggle-btn") close();
  });
}

// يتحكم بفتح/قفل قائمة "المزيد" المنسدلة — position:fixed عمدًا (بدل
// absolute) لأنها لو بقيت داخل .tabs (اللي عندها overflow-x:auto) رح
// تنقص/تتقص عند الفتح؛ fixed بيفلت من قصّ العنصر الأب تلقائيًا
function olvInitMoreMenu() {
  const wrap = document.getElementById("olv-nav-more");
  const btn = document.getElementById("olv-nav-more-btn");
  const panel = document.getElementById("olv-nav-more-panel");
  if (!wrap || !btn || !panel) return;

  function position() {
    // بالموبايل القائمة ورقة فوق الشريط السفلي، ومكانها محدد بالـCSS
    if (window.matchMedia("(max-width:640px)").matches) {
      panel.style.top = panel.style.right = panel.style.maxHeight = "";
      panel.style.transformOrigin = "";
      return;
    }
    const r = btn.getBoundingClientRect();
    const panelWidth = panel.offsetWidth || 260;
    const top = Math.round(r.bottom + 8);
    panel.style.top = top + "px";
    // الارتفاع المتاح = من أسفل الزر لحد أسفل الشاشة (على الشاشات القصيرة
    // كان الحد الثابت بالـCSS يخلي آخر البنود تنزل تحت حافة الشاشة)
    panel.style.maxHeight = olvPanelMaxHeight(top) + "px";
    let right = window.innerWidth - r.right;
    right = Math.min(right, window.innerWidth - panelWidth - 12);
    right = Math.max(right, 12);
    panel.style.right = Math.round(right) + "px";
    // القائمة بتكبر من زر "المزيد" نفسه (مش من زاويتها) حتى يبين مصدرها
    const panelLeft = window.innerWidth - right - panelWidth;
    panel.style.transformOrigin = `${Math.round(r.left + r.width / 2 - panelLeft)}px top`;
  }

  // ما في تسكير على scroll عمدًا: #olv-nav بره sticky بأعلى الشاشة دايمًا
  // (position:sticky top:0)، فزر "المزيد" ما بيتحرك أصلًا لما الصفحة
  // تتمرجل — وربط close() بـscroll سبب علة حقيقية: الضغطة نفسها على الزر
  // ممكن تحرّك تمرير شريط التبويبات الأفقي شوي (عشان الزر يضل ظاهر بالكامل)،
  // وهاد كان يقفل القائمة فور ما تنفتح
  function close() {
    wrap.classList.remove("open");
    btn.setAttribute("aria-expanded", "false");
    document.removeEventListener("click", onOutsideClick);
    document.removeEventListener("keydown", onEsc);
    window.removeEventListener("resize", close);
  }

  function onOutsideClick(e) {
    if (!wrap.contains(e.target)) close();
  }
  function onEsc(e) {
    if (e.key === "Escape") close();
  }

  btn.onclick = (e) => {
    e.stopPropagation();
    if (wrap.classList.contains("open")) { close(); return; }
    position();
    wrap.classList.add("open");
    btn.setAttribute("aria-expanded", "true");
    document.addEventListener("click", onOutsideClick);
    document.addEventListener("keydown", onEsc);
    window.addEventListener("resize", close);
  };

  // شارة تنبيه مجمّعة على زر "المزيد" — لو صنف بمخزون منخفض داخل القائمة
  // المطوية (مثلاً)، المستخدم لازم يشوف إشارة حتى بدون ما يفتحها
  function syncBadge() {
    btn.classList.toggle("has-badge", !!panel.querySelector(".tab-badge"));
  }
  syncBadge();
  new MutationObserver(syncBadge).observe(panel, { childList: true, subtree: true });
}

// يبني زر تبديل الإضاءة (تلقائي حسب الوقت / فاتح / داكن) في شريط التنقل
function olvThemeModeIcon(mode) {
  if (mode === "light") return olvIcon("sun");
  if (mode === "dark") return olvIcon("moon");
  return olvIcon("moonAuto");
}

// زر الإضاءة صار سطر بقائمة الحساب: أيقونة + اسم الوضع الحالي
function olvThemeModeLabel(mode) {
  const name = mode === "light" ? "فاتح" : mode === "dark" ? "داكن" : "تلقائي";
  return `${olvThemeModeIcon(mode)}<span>الإضاءة: ${name}</span>`;
}

function olvInitThemeToggle() {
  const btn = document.getElementById("theme-toggle-btn");
  if (!btn) return;
  // لما يكون في ثيم كامل مخصَّص فعّال، زر تبديل الفاتح/الداكن ما إله معنى
  // (الثيم المخصَّص بيغطي كل الألوان بغض النظر عن data-theme) — نخفيه بدل
  // ما يظهر وكأنه شغال وهو مش مؤثر فعليًا
  if (window.olvCustomThemeActive) {
    btn.style.display = "none";
    return;
  }
  btn.style.display = "";
  const currentMode = localStorage.getItem("olv_theme_mode_v2") || "light";
  btn.innerHTML = olvThemeModeLabel(currentMode);
  // onclick بدل addEventListener عمدًا: الدالة هاي ممكن تُستدعى أكثر من
  // مرة بنفس تحميل الصفحة (بعد حفظ/استعادة الثيم المخصَّص من الإعدادات)،
  // وonclick بيستبدل المعالج السابق بدل ما يراكم معالجات مكرَّرة فوق بعض
  btn.onclick = () => {
    const mode = localStorage.getItem("olv_theme_mode_v2") || "light";
    const next = mode === "auto" ? "light" : mode === "light" ? "dark" : "auto";
    localStorage.setItem("olv_theme_mode_v2", next);
    if (window.olvApplyTheme) window.olvApplyTheme();
    btn.innerHTML = olvThemeModeLabel(next);
  };
}

// ================= تخصيص ثيم كامل للبرنامج (خلفية + لون علامة) =================
// المستخدم بيختار لونين بس: لون الخلفية الأساسي ولون العلامة/الأزرار،
// وهاي الدوال بتشتق منهم كل الألوان التانية (خلفيات البطاقات، النص،
// النص الخافت، الحدود، ودرجات لون العلامة الفاتحة/الغامقة) عبر HSL —
// ثيم ثابت واحد بيستبدل تبديل الفاتح/الداكن التلقائي بالكامل، تمامًا متل
// موقع مرجعي بلونين محددين (خلفية + تمييز) بدون تبديل أوضاع
const OLV_THEME_KEY = "olv_custom_theme_v2";

function olvHexToRgb(hex) {
  const m = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex.trim());
  if (!m) return null;
  return { r: parseInt(m[1], 16), g: parseInt(m[2], 16), b: parseInt(m[3], 16) };
}

function olvRgbToHex(r, g, b) {
  const h = (n) => Math.round(Math.max(0, Math.min(255, n))).toString(16).padStart(2, "0");
  return `#${h(r)}${h(g)}${h(b)}`;
}

function olvRgbToHsl(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  let h = 0, s = 0;
  const l = (max + min) / 2;
  const d = max - min;
  if (d !== 0) {
    s = d / (1 - Math.abs(2 * l - 1));
    if (max === r) h = ((g - b) / d) % 6;
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  return { h, s: s * 100, l: l * 100 };
}

function olvHslToRgb(h, s, l) {
  s /= 100; l /= 100;
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;
  let r, g, b;
  if (h < 60) { r = c; g = x; b = 0; }
  else if (h < 120) { r = x; g = c; b = 0; }
  else if (h < 180) { r = 0; g = c; b = x; }
  else if (h < 240) { r = 0; g = x; b = c; }
  else if (h < 300) { r = x; g = 0; b = c; }
  else { r = c; g = 0; b = x; }
  return { r: (r + m) * 255, g: (g + m) * 255, b: (b + m) * 255 };
}

// يولّد نسخة أفتح/أغمق من لون أساسي عبر تعديل الإضاءة (L) والتشبع (S) في
// فضاء HSL، مع حدود دنيا/قصوى واسعة (2–98) تمنع وصول اللون لأسود/أبيض
// خالص بس بدون ما "تعكس" اتجاه الفرق المطلوب — حد أضيق متل 8–92 كان
// عمليًا بيرجّع لون أساسي قريب من الأبيض (خلفية فاتحة جدًا) أغمق من
// الأصل رغم إن lDelta موجب، لأن القيمة الأصلية كانت أعلى من سقف الحد
function olvShadeHex(baseHex, lDelta, sDelta) {
  const rgb = olvHexToRgb(baseHex);
  if (!rgb) return baseHex;
  const hsl = olvRgbToHsl(rgb.r, rgb.g, rgb.b);
  const l = Math.max(2, Math.min(98, hsl.l + lDelta));
  const s = Math.max(0, Math.min(100, hsl.s + sDelta));
  const out = olvHslToRgb(hsl.h, s, l);
  return olvRgbToHex(out.r, out.g, out.b);
}

function olvContrastTextColor(baseHex, lightColor, darkColor) {
  const rgb = olvHexToRgb(baseHex);
  if (!rgb) return darkColor || "#100e08";
  const yiq = (rgb.r * 299 + rgb.g * 587 + rgb.b * 114) / 1000;
  return yiq >= 140 ? (darkColor || "#100e08") : (lightColor || "#faf7f0");
}

// يبني كامل ثيم البرنامج (خلفيات، نصوص، حدود، درجات لون العلامة) من لونين
// بس يختارهم المستخدم: لون الخلفية الأساسي ولون العلامة/الأزرار. يكتشف
// تلقائيًا إذا الخلفية غامقة أو فاتحة (عبر إضاءة HSL) ويشتق باقي الدرجات
// بنفس اتجاه التدرّج المناسب لكل حالة
function olvComputeCustomTheme(bgHex, accentHex) {
  const bgRgb = olvHexToRgb(bgHex);
  const accentRgb = olvHexToRgb(accentHex);
  if (!bgRgb || !accentRgb) return null;
  const bgHsl = olvRgbToHsl(bgRgb.r, bgRgb.g, bgRgb.b);
  const isDark = bgHsl.l < 50;
  const bgRgbStr = `${Math.round(bgRgb.r)},${Math.round(bgRgb.g)},${Math.round(bgRgb.b)}`;
  const accentRgbStr = `${Math.round(accentRgb.r)},${Math.round(accentRgb.g)},${Math.round(accentRgb.b)}`;

  const ink = bgHex;
  const ink2 = isDark ? olvShadeHex(bgHex, 5, 2) : olvShadeHex(bgHex, 6, 0);
  const ink3 = isDark ? olvShadeHex(bgHex, 10, 3) : olvShadeHex(bgHex, -6, 5);
  const textRgb = isDark
    ? olvHslToRgb(bgHsl.h, Math.min(25, bgHsl.s * 0.3), 90)
    : olvHslToRgb(bgHsl.h, Math.min(45, bgHsl.s * 0.5 + 10), 12);
  const mutedRgb = isDark
    ? olvHslToRgb(bgHsl.h, Math.min(25, bgHsl.s * 0.3), 60)
    : olvHslToRgb(bgHsl.h, Math.min(35, bgHsl.s * 0.4), 32);
  const paper = olvRgbToHex(textRgb.r, textRgb.g, textRgb.b);
  const muted = olvRgbToHex(mutedRgb.r, mutedRgb.g, mutedRgb.b);

  const goldHi = isDark ? olvShadeHex(accentHex, 26, 15) : olvShadeHex(accentHex, -16, 27);
  const goldDp = isDark ? olvShadeHex(accentHex, -23, 17) : olvShadeHex(accentHex, -26, 24);
  const onGold = olvContrastTextColor(accentHex);

  return {
    isDark,
    ink, ink2, ink3, paper, muted,
    hair: `rgba(${accentRgbStr},.25)`,
    hairSoft: `rgba(${accentRgbStr},.1)`,
    overlayBg: `rgba(${bgRgbStr},.94)`,
    gold: accentHex, goldHi, goldDp, goldRgb: accentRgbStr, onGold,
  };
}

function olvSaveCustomTheme(bgHex, accentHex) {
  const theme = olvComputeCustomTheme(bgHex, accentHex);
  if (!theme) return false;
  localStorage.setItem(OLV_THEME_KEY, JSON.stringify(theme));
  if (window.olvApplyTheme) window.olvApplyTheme();
  return true;
}

function olvResetCustomTheme() {
  localStorage.removeItem(OLV_THEME_KEY);
  if (window.olvApplyTheme) window.olvApplyTheme();
}

// يرجّع لوني الخلفية/العلامة الأساسيين المخزَّنين حاليًا (لتعبئة حقول
// اختيار اللون بصفحة الإعدادات)، أو null لو ما في ثيم مخصَّص محفوظ
function olvGetCustomThemeColors() {
  try {
    const raw = localStorage.getItem(OLV_THEME_KEY);
    if (!raw) return null;
    const theme = JSON.parse(raw);
    if (!theme || !theme.ink || !theme.gold) return null;
    return { bg: theme.ink, accent: theme.gold };
  } catch (e) {
    return null;
  }
}

// يسجّل الـ service worker (sw.js) على كل صفحة محاسبة — وجوده وحده هو
// شرط تثبيت البرنامج كتطبيق (PWA) من كروم/الموبايل، وهو عمدًا بدون أي
// تخزين مؤقت (راجع sw.js) حتى ما يعرض بيانات أو جلسة دخول قديمة
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("sw.js").catch(() => {});
  });
}

// يربط عنوان كل حقل (<label> داخل .field) بالحقل اللي تحته تلقائيًا: لمس
// العنوان بيفتح الحقل، وقارئ الشاشة بيقرا اسمه. الصفحات كتبت العناوين بدون
// for=، فبدل ما نعدّل عشرات النماذج يدويًا منعملها مرة وحدة هون، وبنعيدها لما
// تنضاف نماذج جديدة للصفحة (نوافذ وصفوف بتنرسم بالجافاسكربت)
let olvLabelSeq = 0;
function olvLinkFieldLabels(root) {
  (root || document).querySelectorAll(".field > label:not([for])").forEach((label) => {
    if (label.querySelector("input, select, textarea")) return;
    const ctl = label.parentElement.querySelector("input:not([type=hidden]), select, textarea");
    if (!ctl) return;
    if (!ctl.id) ctl.id = "olv-f-" + (++olvLabelSeq);
    label.htmlFor = ctl.id;
  });
}
// أرقام بطاقات الملخّص (.stat .value) بتعدّ من صفر لقيمتها أول مرة بتظهر
// (حوالي 0.8 ثانية). بتشتغل لحالها على كل الصفحات بدون ما نعدّل كود أي صفحة:
// بس الأرقام الصافية (1,234.50 أو 12 أو -5.00)، ولو الصفحة كتبت رقم جديد
// أثناء العدّ بنوقف ومنخلّي رقمها هي
const olvReduceMotion = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
function olvCountUpStats(root) {
  if (olvReduceMotion) return;
  (root || document).querySelectorAll(".stat .value:not([data-olv-counted])").forEach((el) => {
    const text = el.textContent.trim();
    if (!/^-?[\d,]+(\.\d+)?$/.test(text) || el.children.length) return;
    el.dataset.olvCounted = "1";
    const to = Number(text.replace(/,/g, ""));
    if (!to) return;
    const decimals = (text.split(".")[1] || "").length;
    const fmt = (v) => v.toLocaleString("en-US", { minimumFractionDigits: decimals, maximumFractionDigits: decimals, useGrouping: text.includes(",") });
    const t0 = performance.now();
    let written = "";
    (function step(t) {
      if (written && el.textContent !== written) return; // الصفحة غيّرت الرقم
      const k = Math.min(1, (t - t0) / 800);
      written = k < 1 ? fmt(to * (1 - Math.pow(1 - k, 3))) : text;
      el.textContent = written;
      if (k < 1) requestAnimationFrame(step);
    })(t0);
  });
}
// «جاري التحميل...» → أشرطة رمادية بشكل المحتوى (skeleton). منبدّل بس العنصر اللي نصّه هيك
// بالضبط وما فيه عناصر ثانية، والنص بيضل لقارئ الشاشة. لما الصفحة ترسم بياناتها بتمسح
// المحتوى القديم لحالها، فما في شي لازم ينشال يدويًا
const OLV_LOADING_TEXT = "جاري التحميل...";
function olvSkeletons(root) {
  (root || document).querySelectorAll(".empty-row td, .hint, .empty-state, p, .olv-cat-sub, .olv-rp-sub").forEach((el) => {
    if (el.children.length || el.textContent.trim() !== OLV_LOADING_TEXT) return;
    const one = el.tagName === "P" || el.id === "cov-text";
    el.setAttribute("aria-busy", "true");
    el.innerHTML = `<span class="olv-sr">${OLV_LOADING_TEXT}</span><span class="olv-skel${one ? " one" : ""}" aria-hidden="true">${one ? "<i></i>" : "<i></i><i></i><i></i>"}</span>`;
    // الصفحة لما تكتب نتيجتها بـ textContent بتمسح الأشرطة؛ aria-busy منشيلها أول ما يتغيّر المحتوى
    new MutationObserver((_, mo) => { if (!el.querySelector(".olv-skel")) { el.removeAttribute("aria-busy"); mo.disconnect(); } })
      .observe(el, { childList: true });
  });
}
// شاشات فاضية مفيدة: أي «لا يوجد…/ما في…» بجدول أو قائمة فاضية بيصير إلها أيقونة هادية،
// وإذا في خطوة جاية واضحة (أول بيعة، أول مصروف، أول موظف…) بيطلع زر إلها. بتشتغل لحالها
// على كل الصفحات: الصفحات بتضل تكتب النص متل ما هو، وهون بس منزيّنه
const OLV_EMPTY_ICONS = [
  [/نتائج|بهالكلمة|بهالاسم|مطابقة/, "search"], [/مبيعات|فواتير|تقفيلات/, "receipt"], [/مصروفات/, "wallet"],
  [/مواد|مستلزم|مخزون|أصناف/, "box"], [/موظف|بصمات|ساعات/, "person"], [/رواتب|سلف/, "banknote"],
  [/طاولات/, "grid"], [/طلبات|طلبيات/, "bell"], [/مورد|مورّد/, "truck"], [/طابعات|طباعة/, "printer"],
  [/عملاء/, "person"], [/بيانات/, "barChart"], [/تصنيفات|بطاقات/, "tag"], [/إضافات/, "plus"],
];
// النص → الخطوة الجاية: حقل بنفس الصفحة منركّز عليه، وإلا رابط لصفحة ثانية
const OLV_EMPTY_ACTIONS = [
  [/^لا يوجد مبيعات مسجّلة بعد$/, { label: "سجّل أول بيعة", href: "pos.html", icon: "bolt" }],
  [/^لا يوجد مصروفات مسجّلة بعد$/, { label: "سجّل أول مصروف", focus: "amount", href: "expenses.html", icon: "plus" }],
  [/^لا يوجد موظفون بعد$/, { label: "ضيف أول موظف", focus: "f-name", icon: "plus" }],
  [/^لا يوجد مواد خام بعد$/, { label: "ضيف أول مادة", focus: "i-name", icon: "plus" }],
  [/^لا يوجد طاولات مضافة/, { label: "ضيف الطاولات من الإعدادات", href: "settings.html", icon: "gear" }],
];
function olvEmptyStates(root) {
  (root || document).querySelectorAll(".empty-row td, .empty-state, .hint").forEach((el) => {
    if (el.children.length || el.dataset.olvEmpty) return;
    const text = el.textContent.trim();
    if (!/^(لا يوجد|لا توجد|ما في|ما لقى)/.test(text) || text.length > 90) return;
    // .hint صغيرة جوّا نماذج ما منلمسها: بس اللي هي لحالها جوّا قائمة فاضية
    if (el.classList.contains("hint") && el.parentElement && el.parentElement.children.length > 1) return;
    el.dataset.olvEmpty = "1";
    const icon = (OLV_EMPTY_ICONS.find(([re]) => re.test(text)) || [0, "note"])[1];
    const act = (OLV_EMPTY_ACTIONS.find(([re]) => re.test(text)) || [0, null])[1];
    const target = act && act.focus ? document.getElementById(act.focus) : null;
    let btn = "";
    if (target) btn = `<button type="button" class="btn small gold" data-olv-focus="${act.focus}">${olvIcon(act.icon)}<span>${act.label}</span></button>`;
    else if (act && act.href && !location.pathname.endsWith("/" + act.href)) btn = `<a class="btn small gold" href="${act.href}">${olvIcon(act.icon)}<span>${act.label}</span></a>`;
    el.classList.add("olv-empty");
    el.innerHTML = `<span class="olv-empty-ic" aria-hidden="true">${olvIcon(icon)}</span><span class="olv-empty-tx"></span>${btn}`;
    el.querySelector(".olv-empty-tx").textContent = text;
  });
}
// لون شريط الموبايل فوق (theme-color) بيتبع الوضع الفاتح/الداكن، بدل ما يضل كريمي بالداكن
function olvSyncThemeColor() {
  const m = document.querySelector('meta[name="theme-color"]');
  if (!m) return;
  const c = getComputedStyle(document.documentElement).getPropertyValue("--ink").trim();
  if (c) m.setAttribute("content", c);
}
olvSyncThemeColor();
new MutationObserver(olvSyncThemeColor).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme", "style"] });
document.addEventListener("click", (e) => {
  const b = e.target.closest && e.target.closest("[data-olv-focus]");
  if (!b) return;
  const f = document.getElementById(b.dataset.olvFocus);
  if (!f) return;
  f.scrollIntoView({ behavior: olvReduceMotion ? "auto" : "smooth", block: "center" });
  setTimeout(() => f.focus({ preventScroll: true }), olvReduceMotion ? 0 : 350);
});
// حقول التاريخ: Chrome بيعرضها حسب لغة الجهاز (عند المحل إنجليزي = 10/28/2026، الشهر أول).
// منخلي الحقل الأصلي (المنتقي والكيبورد بيضلوا شغالين) بس نصّه شفاف، وفوقه طبقة بتعرض
// التاريخ بالترتيب العربي: يوم/شهر/سنة. أي تغيير للقيمة من الكود (input.value = ...) بيحدّثها كمان
const OLV_DATE_VALUE = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value");
function olvArabicDates(root = document) {
  root.querySelectorAll('input[type="date"]:not([data-olv-date])').forEach((input) => {
    input.dataset.olvDate = "1";
    const wrap = document.createElement("span");
    wrap.className = "olv-date";
    const cs = getComputedStyle(input);
    // الحقل اللي ماخد عرض سطره كامل (block أو 100%) لازم الغلاف ياخد نفس العرض
    if (cs.display === "block" || input.offsetWidth >= (input.parentElement ? input.parentElement.clientWidth - 2 : 0)) wrap.classList.add("block");
    input.parentNode.insertBefore(wrap, input);
    wrap.appendChild(input);
    const face = document.createElement("span");
    face.className = "olv-date-face";
    face.setAttribute("aria-hidden", "true");
    face.style.font = cs.font;
    // نفس اتجاه الحقل: Chrome بيرسمه LTR وأيقونة التقويم يمين، فالمسافة المحجوزة لازم تكون من جهتها
    face.style.direction = cs.direction;
    wrap.appendChild(face);
    const paint = () => {
      const v = OLV_DATE_VALUE.get.call(input);
      const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v || "");
      face.textContent = m ? `${m[3]}/${m[2]}/${m[1]}` : "يوم/شهر/سنة";
      wrap.classList.toggle("empty", !m);
    };
    Object.defineProperty(input, "value", {
      configurable: true,
      get() { return OLV_DATE_VALUE.get.call(this); },
      set(v) { OLV_DATE_VALUE.set.call(this, v); paint(); },
    });
    input.addEventListener("input", paint);
    input.addEventListener("change", paint);
    // ضغطة بأي مكان بالحقل بتفتح التقويم (بدل ما تحط المؤشر على جزء مخفي)
    input.addEventListener("click", () => { try { input.showPicker(); } catch (_) { /* متصفح قديم */ } });
    paint();
  });
}
// أشرطة الشرائح اللي بتتمرر أفقيًا (أقسام الإعدادات، تبويبات القسم، أصناف البيع): حافة
// باهتة بالجهة اللي فيها كمان شرائح، حتى يبين إنه في أكتر ويتمرر. (مش على شريط التبويبات
// العلوي: mask بيقص القوائم المنسدلة اللي جوّاه)
const OLV_FADE_STRIPS = ".sub-tabs, .olv-hub-tabs, .ai-tabs, .cat-sub, .cat-tabs";
function olvScrollFades(root = document) {
  root.querySelectorAll(OLV_FADE_STRIPS).forEach((el) => {
    // محتوى الشريط ممكن يتبدّل (أقسام البيع بتنرسم من جديد): كل مرور بيعيد الحساب
    if (el._olvFadeSync) { el._olvFadeSync(); return; }
    const sync = el._olvFadeSync = () => {
      const max = el.scrollWidth - el.clientWidth;
      const pos = Math.abs(el.scrollLeft); // بالـRTL scrollLeft بيمشي بالسالب
      el.classList.toggle("olv-fade-start", max > 2 && pos > 2);
      el.classList.toggle("olv-fade-end", max > 2 && pos < max - 2);
    };
    el.addEventListener("scroll", sync, { passive: true });
    if (window.ResizeObserver) new ResizeObserver(sync).observe(el);
    sync();
  });
}
// ---- التحديث التلقائي (2026-10-29): شاشات المحل (الكاشير، المطبخ…) بتضل مفتوحة طول اليوم
// فما كانت تشوف أي تحديث لحد ما حدا يحدّث الصفحة بإيده. كل نشر بيكتب version.json
// (.github/workflows/static.yml)، والصفحة بتسأل عنه كل 3 دقايق ولما ترجع للواجهة.
// إذا تغيّر: الصفحة اللي بتعرّف window.olvAutoReload (ودالتها بترجع true = ما في شغل
// بيضيع، متل تذكرة فاضية) بتتحدث لحالها؛ الباقي بيطلعلها شريط «حدّث هلأ».
// منستنى 11 دقيقة بعد النشر لأن GitHub Pages بيخزّن الملفات لعشر دقايق.
function olvWatchUpdates() {
  if (location.protocol === "file:") return;
  let first = null, pending = false, bar = null;
  const get = () => fetch("version.json?t=" + Date.now(), { cache: "no-store" })
    .then((r) => (r.ok ? r.json() : null)).catch(() => null);
  // ملء الشاشة بيروح مع التحديث وما بيرجع بدون ضغطة، فمنكتفي بالشريط
  const busy = () => !!document.fullscreenElement || !!document.querySelector(".sheet-backdrop, .checkout-backdrop, .olv-modal-backdrop, dialog[open], .modal.open")
    || (document.activeElement && /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName) && document.activeElement.value);
  function apply() {
    if (!pending) return;
    let auto = false;
    try { auto = typeof window.olvAutoReload === "function" && window.olvAutoReload() && !busy(); } catch (_) { auto = false; }
    if (auto) { location.reload(); return; }
    if (bar) return;
    bar = document.createElement("div");
    bar.className = "olv-update-bar";
    bar.setAttribute("role", "status");
    bar.innerHTML = `<span>في تحديث جديد للبرنامج</span><button type="button">حدّث هلأ</button>`;
    bar.querySelector("button").addEventListener("click", () => {
      // الكاشير بنص طلب؟ ما منضيّع التذكرة: بيتحدث لحاله أول ما تفضى
      if (typeof window.olvAutoReload === "function" && !window.olvAutoReload() && typeof olvToast === "function") {
        olvToast("خلّص الطلب أول، والبرنامج بيتحدث لحاله", { type: "info" });
        return;
      }
      location.reload();
    });
    document.body.appendChild(bar);
  }
  async function check() {
    const v = await get();
    if (!v || !v.v) return;
    if (!first) { first = v.v; return; }
    if (v.v === first) return;
    const age = Date.now() - Date.parse(v.at || 0);
    if (!(age > 11 * 60e3)) return; // لسا الملفات القديمة ممكن تكون مخزّنة
    pending = true;
    apply();
  }
  check();
  setInterval(check, 3 * 60e3);
  setInterval(apply, 20e3); // الكاشير خلّص الطلب؟ هلأ منحدّث
  document.addEventListener("visibilitychange", () => { if (!document.hidden) check(); });
  window.addEventListener("online", check);
}

// سكرين سيفر غرفة المراقبة (بعد دقيقتين خمول، للمالك والمدير): assets/monitor-saver.js
// روبوت المدقق الذكي بزاوية كل صفحة (للمالك والمدير): assets/audit-bot.js — بدل رابطه بقائمة «المزيد»
function olvLoadAuditBot() {
  if (document.querySelector("script[data-olv-bot]")) return;
  const s = document.createElement("script");
  s.src = "assets/audit-bot.js"; s.defer = true; s.dataset.olvBot = "1";
  document.head.appendChild(s);
}

function olvLoadSaver() {
  if (document.querySelector("script[data-olv-saver]")) return;
  const s = document.createElement("script");
  s.src = "assets/monitor-saver.js"; s.defer = true; s.dataset.olvSaver = "1";
  document.head.appendChild(s);
}

document.addEventListener("DOMContentLoaded", () => {
  olvWatchUpdates();
  olvLoadSaver();
  olvLoadAuditBot();
  olvSkeletons();
  olvA11yTables();
  olvEmptyStates();
  olvLinkFieldLabels();
  olvCountUpStats();
  olvArabicDates();
  olvScrollFades();
  let pending = false;
  new MutationObserver(() => {
    if (pending) return;
    pending = true;
    requestAnimationFrame(() => { pending = false; olvSkeletons(); olvEmptyStates(); olvLinkFieldLabels(); olvCountUpStats(); olvA11yTables(); olvArabicDates(); olvScrollFades(); });
  }).observe(document.body, { childList: true, subtree: true });
});

// موجة مكان اللمس على أزرار الشريط العلوي (بتتحرك بـCSS، هون بس بنحدد النقطة)
document.addEventListener("pointerdown", (e) => {
  const el = e.target.closest && e.target.closest(".top .tab-link, .top .olv-acct-btn, .top .actions .btn");
  if (!el || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const r = el.getBoundingClientRect();
  el.style.setProperty("--rx", (e.clientX - r.left) + "px");
  el.style.setProperty("--ry", (e.clientY - r.top) + "px");
  el.classList.remove("rip"); void el.offsetWidth; el.classList.add("rip");
  setTimeout(() => el.classList.remove("rip"), 650);
}, { passive: true });
