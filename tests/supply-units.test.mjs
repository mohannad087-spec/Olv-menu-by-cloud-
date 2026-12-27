import test from "node:test";
import assert from "node:assert/strict";
import { loadBrowserScripts } from "./helpers.mjs";
const c = loadBrowserScripts("supply-units.js");
const codes = (s, l) => [...c.olvSupplyWarnings(s, l)].map((w) => w.code);

test("معامل العبوة = حبات العبوة ÷ حبات الوحدة، والناقص null بدون افتراض", () => {
  assert.deepEqual({ ...c.olvPackFactor("1000", "2") }, { factor: 500, rounded: false });
  assert.deepEqual({ ...c.olvPackFactor(100, 3) }, { factor: 33.333, rounded: true });
  for (const [a, b] of [["", 2], [1000, ""], [0, 2], [-5, 2], ["x", 2]]) assert.equal(c.olvPackFactor(a, b), null);
});
test("تنبيهات الطقم: بدون معامل وبدون تكلفة وسالب، وبتختفي لما يكمّل", () => {
  const s = { unit: "طقم", current_stock: -3, unit_price: null };
  assert.deepEqual(codes(s, true), ["negative", "no_cost", "no_factor"]);
  assert.deepEqual(codes({ ...s, current_stock: 0, unit_price: 0.02, purchase_unit: "عبوة", purchase_unit_factor: 500 }, true), []);
});
test("مستلزم بالقطعة مش مربوط بالبيع ما بيطلع عليه تنبيه تكلفة", () => {
  assert.deepEqual(codes({ unit: "قطعة", current_stock: 5, unit_price: null }, false), []);
  assert.deepEqual(codes({ unit: "قطعة", current_stock: 5, unit_price: null }, true), ["no_cost"]);
});
