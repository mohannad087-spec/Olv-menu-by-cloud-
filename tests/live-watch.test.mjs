// اختبارات «عين الرفيق» (accounting/assets/live-watch.js): التنبيهات الحيّة، مزاج اليوم، ملخص الصبح، تذكير تقفيل الدرج.
import test from "node:test";
import assert from "node:assert/strict";
import { loadBrowserScripts } from "./helpers.mjs";

const L = loadBrowserScripts("finance-calc.js", "audit-checks.js", "live-watch.js");
const plain = (v) => JSON.parse(JSON.stringify(v));
const today = "2026-12-06";
const now = Date.parse("2026-12-06T18:00:00Z");
const sup = new Map([["s1", "حلويات العزامي"], ["s2", "نستليه"]]);
const base = { today, now, closings: [], salesYesterday: [], payments: [], invoices: [], expenses: [], balances: [], supplierNames: sup, categoryNames: new Map(), salaryCategoryIds: new Set(), linkedExpenseIds: new Set(), openTabs: [], openShifts: [] };
const alerts = (d) => plain(L.olvLiveAlerts({ ...base, ...d }));

test("ولا شي غلط: ولا تنبيه", () => {
  assert.deepEqual(alerts({ balances: [{ supplier_id: "s1", balance: 120 }] }), []);
});

test("دفعات مورّد متشابهة: تنبيه للمراجعة ومفتاح ثابت", () => {
  const payments = [
    { id: "p1", supplier_id: "s1", amount: 50, transaction_date: today },
    { id: "p2", supplier_id: "s1", amount: 50, transaction_date: today },
  ];
  const a = alerts({ payments });
  assert.equal(a.length, 1);
  assert.equal(a[0].sev, "mid");
  assert.match(a[0].text, /حلويات العزامي/);
  assert.equal(a[0].fix.act, undefined);
  assert.equal(a[0].fix.href, "suppliers.html");
  assert.equal(a[0].key, alerts({ payments })[0].key);
});

test("عجز بالدرج اليوم بيطلع، وعجز قبل 3 أيام ما بيطلع (موجود بالمدقق)", () => {
  const a = alerts({ closings: [
    { closing_date: today, created_at: today + "T20:00:00Z", expected_closing: 100, actual_closing: 92, difference: -8 },
    { closing_date: "2026-12-03", created_at: "2026-12-03T20:00:00Z", expected_closing: 100, actual_closing: 80, difference: -20 },
  ] });
  assert.equal(a.length, 1);
  assert.match(a[0].text, /عجز يوم 2026-12-06/);
});

test("التنبيه الحي للدرج بياخد آخر تقفيل، والمدقق بيحتفظ بكل التقفيلات", () => {
  const previous = { closing_date: today, created_at: today + "T20:00:00Z", expected_closing: 100, actual_closing: 92, difference: -8 };
  const newer = { closing_date: today, created_at: today + "T21:00:00Z", expected_closing: 92, actual_closing: 92, difference: 0 };
  assert.equal(alerts({ closings: [newer, previous] }).length, 0);
  assert.equal(L.olvRunAudit({ ...base, closings: [newer, previous] }).findings[0].count, 1);
});

test("تصنيف نفس التنبيه بين الرفيق والمدقق بيمشي مع التجاهل الحالي والقديم", () => {
  const invoices = [{ id: "i1", supplier_id: "s2", invoice_no: "88", invoice_date: "2026-06-12", created_at: today + "T09:00:00Z", total_amount: 40, status: "active" }];
  const live = alerts({ invoices })[0];
  const audit = L.olvRunAudit({ ...base, invoices });
  assert.equal(live.auditKey, "date_typos:i1");
  for (const k of [live.auditKey, "live:" + live.key]) {
    assert.equal(L.olvAuditApplyIgnores(audit, [{ k, t: "right" }]).findings.length, 0);
  }
});

test("فاتورة انكتب تاريخها غلط وقت الإدخال: تنبيه مع تصحيح التاريخ", () => {
  const a = alerts({ invoices: [{ id: "i1", supplier_id: "s2", invoice_no: "88", invoice_date: "2026-06-12", created_at: today + "T09:00:00Z", total_amount: 40, status: "active" }] });
  assert.equal(a.length, 1);
  assert.equal(a[0].fix.act.kind, "invoice_date");
  assert.equal(a[0].fix.act.to, "2026-12-06");
});

test("دين مورّد فوق الحد بينبّه، ولما يزيد 100 كمان بيتغيّر المفتاح", () => {
  const a1 = alerts({ balances: [{ supplier_id: "s1", balance: 320 }] });
  const a2 = alerts({ balances: [{ supplier_id: "s1", balance: 350 }] });
  const a3 = alerts({ balances: [{ supplier_id: "s1", balance: 410 }] });
  assert.equal(a1.length, 1);
  assert.match(a1[0].text, /320\.00/);
  assert.equal(a1[0].key, a2[0].key);
  assert.notEqual(a1[0].key, a3[0].key);
  assert.equal(alerts({ balances: [{ supplier_id: "s1", balance: 320 }], debtLimit: 500 }).length, 0);
});

test("بصمة مفتوحة 13 ساعة بتنبّه، و5 ساعات لأ", () => {
  const a = alerts({ openShifts: [
    { id: "x1", name: "زيد", since: new Date(now - 13 * 3600e3).toISOString() },
    { id: "x2", name: "لؤي", since: new Date(now - 5 * 3600e3).toISOString() },
  ] });
  assert.equal(a.length, 1);
  assert.match(a[0].text, /زيد/);
});

test("طاولة مفتوحة من مبارح بتنبّه، وطاولة اليوم لأ", () => {
  const a = alerts({ openTabs: [{ id: "t1", entry_date: "2026-12-05", status: "completed", order_no: 4, table_number: "7" }, { id: "t2", entry_date: today, status: "completed" }] });
  assert.equal(a.length, 1);
  assert.equal(a[0].key, "open_tab:t1");
});

test("مبارح فيه كاش وما انقفل الدرج: تنبيه", () => {
  const a = alerts({ salesYesterday: [{ id: "y1", entry_date: "2026-12-05", created_at: "2026-12-05T15:00:00Z", status: "completed", tab_open: false, cash_amount: 40 }] });
  assert.equal(a.length, 1);
  assert.match(a[0].title, /تقفيل/);
});

test("olvLiveFresh: بيرجّع الجديد بس وبينظّف القديم", () => {
  const list = [{ key: "a" }, { key: "b" }];
  const r = plain(L.olvLiveFresh(list, { a: now - 1000, old: now - 8 * 864e5 }, now));
  assert.deepEqual(r.fresh.map((x) => x.key), ["b"]);
  assert.deepEqual(Object.keys(r.seen), ["a"]);
});

test("ما بيعيد نفس الموضوع لما يزيد العدّاد أو ييجي يوم جديد", () => {
  assert.equal(L.olvLiveTopic("cashier_voids:2026-12-09:5"), "cashier_voids");
  assert.equal(L.olvLiveTopic("low_stock:2026-12-09:3"), "low_stock");
  assert.equal(L.olvLiveTopic("exp_spike:2026-12-09:cat1"), "exp_spike:cat1");
  assert.equal(L.olvLiveTopic("drawer_diff:abc|2026-12-09|-4.5"), "drawer_diff:abc|2026-12-09|-4.5");
  assert.equal(L.olvLiveStable("cashier_voids:2026-12-09:6"), "cashier_voids:2026-12-09");
  assert.equal(L.olvLiveStable("low_stock:2026-12-10:4"), "low_stock");
  const seen = { cashier_voids: now - 3600e3, low_stock: now - 30 * 3600e3, quiet: now - 4 * 3600e3, "dup:x": now - 2 * 864e5 };
  const r = plain(L.olvLiveFresh([
    { key: "cashier_voids:2026-12-09:6", sev: "mid" }, // انحكى قبل ساعة: لا
    { key: "low_stock:2026-12-10:4", sev: "low" },     // بطيء، انحكى قبل 30 ساعة: لا (3 أيام)
    { key: "quiet:2026-12-09:14", sev: "high" },       // مهم، قبل 4 ساعات: آه
    { key: "dup:x", sev: "mid" },                      // غلط محدّد قبل يومين: لا (أسبوع)
    { key: "pace:2026-12-09:low", sev: "mid" },        // جديد: آه
  ], seen, now));
  assert.deepEqual(r.fresh.map((x) => x.key), ["quiet:2026-12-09:14", "pace:2026-12-09:low"]);
});

test("مزاج اليوم: أعلى من العادة لنفس الوقت، ورقم قياسي، وهادي", () => {
  const past = { "2026-11-29": [[600, 100], [1200, 200]], "2026-11-22": [[600, 100], [1200, 200]] };
  const sale = (v, m) => ({ status: "completed", cash_amount: v, created_at: new Date(Date.parse(today + "T00:00:00Z") + m * 60000).toISOString() });
  const good = L.olvLiveDayMood({ today, todaySales: [sale(140, 500)], past, nowMin: 700 });
  assert.equal(good.state, "great");
  assert.equal(good.usual, 100);
  const rec = L.olvLiveDayMood({ today, todaySales: [sale(310, 500)], past, nowMin: 1300 });
  assert.equal(rec.state, "record");
  const slow = L.olvLiveDayMood({ today, todaySales: [sale(50, 500)], past, nowMin: 700 });
  assert.equal(slow.state, "slow");
  const early = L.olvLiveDayMood({ today, todaySales: [], past, nowMin: 60 });
  assert.equal(early.state, "early");
});

test("نقاط اليوم مجمّعة كل ربع ساعة بدون الملغي", () => {
  const d = "2026-11-29";
  const at = (m) => new Date(Date.parse(d + "T00:00:00Z") + m * 60000).toISOString();
  const pts = plain(L.olvLivePoints(d, [
    { status: "completed", cash_amount: 5, created_at: at(601) },
    { status: "completed", card_amount: 3, created_at: at(610) },
    { status: "voided", cash_amount: 99, created_at: at(605) },
    { status: "completed", cash_amount: 2, created_at: at(700) },
  ]));
  assert.deepEqual(pts, [[600, 8], [690, 2]]);
});

test("ملخص الصبح: مبارح مقابل الأسبوع الماضي + أهم تنبيه", () => {
  const t = L.olvLiveBrief({ yesterdayTotal: 550, lastWeekTotal: 500, alerts: [{ sev: "high", text: "عجز بالدرج: 8" }], dayName: "السبت" });
  assert.match(t, /مبارح بعنا 550\.00، أعلى بـ 10% من السبت الماضي/);
  assert.match(t, /أهم شي اليوم: عجز بالدرج/);
  assert.match(L.olvLiveBrief({ yesterdayTotal: 100, lastWeekTotal: 0, alerts: [] }), /كل الأرقام مظبوطة/);
});

test("تذكير التقفيل: بالليل بس وإذا في كاش بعد آخر تقفيل", () => {
  const s = [{ status: "completed", cash_amount: 30, created_at: today + "T19:00:00Z" }];
  assert.equal(L.olvLiveCloseReminder({ ammanHour: 20, todaySales: s, closings: [], today }), null);
  assert.match(L.olvLiveCloseReminder({ ammanHour: 23, todaySales: s, closings: [], today }).text, /لسا ما انقفل/);
  const closed = [{ closing_date: today, created_at: today + "T19:30:00Z" }];
  assert.equal(L.olvLiveCloseReminder({ ammanHour: 0, todaySales: s, closings: closed, today }), null);
});

test("فحص التاريخ وإنت بتكتب: شهر/يوم مقلوب، مستقبل، وتاريخ طبيعي", () => {
  assert.equal(L.olvGuardDate("2026-12-01", today), null);
  const flip = plain(L.olvGuardDate("2026-06-12", today));
  assert.equal(flip.suggest, "2026-12-06");
  assert.match(flip.text, /يمكن قصدك 2026-12-06/);
  const fut = plain(L.olvGuardDate("2027-12-06", today));
  assert.ok(fut.gap < 0);
  assert.equal(fut.suggest, "2026-12-06");
  assert.equal(L.olvGuardDate("", today), null);
});

test("مصروف مكرر وإنت بتكتب: بنفس الوصف أقوى، وبمبلغ ثاني لأ", () => {
  const list = [{ id: "e1", amount: 12, description: "غاز" }, { id: "e2", amount: 12, description: "ثلج" }];
  assert.equal(L.olvGuardDupExpense(list, { amount: 13 }), null);
  const d = plain(L.olvGuardDupExpense(list, { amount: "12.00", description: "ثلج" }));
  assert.equal(d.exact, true);
  assert.equal(d.hit.id, "e2");
  assert.equal(plain(L.olvGuardDupExpense(list, { amount: 12 })).exact, false);
});

test("فاتورة مكررة وإنت بتكتب: بالرقم، بالمجموع، أو بس نفس اليوم", () => {
  const list = [{ id: "i1", invoice_no: "88", total_amount: 166, status: "active" }, { id: "i0", invoice_no: "5", total_amount: 10, status: "voided" }];
  assert.equal(plain(L.olvGuardDupInvoice(list, { invoice_no: " 88 " })).sev, "high");
  assert.match(L.olvGuardDupInvoice(list, { invoice_no: "", total: 166 }).text, /نفس المجموع/);
  assert.equal(plain(L.olvGuardDupInvoice(list, { invoice_no: "90", total: 50 })).sev, "mid");
  assert.equal(L.olvGuardDupInvoice([list[1]], { invoice_no: "5" }), null);
});

test("أمر مصروف بالكلام: المبلغ والتصنيف والدفع والتاريخ والوصف", () => {
  const categories = [{ id: "c1", name: "رواتب وأجور" }, { id: "c2", name: "فواتير وخدمات" }, { id: "c3", name: "صيانة" }, { id: "c4", name: "مصاريف أخرى" }];
  const a = plain(L.olvParseExpenseCommand("سجّل مصروف غاز ١٢ دينار من الدرج", { today, categories }));
  assert.deepEqual(a, { amount: 12, date: today, pay: "drawer", categoryId: "c2", categoryName: "فواتير وخدمات", description: "غاز" });
  const b = plain(L.olvParseExpenseCommand("دفعت 7.5 مبارح للفني اللي صلّح المكيف من برا الدرج", { today, categories }));
  assert.equal(b.amount, 7.5);
  assert.equal(b.date, "2026-12-05");
  assert.equal(b.pay, "cash");
  assert.equal(b.categoryId, "c3");
  assert.match(b.description, /المكيف/);
  assert.equal(L.olvParseExpenseCommand("قديش بعنا اليوم؟", { today, categories }), null);
  assert.equal(L.olvParseExpenseCommand("سجل مصروف غاز", { today, categories }), null);
  assert.equal(plain(L.olvParseExpenseCommand("سجل مصروف ثلج 3 ذمة", { today, categories })).pay, "credit");
});

test("أمر فتح صفحة", () => {
  assert.equal(L.olvParseNavCommand("افتح الرواتب").href, "payroll.html");
  assert.equal(L.olvParseNavCommand("وديني على فواتير المشتريات").href, "purchase-invoices.html");
  assert.equal(L.olvParseNavCommand("شو الرواتب هالشهر؟"), null);
});
