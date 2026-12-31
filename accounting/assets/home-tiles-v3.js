// بلاطات الرئيسية: ضوء بيتبع المؤشر + حركة نابضة (Motion) + دخول متتابع بمنحنى Bézier
(function () {
  var b = document.getElementById("bento");
  if (!b) return;
  var reduce = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
  var fine = window.matchMedia && matchMedia("(hover:hover) and (pointer:fine)").matches;
  var M = window.Motion, ease = null;
  var BE = window.BezierEasing; if (BE && typeof BE !== "function" && BE.default) BE = BE.default;
  if (typeof BE === "function") ease = BE(0.2, 0.8, 0.2, 1);

  // دخول البلاطات بالتتابع (لو Motion موجودة؛ غير هيك CSS بيتكفّل)
  if (M && M.animate && !reduce) {
    document.documentElement.classList.add("t3-js");
    var tiles = b.querySelectorAll(".t");
    M.animate(tiles, { opacity: [0, 1], y: [22, 0], scale: [0.97, 1] },
      { duration: 0.7, ease: ease || "easeOut", delay: M.stagger ? M.stagger(0.06) : 0 });
  }

  if (!fine) return;
  var spring = { type: "spring", stiffness: 320, damping: 24 };
  function over(t, to) { if (M && M.animate && !reduce) M.animate(t, to, spring); }
  b.addEventListener("pointermove", function (e) {
    var t = e.target.closest && e.target.closest(".t");
    if (!t) return;
    var r = t.getBoundingClientRect();
    t.style.setProperty("--mx", (e.clientX - r.left) + "px");
    t.style.setProperty("--my", (e.clientY - r.top) + "px");
  }, { passive: true });
  b.addEventListener("pointerover", function (e) {
    var t = e.target.closest && e.target.closest(".t");
    if (t && !(e.relatedTarget && t.contains(e.relatedTarget))) over(t, { y: -6 });
  });
  b.addEventListener("pointerout", function (e) {
    var t = e.target.closest && e.target.closest(".t");
    if (t && !(e.relatedTarget && t.contains(e.relatedTarget))) over(t, { y: 0, scale: 1 });
  });
  b.addEventListener("pointerdown", function (e) { var t = e.target.closest && e.target.closest(".t"); if (t) over(t, { scale: 0.985 }); });
  b.addEventListener("pointerup", function (e) { var t = e.target.closest && e.target.closest(".t"); if (t) over(t, { scale: 1 }); });
})();
