// «المدقق الذكي»: جلب بيانات الفترة + الفحص + التصليح بضغطة + سؤال الذكاء الاصطناعي.
// مشترك بين صفحة المدقق (audit.html) وروبوت المدقق اللي بكل الصفحات (audit-bot.js)، حتى الأرقام تكون وحدة بالمكانين.
// بيحتاج: finance-calc.js (olvFetchAll، olvSummarizeSales) و auth-guard.js (olvExpensesPaid) و audit-checks.js.

const olvAShift = (s, n) => { const t = new Date(s + "T12:00:00Z"); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };

async function olvAuditLoad(db, from, to) {
  const all = async (build) => { const r = await olvFetchAll(build); if (r.error) throw r.error; return r.data || []; };
  // جلب حسب قائمة أرقام على دفعات (150 بالمرة) وكلهم مع بعض
  async function byIds(table, cols, col, ids) {
    const list = [...new Set(ids)].filter(Boolean);
    const chunks = [];
    for (let i = 0; i < list.length; i += 150) chunks.push(list.slice(i, i + 150));
    const res = await Promise.all(chunks.map((c) => db.from(table).select(cols).in(col, c).limit(5000)));
    const out = [];
    res.forEach(({ data, error }) => { if (error) throw error; out.push(...(data || [])); });
    return out;
  }
  const merge = (...lists) => { const m = new Map(); lists.flat().forEach((r) => m.set(r.id, r)); return [...m.values()]; };
  const shift = olvAShift;

  const today = olvToday();
  const ignoresP = olvAuditLoadIgnores(db);
  const SALE = "id, entry_date, created_at, created_by, settled_at, status, tab_open, cash_amount, card_amount, delivery_amount, discount_amount, order_no, order_type, table_number, notes";
  const EXP = "id, expense_date, created_at, amount, category_id, description, payroll_payment_id, recurring_id, payment_type, settled_at, from_drawer";
  const INV = "id, supplier_id, invoice_no, invoice_date, created_at, total_amount, paid_amount, payment_type, status, tax_amount, expense_id";
  const len = Math.round((Date.parse(to) - Date.parse(from)) / 864e5) + 1;
  const pFrom = shift(from, -len), pTo = shift(from, -1);
  const [sales, tabs, items, closings, payments, balances, suppliers, invA, invB, expA, expB, categories, ingredients, recipeLinks, prevSales, paid, advExp] = await Promise.all([
    all(() => db.from("sales_entries").select(SALE).gte("entry_date", from).lte("entry_date", to).order("id")),
    all(() => db.from("sales_entries").select(SALE).eq("tab_open", true).neq("status", "voided").order("id")),
    all(() => db.from("sale_items").select("sale_id, product_id, product_name, qty, unit_price, addons_total, status").gte("created_at", shift(from, -1) + "T00:00:00Z").lt("created_at", shift(to, 2) + "T00:00:00Z").order("id")),
    all(() => db.from("cash_closings").select("closing_date, created_at, opening_balance, expected_closing, actual_closing, difference").gte("closing_date", from).lte("closing_date", to).order("id")),
    all(() => db.from("supplier_transactions").select("id, supplier_id, amount, transaction_date, payment_method, invoice_id").eq("type", "payment").gte("transaction_date", from).lte("transaction_date", to).order("id")),
    all(() => db.from("supplier_balances").select("supplier_id, total_invoiced, total_paid, balance").order("supplier_id")),
    all(() => db.from("suppliers").select("id, name").order("id")),
    all(() => db.from("purchase_invoices").select(INV).gte("invoice_date", from).lte("invoice_date", to).order("id")),
    all(() => db.from("purchase_invoices").select(INV).gte("created_at", from + "T00:00:00Z").lt("created_at", shift(to, 1) + "T00:00:00Z").order("id")),
    all(() => db.from("expenses").select(EXP).gte("expense_date", from).lte("expense_date", to).order("id")),
    all(() => db.from("expenses").select(EXP).gte("created_at", from + "T00:00:00Z").lt("created_at", shift(to, 1) + "T00:00:00Z").order("id")),
    all(() => db.from("expense_categories").select("id, name").order("id")),
    all(() => db.from("ingredients").select("id, name, unit, unit_price, current_stock").order("id")),
    all(() => db.from("product_ingredients").select("ingredient_id").order("id")),
    all(() => db.from("sales_entries").select("status, cash_amount, card_amount, delivery_amount, notes, order_type").gte("entry_date", pFrom).lte("entry_date", pTo).order("id")),
    olvExpensesPaid(db, "amount, expense_categories(name)", from, to),
    db.from("salary_advances").select("expense_id").not("expense_id", "is", null).limit(5000).then((r) => (r && r.data) || [], () => []),
  ]);
  if (paid.error) throw paid.error;
  const invoices = merge(invA, invB);
  const expenses = merge(expA, expB);
  const known = new Set(expenses.map((e) => e.id));
  // أصناف الطاولات المفتوحة القديمة (برا نافذة الأصناف)
  const inRange = new Set(sales.map((s) => s.id));
  const oldTabs = tabs.filter((t) => !inRange.has(t.id));
  const [lines, linkedMissing, tabItems] = await Promise.all([
    byIds("purchases", "invoice_id, total_amount", "invoice_id", invoices.map((i) => i.id)),
    byIds("expenses", EXP, "id", invoices.map((i) => i.expense_id).filter((id) => id && !known.has(id))),
    oldTabs.length ? byIds("sale_items", "sale_id, product_id, product_name, qty, unit_price, addons_total, status", "sale_id", oldTabs.map((t) => t.id)) : [],
  ]);
  const saleIds = new Set([...sales, ...oldTabs].map((s) => s.id));
  const periodItems = items.filter((i) => inRange.has(i.sale_id));
  const data = {
    today, sales: [...sales, ...oldTabs], items: [...items.filter((i) => saleIds.has(i.sale_id)), ...tabItems], closings, payments, balances, suppliers,
    invoices, lines, expenses, linkedExpenses: [...expenses, ...linkedMissing], categories, ingredients, recipeLinks, advanceExpenseIds: advExp.map((a) => a.expense_id),
  };
  const ignores = await ignoresP;
  const audit = olvAuditApplyIgnores(olvRunAudit(data), ignores);
  const sum = olvSummarizeSales(sales);
  const prev = olvSummarizeSales(prevSales);
  const facts = olvAuditFacts({ from, to, sum, expenses: paid.data, items: periodItems, closings, balances, prev: { total: prev.total, count: prev.count }, audit });
  // عدد الملاحظات لكل قسم (لشارة الروبوت بكل الصفحات)
  try {
    const byArea = {};
    audit.findings.forEach((f) => { if (f.sev !== "low") byArea[f.area] = (byArea[f.area] || 0) + 1; });
    localStorage.setItem("olv_audit_badge_v1", JSON.stringify({ at: Date.now(), from, to, byArea, score: audit.score }));
  } catch (_) { /* الشارة مش أساسية */ }
  return { from, to, audit, facts, expenses, categories, invoices, ignores };
}

// ---------- «تجاهل هالحالة» / «أنا صح، مش غلط» (محفوظة بالسيرفر لكل الأجهزة) ----------
const OLV_AUDIT_IGN_KEY = "audit_ignores";
async function olvAuditLoadIgnores(db) {
  try {
    const { data, error } = await db.from("app_settings").select("value").eq("key", OLV_AUDIT_IGN_KEY).maybeSingle();
    if (error) throw error;
    const v = data && data.value;
    const list = Array.isArray(v) ? v : (typeof v === "string" ? JSON.parse(v || "[]") : []);
    try { localStorage.setItem("olv_audit_ign_v1", JSON.stringify(list)); } catch (_) { /* */ }
    return list;
  } catch (_) {
    try { return JSON.parse(localStorage.getItem("olv_audit_ign_v1") || "[]"); } catch (__) { return []; }
  }
}
// entry = { k, t, label } لإضافة، أو remove = k لشيل
async function olvAuditSaveIgnore(db, entry, remove) {
  const list = (await olvAuditLoadIgnores(db)).filter((x) => x && x.k !== (entry ? entry.k : remove));
  if (entry) list.push({ k: String(entry.k).slice(0, 300), t: entry.t === "right" ? "right" : "ignore", label: String(entry.label || "").slice(0, 160), at: new Date().toISOString() });
  const next = list.slice(-500);
  const { error } = await db.from("app_settings").upsert({ key: OLV_AUDIT_IGN_KEY, value: JSON.stringify(next) }, { onConflict: "key" });
  if (error) throw error;
  try { localStorage.setItem("olv_audit_ign_v1", JSON.stringify(next)); sessionStorage.removeItem("olv_audit_bot_cache_v1"); } catch (_) { /* */ }
  return next;
}

// ---------- التصليح بضغطة ----------
// الحذف بـ «تراجع» 6 ثواني (نفس صفحات المصروفات والموردين)، وتصحيح التاريخ بعد تأكيد.
// تاريخ فاتورة المشتريات بيتصلّح بدالة بالسيرفر (الفاتورة + سطورها + مصروفها + قيد المورّد مع بعض)
async function olvAuditApplyFix(db, act, btn, after) {
  if (!act || btn.disabled) return;
  if (act.kind === "del_supplier_tx" || act.kind === "del_expense") {
    const table = act.kind === "del_supplier_tx" ? "supplier_transactions" : "expenses";
    olvUndoDelete(btn, {
      msg: act.kind === "del_supplier_tx" ? "انحذفت الدفعة الزايدة" : "انحذف المصروف",
      run: () => db.from(table).delete().in("id", act.ids),
      after: async () => { olvToast("تصلّحت ✓", { type: "ok" }); if (after) after(); },
    });
    return;
  }
  if (act.kind === "invoice_date" || act.kind === "expense_date") {
    if (!confirm(`تغيير التاريخ لـ ${act.to}؟ المبلغ ما بيتغير، بس بينتقل لشهره الصح.`)) return;
    btn.disabled = true;
    try {
      const { error } = act.kind === "invoice_date"
        ? await db.rpc("fix_purchase_invoice_date", { p_invoice_id: act.id, p_date: act.to })
        : await db.from("expenses").update({ expense_date: act.to }).eq("id", act.id);
      if (error) throw error;
      olvToast("انصلّح التاريخ ✓", { type: "ok" });
      if (after) after();
    } catch (err) {
      btn.disabled = false;
      olvToast("ما انصلّح: " + ((err && err.message) || err), { type: "danger", icon: "warning", ms: 5000 });
    }
  }
}

// ---------- الذكاء الاصطناعي (دالة ai-auditor) ----------
async function olvAuditCallAI(db, body) {
  if (!navigator.onLine) throw new Error("الذكاء الاصطناعي بيحتاج إنترنت");
  const { data: { session } } = await db.auth.getSession();
  const cfg = window.OLV_ACCOUNTING_CONFIG || {};
  const res = await fetch(cfg.SUPABASE_URL.replace(/\/$/, "") + "/functions/v1/ai-auditor", {
    method: "POST",
    headers: { "content-type": "application/json", authorization: "Bearer " + (session && session.access_token), apikey: cfg.SUPABASE_ANON_KEY },
    body: JSON.stringify(body),
  });
  if (res.status === 404) throw new Error("خدمة المدقق الذكي لسا مش منشورة على السيرفر");
  const out = await res.json().catch(() => ({}));
  if (!res.ok || !out.ok) throw new Error(out.error || "ما قدر المدقق يرد (" + res.status + ")");
  return out;
}
