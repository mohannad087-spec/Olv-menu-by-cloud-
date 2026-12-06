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
  assert.match(s, /olvBonusWeeks\(/);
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

test("audit.html (المدقق الذكي) بتستعمل الفحوصات المختبرة ودوال المبيعات والمصروفات نفسها، وما بتعدّل شي إلا بضغطة", () => {
  const s = read("audit.html");
  assert.ok(s.indexOf('src="assets/audit-checks.js"') > s.indexOf('src="assets/finance-calc.js"'));
  assert.match(s, /olvRunAudit\(data\)/);
  assert.match(s, /olvAuditFacts\(/);
  assert.match(s, /olvSummarizeSales\(sales\)/);
  assert.match(s, /olvExpensesPaid\(db,/);
  assert.match(s, /olvFetchAll\(/);
  // التعديلات بالصفحة بس بزر صريح من المالك/المدير: تصنيف مصروف، تاريخ مصروف، وحذف المكرر بـ «تراجع»
  assert.match(s, /await olvRequireAuth\(\)/);
  assert.match(s, /canFix = \["owner", "manager"\]\.includes\(window\.olvRole\)/);
  assert.equal((s.match(/\.update\(/g) || []).length, 2);
  assert.equal((s.match(/\.delete\(\)/g) || []).length, 1);
  assert.match(s, /olvUndoDelete\(btn,[\s\S]{0,200}\.delete\(\)\.in\("id", act\.ids\)/);
  assert.match(s, /confirm\(`تغيير التاريخ/);
  // تاريخ فاتورة المشتريات بيتصلّح بدالة السيرفر بس (مش جدول جدول من الصفحة)
  assert.match(s, /rpc\("fix_purchase_invoice_date"/);
  assert.doesNotMatch(s, /from\("purchase_invoices"\)\.update|from\("purchases"\)\.update|from\("supplier_transactions"\)\.update/);
  assert.doesNotMatch(s, /\.insert\(|\.upsert\(/);
});
