// اختبارات «الرفيق بيتعلّم وبيتوقّع» (accounting/assets/bot-predict.js)
import test from "node:test";
import assert from "node:assert/strict";
import { loadBrowserScripts } from "./helpers.mjs";

const P = loadBrowserScripts("finance-calc.js", "bot-brain.js", "bot-predict.js");
const plain = (v) => JSON.parse(JSON.stringify(v));
const today = "2026-12-06"; // أحد
const shift = (n) => { const t = new Date(today + "T12:00:00Z"); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };

// يوم وهمي: 100 دينار موزّعة بالتساوي من الساعة 5 لـ 20 تجاري (8 الصبح لـ 11 المسا بعمّان)، 10 طلبات بالساعة
function day(total = 100) {
  const h = Array(24).fill(0), c = Array(24).fill(0);
  for (let i = 5; i < 21; i++) { h[i] = total / 16; c[i] = 10; }
  return { total, n: 160, voids: 0, voidAmt: 0, disc: 0, h, c };
}
const mkDays = (fn) => { const d = {}; for (let i = 1; i <= 35; i++) d[shift(-i)] = day(fn ? fn(shift(-i)) : 100); return d; };

test("نمط الساعات بينحسب من created_at بأرقام اليوم", () => {
  const s = plain(P.olvBrainDayStats([
    { entry_date: today, status: "paid", cash_amount: 5, created_at: "2026-12-06T09:10:00Z" },
    { entry_date: today, status: "paid", card_amount: 3, created_at: "2026-12-06T09:50:00Z" },
  ]));
  assert.equal(s[today].h[9], 8);
  assert.equal(s[today].c[9], 2);
});

test("وتيرة اليوم: نص النهار ومبيعات ربع العادة = تنبيه «أضعف من العادة»", () => {
  const nowMin = 13 * 60; // نص النهار التجاري (8 ساعات من 16 = 50%)
  const r = plain(P.olvPredPace({ days: mkDays(), today, nowMin, soFar: 30 }));
  assert.equal(r.typical, 100);
  assert.equal(r.expected, 68.73); // 30 + 50 × √0.6
  assert.equal(r.pct, -31);
  assert.equal(r.alert.key, `pace:${today}:low`);
  assert.match(r.alert.text, /الأحد/);
});

test("وتيرة اليوم: ماشي عادي = ولا تنبيه، وقبل 9 الصبح ما بيحكم", () => {
  assert.equal(plain(P.olvPredPace({ days: mkDays(), today, nowMin: 13 * 60, soFar: 50 })).alert, undefined);
  assert.equal(P.olvPredPace({ days: mkDays(), today, nowMin: 5 * 60, soFar: 1 }), null);
});

test("وتيرة اليوم: كل ما تتجاهله بيصير أصعب يطلع (حساسية)", () => {
  const log = [1, 2, 3, 4].map(() => ({ type: "pace", at: Date.now() }));
  const sens = P.olvPredSens(log, "pace");
  assert.equal(sens, 1.6);
  // -26% بيطلع بالعادي، وبعد التجاهل لا
  assert.ok(plain(P.olvPredPace({ days: mkDays(), today, nowMin: 13 * 60, soFar: 33 })).alert);
  assert.equal(plain(P.olvPredPace({ days: mkDays(), today, nowMin: 13 * 60, soFar: 33, sens })).alert, undefined);
});

test("هدوء غريب: ولا طلب من 50 دقيقة والعادة 10 بالساعة = تنبيه مهم", () => {
  const a = plain(P.olvPredQuiet({ days: mkDays(), today, nowMin: 10 * 60 + 50, lastSaleMin: 10 * 60, soldToday: 40 }));
  assert.equal(a.sev, "high");
  assert.match(a.text, /50 دقيقة/);
  assert.equal(P.olvPredQuiet({ days: mkDays(), today, nowMin: 10 * 60 + 20, lastSaleMin: 10 * 60, soldToday: 40 }), null);
  // ساعة هادية أصلاً (الفجر) = ولا تنبيه
  assert.equal(P.olvPredQuiet({ days: mkDays(), today, nowMin: 2 * 60 + 50, lastSaleMin: 60, soldToday: 3 }), null);
});

test("إيقاع الشراء: بطاطا كل 3 أيام وآخر مرة قبل 4 = قربت تخلص، والبيض وقته لسا", () => {
  const buys = [
    ...[-13, -10, -7, -4].map((n) => ({ item_name: "بطاطا", ingredient_id: "p", quantity: 5, created_at: shift(n) })),
    ...[-21, -14, -7, -1].map((n) => ({ item_name: "بيض", ingredient_id: "e", quantity: 3, created_at: shift(n) })),
    // مادة بطّلت تشتريها من زمان = ما بنزعج فيها
    ...[-80, -77, -74, -71].map((n) => ({ item_name: "قديم", ingredient_id: "o", created_at: shift(n) })),
  ];
  const r = plain(P.olvPredRestock({ buys, today }));
  assert.equal(r.rhythm.length, 3);
  assert.deepEqual(r.due.map((x) => x.name), ["بطاطا"]);
  assert.match(r.alert.text, /بطاطا \(كل 3 أيام تقريباً، آخر مرة قبل 4\)/);
});

test("الدرج: 7 من 10 ناقص = تنبيه بعد الظهر لو لسا ما تقفّل", () => {
  const closings = [-12, -8, -30, -6, -20, -9, -15, 2, 0, 1].map((x, i) => ({ closing_date: shift(-(i + 1)), difference: x }));
  const r = plain(P.olvPredDrawer({ closings, today, nowMin: 14 * 60 }));
  assert.equal(r.short, 7);
  assert.ok(r.alert);
  assert.match(r.alert.text, /7 منهم/);
  assert.equal(plain(P.olvPredDrawer({ closings: [...closings, { closing_date: today, difference: 0 }], today, nowMin: 14 * 60 })).alert, undefined);
  const good = closings.map((c) => ({ ...c, difference: 0.5 }));
  assert.equal(plain(P.olvPredDrawer({ closings: good, today, nowMin: 14 * 60 })).alert, undefined);
});

test("مصروف أكبر من العادة: ثلج 15 والعادة 3 = تنبيه، والرواتب برّا", () => {
  const cats = new Map([["ice", "ثلج"], ["sal", "رواتب وأجور"]]);
  const hist = [-1, -2, -3, -4, -5].flatMap((n) => [{ expense_date: shift(n), amount: 3, category_id: "ice" }, { expense_date: shift(n), amount: 20, category_id: "sal" }]);
  const todayExp = [{ expense_date: today, amount: 15, category_id: "ice" }, { expense_date: today, amount: 300, category_id: "sal" }];
  const a = plain(P.olvPredExpense({ hist, todayExp, today, catNames: cats }));
  assert.equal(a.length, 1);
  assert.match(a[0].text, /ثلج/);
  assert.equal(plain(P.olvPredExpense({ hist, todayExp: [{ expense_date: today, amount: 5, category_id: "ice" }], today, catNames: cats })).length, 0);
});

test("بيصحّح حاله: توقّع 100 والحقيقة 120 كل يوم = بيرفع توقّعاته 20%", () => {
  let m = null;
  for (let i = 1; i <= 5; i++) m = P.olvPredRecord(m, shift(-i), "fc", 100);
  const days = mkDays(() => 120);
  m = plain(P.olvPredLearn(m, { days, today }));
  assert.equal(m.bias, 1.2);
  assert.equal(m.n, 5);
  assert.equal(m.acc, 83);
  const f = plain(P.olvBrainForecast({ days: mkDays(), today, bias: m.bias }));
  assert.equal(f.avg, 120);
  assert.equal(f.raw, 100);
});

test("بيصحّح حاله: أقل من 3 أيام = ما بيغيّر إشي، والتصحيح محصور", () => {
  let m = P.olvPredRecord(null, shift(-1), "fc", 100);
  assert.equal(P.olvPredLearn(m, { days: mkDays(() => 300), today }).bias, 1);
  for (let i = 2; i <= 4; i++) m = P.olvPredRecord(m, shift(-i), "fc", 100);
  assert.equal(P.olvPredLearn(m, { days: mkDays(() => 300), today }).bias, 1.25);
});

test("شو تعلّمت عنكم: أقوى وقت، أقوى يوم، إيقاع الشراء، الدرج", () => {
  const days = mkDays((d) => (new Date(d + "T12:00:00Z").getUTCDay() === 5 ? 200 : 100));
  const lines = P.olvPredInsights({ days, today, rhythm: [{ name: "بطاطا", gap: 3, times: 9 }], drawer: { n: 10, short: 7, avgShort: -14 }, model: null });
  const txt = lines.join("\n");
  assert.match(txt, /أقوى يوم: الجمعة/);
  assert.match(txt, /بطاطا كل 3 أيام/);
  assert.match(txt, /7 من آخر 10/);
  assert.match(txt, /لسا عم بتعلّم/);
});

test("ساعة اليوم التجاري لنص مفهوم", () => {
  assert.equal(P.olvPHourLabel(8), "11 الصبح");
  assert.equal(P.olvPHourLabel(17), "8 المسا");
});
