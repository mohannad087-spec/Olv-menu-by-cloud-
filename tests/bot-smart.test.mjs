// اختبارات «الرفيق أذكى» (accounting/assets/bot-smart.js)
import test from "node:test";
import assert from "node:assert/strict";
import { loadBrowserScripts } from "./helpers.mjs";

const S = loadBrowserScripts("bot-smart.js");
const plain = (v) => JSON.parse(JSON.stringify(v));

// يوم وهمي: مبيعات بالساعات 5..9 (8 الصبح لـ 1 الظهر بعمّان)
function dayOf({ perHour = 20, orders = 4, items = { "قهوة": { qty: 10, rev: 15 }, "شاورما": { qty: 6, rev: 30 } }, cashiers = { "الكاشير": 100 } } = {}) {
  const hours = Array(24).fill(0);
  for (let h = 5; h < 10; h++) hours[h] = perHour;
  return { total: perHour * 5, orders: orders * 5, hours, items, cashiers };
}

test("ليش؟ يوم طبيعي (فرق أقل من 8%) = «طبيعي» بدون تفاصيل", () => {
  const r = plain(S.olvSmartWhy({ today: dayOf({ perHour: 19.5 }), past: [dayOf(), dayOf()], nowHour: 10 }));
  assert.equal(r.normal, true);
  assert.match(r.text, /طبيعي/);
});

test("ليش؟ طلبات أقل = السبب الأكبر ناس أقل، والصنف اللي ما انباع بيطلع", () => {
  const today = dayOf({ perHour: 10, orders: 2, items: { "قهوة": { qty: 10, rev: 15 } } });
  today.hours[6] = 0; today.hours[7] = 20; // ساعة 9-10 الصبح فاضية
  const r = plain(S.olvSmartWhy({ today, past: [dayOf(), dayOf(), dayOf()], nowHour: 10 }));
  assert.ok(r.down);
  assert.match(r.text, /ناس أقل/);
  assert.equal(r.items[0].name, "شاورما");
  assert.match(r.text, /ما انباع ولا شاورما/);
  assert.equal(r.hours[0].h, 6);
  assert.match(r.hours[0].label, /9-10 ص/);
});

test("ليش؟ نفس عدد الطلبات بس الطلب أصغر = السبب الطلب الواحد", () => {
  const today = dayOf({ perHour: 12, orders: 4 });
  const r = plain(S.olvSmartWhy({ today, past: [dayOf()], nowHour: 10 }));
  assert.match(r.text, /الطلب الواحد صار أصغر/);
});

test("ليش؟ ساعة العمل بتتحوّل لساعة عمّان (+3)", () => {
  assert.equal(S.olvSHourLabel(0), "3-4 ص");
  assert.equal(S.olvSHourLabel(9), "12-1 م");
  assert.equal(S.olvSHourLabel(20), "11-12 م");
});

// هندسة المنيو
const mk = (id, qty, unit, cost) => ({ s: { product_id: id, product_name: id, qty, revenue: qty * unit }, c: [id, { cost, complete: true }], p: [id, unit] });
function menuOf(list, extra = []) {
  return plain(S.olvSmartMenu({ sales: [...list.map((x) => x.s), ...extra], costs: new Map(list.map((x) => x.c)), prices: new Map(list.map((x) => x.p)), names: new Map() }));
}

test("هندسة المنيو: نجمة، حصان (مع سعر مقترح)، لغز، وضعيف", () => {
  const m = menuOf([
    mk("star", 300, 3, 0.8),   // مطلوب + ربح 2.2
    mk("horse", 300, 1, 0.6),  // مطلوب + ربح 0.4 وتكلفته 60%
    mk("puzzle", 20, 5, 1),    // قليل + ربح 4
    mk("dog", 20, 1, 0.7),     // قليل + ربح 0.3
  ], [{ product_id: "nocost", product_name: "بلا تكلفة", qty: 50, revenue: 100 }]);
  assert.equal(m.stars[0].id, "star");
  assert.equal(m.horses[0].id, "horse");
  assert.equal(m.puzzles[0].id, "puzzle");
  assert.equal(m.dogs[0].id, "dog");
  assert.equal(m.noCost.length, 1);
  // سعر مقترح: ما بيزيد أكتر من 25% مرة وحدة، ومقرّب لربع دينار
  assert.equal(m.horses[0].suggest, 1.25);
  assert.ok(Math.abs(m.horses[0].gain - 75) < 1e-9);
  const t = S.olvSmartMenuText(m);
  assert.match(t, /غلّيها شوي: horse من 1.00 لـ 1.25/);
  assert.match(t, /1 صنف انباع بدون تكلفة/);
});

test("هندسة المنيو: صنف تكلفته أعلى من سعره = «بتخسر فيها»، وتكلفة خيالية = «غالباً غلط» وما بتدخل", () => {
  const m = menuOf([mk("a", 300, 3, 0.8), mk("b", 300, 1, 0.3), mk("c", 20, 5, 1), mk("d", 20, 1, 0.7), mk("loser", 400, 1, 1.3), mk("crazy", 8, 1, 24.78)]);
  assert.deepEqual(m.loss.map((r) => r.id), ["loser"]);
  assert.deepEqual(m.suspect.map((r) => r.id), ["crazy"]);
  assert.ok(!m.rows.some((r) => r.id === "crazy"));
  const t = S.olvSmartMenuText(m);
  assert.match(t, /بتخسر فيها.*loser سعرها 1.00 وتكلفتها 1.30/);
  assert.match(t, /غالباً الوصفة أو سعر مادة غلط.*crazy \(24.78 مقابل 1.00\)/);
  // حصان بسعر أقل من دينار: بيتقرّب لـ 5 قروش
  const k = menuOf([mk("a", 300, 3, 0.8), mk("kiva", 300, 0.75, 0.28), mk("c", 20, 5, 1), mk("d", 20, 1, 0.7)]);
  assert.equal(k.horses[0].suggest, 0.85);
});

test("هندسة المنيو: أقل من 4 أصناف إلها تكلفة = بيطلب تكميل الوصفات", () => {
  const m = menuOf([mk("a", 10, 2, 1), mk("b", 10, 2, 1)]);
  assert.equal(m.few, true);
  assert.match(S.olvSmartMenuText(m), /كمّل وصفاتهم/);
});

test("متى بتخلص: الاستهلاك من الوصفة × البيع، والرصيد السالب لحاله", () => {
  const r = plain(S.olvSmartRunout({
    ingredients: [
      { id: "milk", name: "حليب", unit: "لتر", current_stock: 6 },
      { id: "beans", name: "بن", unit: "كغ", current_stock: 50 },
      { id: "neg", name: "خبز", unit: "حبة", current_stock: -4 },
      { id: "unused", name: "ملح", unit: "كغ", current_stock: 0 },
    ],
    recipes: [
      { product_id: "latte", ingredient_id: "milk", quantity: 0.25 },
      { product_id: "latte", ingredient_id: "beans", quantity: 0.02 },
      { product_id: "sand", ingredient_id: "neg", quantity: 1 },
    ],
    sales: [{ product_id: "latte", qty: 112 }, { product_id: "sand", qty: 28 }],
    days: 14,
  }));
  // حليب: 112 × 0.25 / 14 = 2 لتر باليوم → 6 لتر = 3 أيام. بن: 0.16 كغ/يوم → 312 يوم (مش قريب)
  assert.equal(r.soon.length, 1);
  assert.equal(r.soon[0].name, "حليب");
  assert.equal(r.soon[0].daysLeft, 3);
  assert.deepEqual(r.negative.map((x) => x.name), ["خبز"]); // الملح ما بينباع: ما بيطلع
  const t = S.olvSmartRunoutText(r);
  assert.match(t, /حليب: باقي 6 لتر، بيكفي 3 يوم/);
  assert.match(t, /جردهم/);
});

// كشف التلاعب
const ex = (profile_id, kind, n, amount, hours = 100) => ({ profile_id, kind, n, amount, hours });
const tot = (kind, n, amount) => ({ profile_id: null, kind, n, amount, hours: null });

test("كشف التلاعب: موظف بيرتفع معه العجز 4× بيطلع، والمالك/المدير ما بيطلعوا", () => {
  const exposure = [
    tot("sales", 0, 10000), tot("short", 16, 336), tot("item_void", 100, 1000),
    ex("A", "sales", 0, 4000), ex("A", "short", 12, 289), ex("A", "item_void", 45, 450),
    ex("B", "sales", 0, 5000), ex("B", "short", 3, 30), ex("B", "item_void", 45, 400),
    ex("O", "sales", 0, 5000), ex("O", "short", 10, 200),
    ex("C", "sales", 0, 300, 10), ex("C", "short", 5, 60, 10), // أقل من 30 ساعة: ما بينحسب
  ];
  const profiles = [{ id: "A", full_name: "سامي", role: "staff" }, { id: "B", full_name: "رامي", role: "staff" }, { id: "O", full_name: "المالك", role: "owner" }, { id: "C", full_name: "جديد", role: "staff" }];
  const f = plain(S.olvSmartFraud({ exposure, profiles }));
  // A: 12/4000 مقابل 4/6000 = 4.5×
  const a = f.rows.find((r) => r.id === "A" && r.kind === "short");
  assert.equal(a.lift, 4.5);
  assert.deepEqual(f.flags.map((r) => r.id + ":" + r.kind), ["A:short"]);
  // إلغاءات مجموعها كله تافه (أقل من 50 دينار) ما بتنبّه حتى لو النسبة عالية
  const f2 = plain(S.olvSmartFraud({ exposure: [...exposure, tot("late_void", 68, 25.75), ex("A", "late_void", 49, 11)], profiles }));
  assert.ok(f2.rows.some((r) => r.id === "A" && r.kind === "late_void" && r.lift > 3 && !r.flag));
  assert.ok(!f.rows.some((r) => r.id === "O" || r.id === "C"));
  const t = S.olvSmartFraudText(f);
  assert.match(t, /مش اتهام/);
  assert.match(t, /لما سامي بالدوام: عجز الدرج 4.5×/);
  assert.match(t, /حسابه الخاص/);
});

test("كشف التلاعب: بدون بصمات = رسالة واضحة، وبدون إشارات = «ما لقيت»", () => {
  assert.match(S.olvSmartFraudText(plain(S.olvSmartFraud({ exposure: [], profiles: [] }))), /ما في بصمات/);
  const f = plain(S.olvSmartFraud({ exposure: [tot("sales", 0, 1000), tot("short", 4, 20), ex("A", "sales", 0, 500), ex("A", "short", 2, 10)], profiles: [{ id: "A", full_name: "سامي", role: "staff" }] }));
  assert.match(S.olvSmartFraudText(f), /ما لقيت/);
});

test("خطة اليوم: أعلى 3، واحد من كل نوع، والمستعجل أول", () => {
  const plan = plain(S.olvSmartPlan({
    highAlerts: 2,
    runout: { soon: [{ name: "حليب", daysLeft: 0.5 }, { name: "بن", daysLeft: 2 }], negative: [] },
    drawerShortYesterday: 12,
    dues: [{ name: "إيجار", amount: 300, days: 1 }],
    menu: { few: false, horses: [{ name: "لاتيه", price: 2, suggest: 2.3, gain: 30 }], puzzles: [] },
  }));
  assert.equal(plan.length, 3);
  assert.deepEqual(plan.map((x) => x.t), ["stock", "alerts", "drawer"]);
  assert.match(plan[0].text, /اطلب حليب اليوم: بيكفي أقل من يوم \(و1 مواد كمان قربت\)/);
  assert.deepEqual(plain(S.olvSmartPlan({})), []);
});

test("المصاريف الشهرية الجاية خلال يومين (وآخر الشهر إذا اليوم 31 بشهر أقصر)", () => {
  const r = plain(S.olvSmartDues([
    { name: "إيجار", amount: 300, day_of_month: 10, is_active: true },
    { name: "نت", amount: 20, day_of_month: 31, is_active: true },
    { name: "قديم", amount: 50, day_of_month: 9, is_active: false },
    { name: "بعيد", amount: 50, day_of_month: 20 },
  ], "2026-11-29"));
  assert.deepEqual(r.map((x) => x.name + ":" + x.days), ["نت:1"]); // 31 بنوفمبر = 30
  const r2 = plain(S.olvSmartDues([{ name: "إيجار", amount: 300, day_of_month: 10 }], "2026-12-09"));
  assert.deepEqual(r2, [{ name: "إيجار", amount: 300, days: 1 }]);
});

test("تقرير المخزون اليومي: الانصراف من الوصفات، المشتريات، السالب، آخر جرد، والتعلّم من الفروقات", () => {
  const today = "2026-12-10";
  const r = plain(S.olvSmartStockDaily({
    today,
    ingredients: [
      { id: "milk", name: "حليب", unit: "لتر", unit_price: 0.85, current_stock: 20 },
      { id: "nes", name: "نسكافيه", unit: "كغ", unit_price: 5, current_stock: -3 },
      { id: "salt", name: "ملح", unit: "كغ", unit_price: 0.2, current_stock: 5 },
    ],
    recipes: [
      { product_id: "latte", ingredient_id: "milk", quantity: 0.25 },
      { product_id: "nesc", ingredient_id: "nes", quantity: 0.02 },
    ],
    sales7: [{ product_id: "latte", product_name: "لاتيه", qty: 280 }, { product_id: "nesc", product_name: "نسكافيه", qty: 350 }, { product_id: "toast", product_name: "توست", qty: 40 }],
    salesY: [{ product_id: "latte", qty: 40 }, { product_id: "nesc", qty: 50 }],
    buysY: [{ ingredient_id: "milk", quantity: 12 }],
    counts: [
      { item_id: "milk", delta: -1, created_at: "2026-11-26T20:00:00Z" },
      { item_id: "milk", delta: -1.5, created_at: "2026-12-03T20:00:00Z" },  // 7 أيام × 10 لتر = 70، ناقص 1.5 (2%)
      { item_id: "milk", delta: -20, created_at: "2026-12-10T08:00:00Z" },   // 6.5 يوم × 10 = 65، ناقص 20 (31%)
    ],
  }));
  // حليب: 280 × 0.25 / 7 = 10 لتر باليوم، قيمته أعلى من النسكافيه
  assert.deepEqual(r.items.map((x) => x.name), ["حليب", "نسكافيه"]); // الملح ما بينصرف
  const m = r.items[0];
  assert.equal(m.perDay, 10);
  assert.equal(m.usedY, 10);
  assert.equal(m.boughtY, 12);
  assert.equal(m.daysLeft, 2);
  assert.equal(m.countedToday, true);
  assert.equal(m.drift, 11); // متوسط 1% و2% و31%
  assert.equal(r.items[1].bad, true);
  assert.deepEqual(r.due.map((x) => x.name), ["نسكافيه"]);
  assert.deepEqual(r.noRecipe.map((x) => x.name), ["توست"]);
  const t = S.olvSmartStockText(r);
  assert.match(t, /حليب: انصرف مبارح 10 لتر، وانشرى 12\. باقي 20 لتر = 2 يوم\. انعدّ اليوم: ناقص 20/);
  assert.match(t, /بالعادة بتنقص 11% أكتر من الوصفة/);
  assert.match(t, /نسكافيه: .*سالب، يعني لازم ينعدّ/);
  assert.match(t, /بدون وصفة.*توست \(40\)/);
  assert.match(t, /عدّ هدول 1 اليوم/);
  // خطة اليوم بتحط الجرد مع رابط للمواد بس
  const plan = plain(S.olvSmartPlan({ stock: r }));
  assert.equal(plan[0].t, "count");
  assert.equal(plan[0].href, "stock-count.html?only=ingredient:nes");
});
