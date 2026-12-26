// تقرير تكلفة الطعام: السطور الملغية والفواتير الملغية برّا، والإضافات جوّا
import test from "node:test";
import assert from "node:assert/strict";
import { loadBrowserScripts } from "./helpers.mjs";

const c = loadBrowserScripts("finance-calc.js");
const line = (extra = {}) => ({ product_id: "p1", product_name: "برغر", qty: 1, unit_price: 3, addons_total: 0, status: "completed", sales_entries: { status: "completed" }, ...extra });

test("سطر ملغي أو فاتورة ملغية كاملة ما بينحسبوا", () => {
  const m = c.olvSoldByProduct([line({ qty: 2 }), line({ status: "voided" }), line({ sales_entries: { status: "voided" } })]);
  assert.deepEqual({ ...m.get("p1") }, { name: "برغر", q: 2, rev: 6 });
});

test("الإضافة للوحدة الوحدة، فبتنضرب بالكمية (والأرقام ممكن تيجي نصوص)", () => {
  const m = c.olvSoldByProduct([line({ qty: "2", unit_price: "3.00", addons_total: "0.50" })]);
  assert.equal(m.get("p1").rev, 7);
});

test("سطر بدون صنف بيتجاهله، وقائمة فاضية بترجع فاضية", () => {
  assert.equal(c.olvSoldByProduct([line({ product_id: null })]).size, 0);
  assert.equal(c.olvSoldByProduct(null).size, 0);
});
