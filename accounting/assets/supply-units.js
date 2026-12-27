// وحدات المستلزمات: تحويل العبوة المشتراة لوحدة المخزون (مثال: عبوة 1000 ورقة، والطقم ورقتين = 500 طقم)، والتنبيهات.
// دوال نقية عليها اختبارات (tests/supply-units.test.mjs). ما بنفترض وزن ولا سعر ولا عدد: الناقص بيطلع تنبيه.

const olvPosNum = (v) => (v !== "" && v != null && Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : null);

// معامل التحويل من عدد الحبات بالعبوة وعدد الحبات بوحدة المخزون. ناقص = null. rounded: الناتج انقرّب لـ3 منازل (دقة القاعدة)
function olvPackFactor(piecesPerPack, piecesPerUnit) {
  const a = olvPosNum(piecesPerPack), b = olvPosNum(piecesPerUnit);
  if (!a || !b) return null;
  const f = Math.round((a / b) * 1000) / 1000;
  return f > 0 ? { factor: f, rounded: Math.abs(f - a / b) > 1e-9 } : null;
}

const olvHasConversion = (s) => !!(s && s.purchase_unit && Number(s.purchase_unit_factor) > 0);
// وحدة مجمّعة (طقم = كذا حبة): ما بتنشرى هيك، فلازم معامل تحويل من العبوة
const olvIsSetUnit = (s) => !!s && (String(s.unit || "").trim() === "طقم" || Number(s.pieces_per_unit) > 1);

// تنبيهات المستلزم. linked = مربوط ببطاقة صنف (بينخصم مع البيع). ولا تنبيه منها بيوقف البيع
function olvSupplyWarnings(s, linked) {
  const w = [];
  if (Number(s.current_stock) < 0) w.push({ code: "negative", text: "رصيد سالب، بده جرد" });
  if (linked || olvIsSetUnit(s)) {
    if (!(Number(s.unit_price) > 0)) w.push({ code: "no_cost", text: "بدون تكلفة" });
    if (olvIsSetUnit(s) && !olvHasConversion(s)) w.push({ code: "no_factor", text: `مش محدّد كم ${s.unit} بالعبوة` });
  }
  return w;
}

// حاسبة صغيرة داخل أي نافذة: عدد الحبات بالعبوة ÷ عدد الحبات بالوحدة ← بتعبّي خانة المعامل
function olvPiecesCalcHtml(s) {
  const u = olvEsc(s.unit);
  return `<div class="field"><label>كم حبة/ورقة بالـ${u} الواحد؟</label><input type="number" data-pc="unit" min="0.001" step="any" inputmode="decimal" dir="ltr" value="${olvEsc(s.pieces_per_unit || "")}" placeholder="اختياري"></div>
    <div class="field"><label>كم حبة/ورقة بالعبوة؟</label><input type="number" data-pc="pack" min="0.001" step="any" inputmode="decimal" dir="ltr" placeholder="اختياري، بيحسب المعامل"></div>
    <div class="hint" data-pc="out" style="min-height:18px;"></div>`;
}
function olvWirePiecesCalc(box, factorInput, unit) {
  const el = (k) => box.querySelector(`[data-pc="${k}"]`);
  if (!el("unit")) return () => undefined;
  const run = () => {
    const r = olvPackFactor(el("pack").value, el("unit").value);
    if (r) factorInput.value = String(r.factor);
    el("out").textContent = r ? `العبوة = ${r.factor} ${unit}${r.rounded ? " (رقم مقرّب، تأكد من العدد)" : ""}` : (el("pack").value ? `اكتب كمان كم حبة بالـ${unit}` : "");
  };
  el("unit").addEventListener("input", run); el("pack").addEventListener("input", run);
  return () => olvPosNum(el("unit").value);
}
