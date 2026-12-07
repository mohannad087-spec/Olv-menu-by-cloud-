// اختبارات «الرفيق عايش» (accounting/assets/bot-alive.js): فترة اليوم، الدغدغة، الرمي، الترحيب.
import test from "node:test";
import assert from "node:assert/strict";
import { loadBrowserScripts } from "./helpers.mjs";

const A = loadBrowserScripts("bot-alive.js");

test("فترة اليوم حسب ساعة عمّان", () => {
  assert.equal(A.olvAliveTod(6), "early");
  assert.equal(A.olvAliveTod(9), "peak");
  assert.equal(A.olvAliveTod(12), "peak");
  assert.equal(A.olvAliveTod(15), "day");
  assert.equal(A.olvAliveTod(20), "calm");
  assert.equal(A.olvAliveTod(23), "night");
  assert.equal(A.olvAliveTod(2), "night");
});

test("الدغدغة: لفّتين حوالين الرفيق بسرعة بتضحّكه، ولفّة وحدة لا", () => {
  const c = { x: 100, y: 100 };
  const run = (turns, ms) => {
    let s = null, tickled = false;
    const steps = Math.round(turns * 24);
    for (let i = 0; i <= steps; i++) {
      const a = (i / 24) * 2 * Math.PI;
      s = A.olvAliveSpin(s, { x: c.x + 60 * Math.cos(a), y: c.y + 60 * Math.sin(a) }, c, (i / steps) * ms);
      if (s.tickled) tickled = true;
    }
    return tickled;
  };
  assert.equal(run(2.2, 1200), true);
  assert.equal(run(1.2, 800), false);
  assert.equal(run(2.2, 6000), false); // بطيء كتير = مش دغدغة
});

test("الدغدغة بتشتغل كمان بنص لفّة رايح جاي (الرفيق لازق بطرف الشاشة)", () => {
  const c = { x: 1150, y: 400 };
  let s = null, tickled = false, t = 0;
  for (let k = 0; k < 4; k++) for (let i = 0; i <= 12; i++) {
    const a = Math.PI / 2 + ((k % 2 ? 12 - i : i) / 12) * Math.PI; // النص الشمال بس
    s = A.olvAliveSpin(s, { x: c.x + 70 * Math.cos(a), y: c.y + 70 * Math.sin(a) }, c, (t += 25));
    if (s.tickled) tickled = true;
  }
  assert.equal(tickled, true);
});

test("الدغدغة بتنمسح إذا الماوس بعّد", () => {
  const s = A.olvAliveSpin({ last: 1, sum: 10, at: 0 }, { x: 500, y: 500 }, { x: 100, y: 100 }, 100);
  assert.equal(s.sum, 0);
  assert.equal(s.tickled, false);
});

test("الرمي: بيرتد عن الطرف وبيوقف مع الاحتكاك", () => {
  const box = { minX: 0, maxX: 200, minY: 0, maxY: 200 };
  let p = { x: 190, y: 100, vx: 1, vy: 0 };
  p = A.olvAliveFlingStep(p, box, 16);
  assert.equal(p.hit, true);
  assert.equal(p.x, 200);
  assert.ok(p.vx < 0, "رجع لورا");
  let n = 0;
  while (!p.done && n < 2000) { p = A.olvAliveFlingStep(p, box, 16); n++; }
  assert.ok(p.done, "وقف");
  assert.ok(p.x >= 0 && p.x <= 200 && p.y >= 0 && p.y <= 200, "ضل جوّا الشاشة");
});

test("الترحيب: بالاسم، وبيشتاق إذا غبت يومين أو أكتر", () => {
  const a = A.olvAliveWelcome({ name: "مهند العلي", lastSeen: "2026-12-06", today: "2026-12-07", hour: 9 });
  assert.equal(a.miss, false);
  assert.match(a.text, /صباح الخير يا مهند!/);
  const b = A.olvAliveWelcome({ name: "مهند", lastSeen: "2026-12-04", today: "2026-12-07", hour: 15 });
  assert.equal(b.miss, true);
  assert.match(b.text, /اشتقتلك! صرلك 3 أيام/);
  const c = A.olvAliveWelcome({ name: "", lastSeen: null, today: "2026-12-07", hour: 20 });
  assert.equal(c.miss, false);
  assert.match(c.text, /^مسا الخير!/);
});
