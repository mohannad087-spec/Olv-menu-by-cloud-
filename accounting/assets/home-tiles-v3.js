// ضوء بيتبع المؤشر فوق بلاطات الرئيسية (بس على الأجهزة اللي فيها ماوس)
(function () {
  if (!window.matchMedia || !matchMedia("(hover:hover) and (pointer:fine)").matches) return;
  var b = document.getElementById("bento");
  if (!b) return;
  b.addEventListener("pointermove", function (e) {
    var t = e.target.closest && e.target.closest(".t");
    if (!t) return;
    var r = t.getBoundingClientRect();
    t.style.setProperty("--mx", (e.clientX - r.left) + "px");
    t.style.setProperty("--my", (e.clientY - r.top) + "px");
  }, { passive: true });
})();
