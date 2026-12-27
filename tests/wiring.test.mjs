// حارس: كل صفحة بتحمّل auth-guard.js لازم تحمّل finance-calc.js قبله (olvExpensesPaid بتعتمد عليه)،
// وصفحات المبيعات/الرواتب/الرئيسية ما ترجع تكرر المعادلات بدل ما تستعمل الدوال المختبرة.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { ROOT } from "./helpers.mjs";

const dir = path.join(ROOT, "accounting");
const pages = fs.readdirSync(dir).filter((f) => f.endsWith(".html"));

test("finance-calc.js محمّل قبل auth-guard.js بكل صفحة", () => {
  for (const f of pages) {
    const html = fs.readFileSync(path.join(dir, f), "utf8");
    const g = html.indexOf('src="assets/auth-guard.js"');
    if (g < 0) continue;
    const fc = html.indexOf('src="assets/finance-calc.js"');
    assert.ok(fc >= 0 && fc < g, `${f}: لازم finance-calc.js قبل auth-guard.js`);
  }
});

const read = (f) => fs.readFileSync(path.join(dir, f), "utf8");
test("sales.html بتستعمل الدوال المختبرة", () => {
  const s = read("sales.html");
  assert.match(s, /olvSummarizeSales\(rows\)/);
  assert.match(s, /olvStaffAcct\(r\)/);
});
test("payroll.html بتستعمل الدوال المختبرة", () => {
  const s = read("payroll.html");
  assert.match(s, /olvPayrollRow\(/);
  assert.match(s, /olvBonusWeeksWorked\(/);
});
test("index.html بتستعمل olvDayNet لصافي اليوم", () => {
  assert.match(read("index.html"), /olvDayNet\(/);
});

test("payroll.html: تصحيح الساعات بيمر من الدالة المختبرة، والدفعة بتسجّل الساعات مع الفرق المكتشف، وفي تنبيه بدل الخصم التلقائي", () => {
  const s = read("payroll.html");
  assert.match(s, /olvReconcileHours\(/);
  assert.match(s, /data-recon=/); // مربع «طبّق التصحيح»
  assert.match(s, /r2\(row\.hours \+ row\.reconDet\)/); // الساعات المسجّلة بالدفعة تشمل الفرق (تطبيق أو تجاهل)
  assert.match(s, /تجاهل تصحيح ساعات/);
  assert.doesNotMatch(s, /reconH: recon\.hours/); // ما بيتطبّق لحاله بدون موافقة
});

test("audit.html (المدقق الذكي) + audit-load.js (مشترك مع روبوت المدقق) بتستعمل الفحوصات المختبرة، وما بتعدّل شي إلا بضغطة", () => {
  const page = read("audit.html");
  const s = page + "\n" + read("assets/audit-load.js");
  assert.ok(page.indexOf('src="assets/audit-checks.js"') > page.indexOf('src="assets/finance-calc.js"'));
  assert.ok(page.indexOf('src="assets/audit-load.js"') > page.indexOf('src="assets/audit-checks.js"'));
  assert.match(s, /olvRunAudit\(data\)/);
  assert.match(s, /olvAuditFacts\(/);
  assert.match(s, /olvSummarizeSales\(sales\)/);
  assert.match(s, /olvExpensesPaid\(db,/);
  assert.match(s, /olvFetchAll\(/);
  // التعديلات بس بزر صريح من المالك/المدير: تصنيف مصروف، تاريخ مصروف، وحذف المكرر بـ «تراجع»
  assert.match(page, /await olvRequireAuth\(\)/);
  assert.match(page, /canFix = \["owner", "manager"\]\.includes\(window\.olvRole\)/);
  assert.equal((s.match(/\.update\(/g) || []).length, 2);
  assert.equal((s.match(/\.delete\(\)/g) || []).length, 1);
  assert.match(s, /olvUndoDelete\(btn,[\s\S]{0,200}\.delete\(\)\.in\("id", act\.ids\)/);
  assert.match(s, /confirm\(`تغيير التاريخ/);
  // تاريخ فاتورة المشتريات بيتصلّح بدالة السيرفر بس (مش جدول جدول من الصفحة)
  assert.match(s, /rpc\("fix_purchase_invoice_date"/);
  assert.doesNotMatch(s, /from\("purchase_invoices"\)\.update|from\("purchases"\)\.update|from\("supplier_transactions"\)\.update/);
  assert.doesNotMatch(s, /\.insert\(/);
  // الكتابة الوحيدة غير التصليح: قائمة «أنا صح، مش غلط/تجاهل» (إعداد بـ app_settings، مش أرقام مصاري)
  assert.equal((s.match(/\.upsert\(/g) || []).length, 1);
  assert.match(s, /from\("app_settings"\)\.upsert\(\{ key: OLV_AUDIT_IGN_KEY/);
  assert.match(s, /olvAuditApplyIgnores\(olvRunAudit\(data\), ignores\)/);
});

test("روبوت المدقق: بكل الصفحات من layout.js، للمالك والمدير، مش على البيع السريع والمطبخ، والتصليح من نفس الدالة المختبرة", () => {
  const bot = read("assets/audit-bot.js");
  assert.match(read("assets/layout.js"), /olvLoadAuditBot\(\);/);
  assert.doesNotMatch(read("assets/layout.js"), /href: "audit\.html"/); // مش بقائمة «المزيد»
  for (const p of ["pos.html", "kitchen.html", "login.html", "waiter-orders.html", "incoming-orders.html"]) assert.ok(bot.includes(`"${p}"`), p);
  assert.match(bot, /window\.olvRole === "owner" \|\| window\.olvRole === "manager"/);
  assert.match(bot, /olvAuditLoad\(window\.supabaseClient/);
  assert.match(bot, /olvAuditApplyFix\(window\.supabaseClient/);
  assert.doesNotMatch(bot, /\.delete\(|\.update\(|\.insert\(|\.rpc\(/); // ما بيعدّل شي لحاله
  assert.match(bot, /prefers-reduced-motion/);
});

test("عين الرفيق (live-watch.js) قراءة بس، والرفيق بيحمّلها وقت الحاجة", () => {
  const src = fs.readFileSync(path.join(ROOT, "accounting", "assets", "live-watch.js"), "utf8");
  for (const w of [".insert(", ".update(", ".delete(", ".upsert(", ".rpc("]) assert.ok(!src.includes(w), "live-watch فيه " + w);
  const bot = fs.readFileSync(path.join(ROOT, "accounting", "assets", "audit-bot.js"), "utf8");
  assert.match(bot, /need\("live-watch\.js"\)/);
  assert.match(bot, /need\("shift-utils\.js"\)/);
});

test("عقل الرفيق (bot-brain.js) قراءة بس، والرفيق ما بيكتب بالقاعدة غير عن طريق زر التصحيح", () => {
  for (const f of ["bot-brain.js", "bot-predict.js", "bot-alive.js"]) {
    const src = fs.readFileSync(path.join(ROOT, "accounting", "assets", f), "utf8");
    for (const w of [".insert(", ".update(", ".delete(", ".upsert(", ".rpc("]) assert.ok(!src.includes(w), f + " فيه " + w);
  }
  const bot = fs.readFileSync(path.join(ROOT, "accounting", "assets", "audit-bot.js"), "utf8");
  assert.match(bot, /need\("bot-brain\.js"\)/);
  assert.match(bot, /need\("bot-predict\.js"\)/);
  assert.match(bot, /need\("bot-alive\.js"\)/);
  assert.match(fs.readFileSync(path.join(ROOT, "accounting", "assets", "bot-alive.js"), "utf8"), /prefers-reduced-motion/);
  // bot-smart.js: قراءة بس، والـ rpc الوحيد المسموح هو دوال القراءة الثلاث (schema-bot-smart.sql)
  const smart = fs.readFileSync(path.join(ROOT, "accounting", "assets", "bot-smart.js"), "utf8");
  for (const w of [".insert(", ".update(", ".delete(", ".upsert("]) assert.ok(!smart.includes(w), "bot-smart فيه " + w);
  const rpcs = [...smart.matchAll(/\.rpc\("([a-z_]+)"/g)].map((m) => m[1]);
  assert.ok(rpcs.length > 0);
  for (const r of rpcs) assert.ok(["bot_item_sales", "bot_cashier_stats", "bot_staff_exposure"].includes(r), "rpc مش مسموح: " + r);
  assert.match(bot, /need\("bot-smart\.js"\)/);
  const sql = fs.readFileSync(path.join(ROOT, "accounting", "schema-bot-smart.sql"), "utf8");
  for (const r of ["bot_item_sales", "bot_cashier_stats", "bot_staff_exposure"]) assert.match(sql, new RegExp("revoke execute on function public\\." + r + "[^;]*from public, anon"));
  assert.ok(!/security definer/i.test(sql), "دوال الرفيق لازم تضل security invoker");
  for (const w of [".insert(", ".update(", ".delete(", ".upsert(", ".rpc("]) assert.ok(!bot.includes(w), "audit-bot فيه " + w);
  // الأوامر بتعبّي النموذج بس: ما في كبس على زر الحفظ
  assert.ok(!/save-btn["']?\)?\.click\(|payment-form[^\n]*\.(submit|requestSubmit)\(/.test(bot));
});

test("تقرير اليوم والتقارير بيستعملوا مصاريف الدرج لصافي اليوم", () => {
  assert.match(read("daily-report.html"), /olvDrawerTotal\(/);
  assert.match(read("reports.html"), /olvDayNet\(totalSales, olvDrawerTotal\(/);
});
