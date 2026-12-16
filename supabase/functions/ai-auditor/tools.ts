// أدوات القراءة للمدقق الذكي: لما المالك يسأل عن شي مش بملخص الفحص (اليوم، مورّد معيّن، موظف، صنف، مخزون...)
// النموذج بيطلب أداة، والسيرفر بيجيب الأرقام من القاعدة وبيحسبها هون، والنموذج بيشرح بس.
// كله قراءة (select) بس: ولا أداة بتكتب أو بتعدّل أو بتحذف. المستخدم لازم يكون مالك أو مدير (بيتأكد index.ts قبل).
// اليوم التجاري بيبلّش 3 الفجر بعمّان = 00:00 UTC، فـ entry_date و created_at بالـ UTC بيمشوا مع بعض.

type Db = any;
const r2 = (v: number) => Math.round((Number(v) + Number.EPSILON) * 100) / 100;
const num = (v: unknown) => Number(v) || 0;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
export const todayUtc = () => new Date().toISOString().slice(0, 10);
const shift = (d: string, n: number) => { const t = new Date(d + "T12:00:00Z"); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
const WEEK = ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];
const dayName = (d: string) => WEEK[new Date(d + "T12:00:00Z").getUTCDay()];

// من/لـ: افتراضي اليوم، أقصى سنة
function range(a: any, defDays = 1) {
  const to = DAY.test(String(a?.to || "")) ? String(a.to) : todayUtc();
  let from = DAY.test(String(a?.from || "")) ? String(a.from) : shift(to, -(defDays - 1));
  if (from > to) from = to;
  if (from < shift(to, -366)) from = shift(to, -366);
  return { from, to };
}
const like = (s: unknown) => "%" + String(s || "").replace(/[%_,()]/g, " ").trim().slice(0, 60) + "%";
const has = (s: unknown) => String(s || "").trim().length > 0;

// السيرفر بيرجّع 1000 سطر بالطلب بالكتير، فمنقلّب الصفحات
async function all(build: () => any, max = 20000) {
  const out: any[] = [];
  for (let from = 0; from < max; from += 1000) {
    const { data, error } = await build().range(from, from + 999);
    if (error) throw new Error(error.message);
    out.push(...(data || []));
    if (!data || data.length < 1000) break;
  }
  return out;
}
const saleTotal = (s: any) => num(s.cash_amount) + num(s.card_amount) + num(s.delivery_amount);

async function supplierNames(db: Db) {
  const { data } = await db.from("suppliers").select("id, name").limit(2000);
  return new Map<string, string>((data || []).map((s: any) => [s.id, String(s.name)]));
}
async function profileNames(db: Db) {
  const { data } = await db.from("profiles").select("id, full_name, role, is_active, hourly_wage").limit(500);
  return new Map<string, any>((data || []).map((p: any) => [p.id, p]));
}

// ---------------------------------------------------------------
export const DECLS = [
  { name: "sales_summary", description: "مبيعات المحل لفترة: المجموع وعدد الطلبات والمعدل وطريقة الدفع والإلغاءات والخصومات، ومبيعات كل يوم، ومبيعات كل ساعة إذا الفترة يوم واحد. استعملها لأي سؤال عن المبيعات (اليوم، مبارح، أسبوع، شهر، يوم معيّن).",
    parameters: { type: "OBJECT", properties: { from: { type: "STRING", description: "YYYY-MM-DD" }, to: { type: "STRING", description: "YYYY-MM-DD" } } } },
  { name: "item_sales", description: "الأصناف المباعة بفترة: الكمية والدخل لكل صنف (الأكتر أول). مع name بتجيب صنف معيّن أو أصناف فيها هالكلمة.",
    parameters: { type: "OBJECT", properties: { from: { type: "STRING" }, to: { type: "STRING" }, name: { type: "STRING", description: "جزء من اسم الصنف (اختياري)" } } } },
  { name: "expenses", description: "المصروفات حسب التقرير. استخدم paid للمدفوع فعليًا بتاريخ الدفع (الافتراضي)، واستخدم registered للمصروفات المسجّلة حسب تاريخ القيد، بما فيها ذمم لسا ما اندفعت. search بيدوّر بالوصف أو التصنيف.",
    parameters: { type: "OBJECT", properties: { from: { type: "STRING" }, to: { type: "STRING" }, search: { type: "STRING" }, basis: { type: "STRING", enum: ["paid", "registered"] } } } },
  { name: "suppliers", description: "الموردين: بدون name بترجّع رصيد كل المورّدين (كم علينا لكل واحد). مع name بترجّع المورّد: رصيده، آخر الدفعات والحركات، وآخر الفواتير.",
    parameters: { type: "OBJECT", properties: { name: { type: "STRING", description: "جزء من اسم المورّد (اختياري)" } } } },
  { name: "purchases", description: "سطور المشتريات (فواتير الموردين): المادة، الكمية، الوحدة، سعر الوحدة، المورّد، التاريخ، وأقل/أعلى/آخر سعر لكل مادة. للسؤال عن أسعار المواد وتغيّرها ومن وين منجيبها.",
    parameters: { type: "OBJECT", properties: { item: { type: "STRING", description: "جزء من اسم المادة" }, supplier: { type: "STRING" }, from: { type: "STRING" }, to: { type: "STRING" } } } },
  { name: "stock", description: "المخزون الحالي: المواد الخام والمستلزمات مع الكمية والوحدة وحد التنبيه وسعر الوحدة. بدون name بترجّع اللي تحت حد التنبيه أو خلصت.",
    parameters: { type: "OBJECT", properties: { name: { type: "STRING" } } } },
  { name: "staff", description: "الموظفين: ساعات كل موظف من البصمات بفترة، أيام الشغل، مين داخل هلأ، الرواتب المدفوعة والسلف بالفترة، وأجرة الساعة. name اختياري لموظف معيّن.",
    parameters: { type: "OBJECT", properties: { from: { type: "STRING" }, to: { type: "STRING" }, name: { type: "STRING" } } } },
  { name: "cash_closings", description: "تقفيلات الدرج (الخزينة) بفترة: المتوقع والفعلي والفرق (عجز/زيادة) لكل تقفيل، والأيام بدون تقفيل.",
    parameters: { type: "OBJECT", properties: { from: { type: "STRING" }, to: { type: "STRING" } } } },
  { name: "products", description: "أصناف المنيو: السعر وسعر الصالة والتكلفة اليدوية إذا موجودة والتصنيف. name اختياري.",
    parameters: { type: "OBJECT", properties: { name: { type: "STRING" } } } },
];

// ---------------------------------------------------------------
async function salesSummary(db: Db, a: any) {
  const { from, to } = range(a, 1);
  const rows = await all(() => db.from("sales_entries").select("id, entry_date, created_at, status, cash_amount, card_amount, delivery_amount, discount_amount, order_type, notes").gte("entry_date", from).lte("entry_date", to).order("id"));
  // نفس قاعدة تقرير المبيعات بـ finance-calc.js: وجبة الموظف وطلبه على الحساب مبلغهم صفر.
  const staffAccount = /على حساب الموظف\s+(.+?)\s+—\s+([\d.]+)/;
  const ok = rows.filter((s) => {
    if (s.status === "voided") return false;
    return saleTotal(s) !== 0 || (s.order_type !== "وجبة موظف" && !staffAccount.test(s.notes || ""));
  });
  const vo = rows.filter((s) => s.status === "voided");
  const total = ok.reduce((t, s) => t + saleTotal(s), 0);
  const byDay = new Map<string, { sales: number; orders: number }>();
  ok.forEach((s) => { const e = byDay.get(s.entry_date) || { sales: 0, orders: 0 }; e.sales += saleTotal(s); e.orders++; byDay.set(s.entry_date, e); });
  const out: any = {
    from, to, total: r2(total), orders: ok.length, avg_order: ok.length ? r2(total / ok.length) : 0,
    by_payment: { cash: r2(ok.reduce((t, s) => t + num(s.cash_amount), 0)), card: r2(ok.reduce((t, s) => t + num(s.card_amount), 0)), delivery_app: r2(ok.reduce((t, s) => t + num(s.delivery_amount), 0)) },
    voided: { count: vo.length, amount: r2(vo.reduce((t, s) => t + saleTotal(s), 0)) },
    discounts: r2(ok.reduce((t, s) => t + num(s.discount_amount), 0)),
    days: [...byDay.entries()].sort().slice(-62).map(([d, e]) => ({ date: d, day: dayName(d), sales: r2(e.sales), orders: e.orders })),
  };
  if (from === to) {
    const h = new Map<number, number>();
    ok.forEach((s) => { const hr = (new Date(s.created_at).getUTCHours() + 3) % 24; h.set(hr, (h.get(hr) || 0) + saleTotal(s)); });
    out.by_hour_amman = [...h.entries()].sort((a, b) => a[0] - b[0]).map(([hour, v]) => ({ hour, sales: r2(v) }));
    if (to === todayUtc()) out.note = "اليوم لسا ما خلص، هاد لهلأ";
  }
  return out;
}

async function itemSales(db: Db, a: any) {
  const { from, to } = range(a, 7);
  const rows = await all(() => {
    let q = db.from("sale_items").select("product_name, qty, unit_price, addons_total, status").gte("created_at", from + "T00:00:00Z").lt("created_at", shift(to, 1) + "T00:00:00Z");
    if (has(a?.name)) q = q.ilike("product_name", like(a.name));
    return q.order("id");
  }, 40000);
  const m = new Map<string, { qty: number; revenue: number }>();
  rows.forEach((i) => { if (i.status === "voided" || i.status === "void") return; const e = m.get(i.product_name) || { qty: 0, revenue: 0 }; e.qty += num(i.qty); e.revenue += num(i.qty) * (num(i.unit_price) + num(i.addons_total)); m.set(i.product_name, e); });
  const list = [...m.entries()].map(([name, e]) => ({ name, qty: r2(e.qty), revenue: r2(e.revenue) })).sort((x, y) => y.revenue - x.revenue);
  return { from, to, items_count: list.length, items: list.slice(0, 40), least_sold: has(a?.name) ? undefined : list.slice(-8) };
}

// نفس قاعدة التقرير (olvExpensesPaid): الكاش بتاريخ القيد، الذمم بتاريخ التسديد، والدفعات بتاريخ الدفعة.
async function paidExpenseRows(db: Db, from: string, to: string, columns: string) {
  const [cash, settled, payments] = await Promise.all([
    all(() => db.from("expenses").select(columns).eq("payment_type", "cash").is("settled_at", null).gte("expense_date", from).lte("expense_date", to).order("id")),
    all(() => db.from("expenses").select(columns).not("settled_at", "is", null).gte("settled_at", from + "T00:00:00Z").lt("settled_at", shift(to, 1) + "T00:00:00Z").order("id")),
    all(() => db.from("supplier_transactions").select("id, amount, transaction_date, description").eq("type", "payment").is("invoice_id", null).gte("transaction_date", from).lte("transaction_date", to).order("id")),
  ]);
  const paidByExpense = new Map();
  for (let i = 0; i < cash.length; i += 150) {
    const ids = cash.slice(i, i + 150).map((row) => row.id);
    const { data, error } = await db.from("purchase_invoices").select("expense_id, status, paid_amount").in("expense_id", ids).neq("payment_type", "cash").limit(150);
    if (error) throw new Error(error.message);
    for (const invoice of data || []) {
      paidByExpense.set(invoice.expense_id, invoice.status === "voided" ? null : num(invoice.paid_amount));
    }
  }
  return [
    ...cash.map((row) => {
      const paid = paidByExpense.get(row.id);
      return paid == null ? row : { ...row, amount: Math.min(num(row.amount), paid) };
    }),
    ...settled.map((row) => ({ ...row, expense_date: String(row.settled_at).slice(0, 10) })),
    ...payments.map((row) => ({
      expense_date: row.transaction_date, amount: row.amount, description: row.description || "دفعة مورّد",
      expense_categories: { name: "مشتريات ومخزون" }, payment_type: "supplier_payment",
    })),
  ];
}

async function expenses(db: Db, a: any) {
  const { from, to } = range(a, 30);
  const basis = a?.basis === "registered" ? "registered" : "paid";
  const columns = "id, expense_date, amount, description, payment_type, settled_at, from_drawer, expense_categories(name)";
  const rows = basis === "paid" ? await paidExpenseRows(db, from, to, columns)
    : await all(() => db.from("expenses").select(columns).gte("expense_date", from).lte("expense_date", to).order("id"));
  const search = String(a?.search || "").trim();
  const list = rows.map((row) => {
    const payment = row.payment_type === "supplier_payment" ? "دفعة مورّد"
      : row.payment_type === "credit" ? (row.settled_at ? "ذمة (اندفعت)" : "ذمة (لسا)")
      : row.from_drawer ? "من الدرج" : "كاش/برّا الدرج";
    return { date: row.expense_date, amount: num(row.amount), description: String(row.description || ""), category: row.expense_categories?.name || "بدون تصنيف", payment };
  }).filter((row) => !search || row.description.includes(search) || row.category.includes(search))
    .sort((a, b) => a.date.localeCompare(b.date));
  const byCat = new Map<string, number>();
  for (const row of list) byCat.set(row.category, (byCat.get(row.category) || 0) + row.amount);
  const credit = list.filter((row) => row.payment === "ذمة (لسا)").reduce((total, row) => total + row.amount, 0);
  return { from, to, basis, count: list.length, total: r2(list.reduce((total, row) => total + row.amount, 0)), unpaid_credit_included: r2(credit),
    by_category: [...byCat.entries()].map(([name, amount]) => ({ name, amount: r2(amount) })).sort((a, b) => b.amount - a.amount),
    rows: list.slice(-50).map((row) => ({ ...row, description: row.description.slice(0, 80), amount: r2(row.amount) })) };
}

async function suppliers(db: Db, a: any) {
  const [names, bal] = await Promise.all([supplierNames(db), db.from("supplier_balances").select("supplier_id, total_invoiced, total_paid, balance").limit(2000)]);
  const b: any[] = (bal.data || []).map((x: any) => ({ id: x.supplier_id, name: names.get(x.supplier_id) || "مورّد", invoiced: r2(num(x.total_invoiced)), paid: r2(num(x.total_paid)), balance: r2(num(x.balance)) }));
  if (!has(a?.name)) {
    const owe = b.filter((x) => x.balance > 0.004).sort((x, y) => y.balance - x.balance);
    return { total_we_owe: r2(owe.reduce((t, x) => t + x.balance, 0)), suppliers_we_owe: owe.slice(0, 40).map(({ id, ...x }) => x),
      in_our_favor: b.filter((x) => x.balance < -0.004).map(({ id, ...x }) => x), note: "balance موجب = علينا للمورّد، سالب = إلنا عنده" };
  }
  const q = String(a.name).trim();
  const hits = [...names.entries()].filter(([, n]) => String(n).includes(q)).slice(0, 3);
  if (!hits.length) return { error: `ما في مورّد اسمه فيه «${q}»`, all_names: [...names.values()].slice(0, 80) };
  return { suppliers: await Promise.all(hits.map(async ([id, name]) => {
    const [tx, inv] = await Promise.all([
      db.from("supplier_transactions").select("type, amount, transaction_date, description, payment_method").eq("supplier_id", id).order("transaction_date", { ascending: false }).limit(15),
      db.from("purchase_invoices").select("invoice_no, invoice_date, total_amount, paid_amount, payment_type, status").eq("supplier_id", id).order("invoice_date", { ascending: false }).limit(10),
    ]);
    const x = b.find((s) => s.id === id);
    return { name, balance: x ? x.balance : 0, invoiced: x ? x.invoiced : 0, paid: x ? x.paid : 0, last_transactions: tx.data || [], last_invoices: (inv.data || []).filter((i: any) => i.status !== "cancelled") };
  })) };
}

async function purchases(db: Db, a: any) {
  const { from, to } = range(a, 120);
  const names = await supplierNames(db);
  let supIds: string[] | null = null;
  if (has(a?.supplier)) supIds = [...names.entries()].filter(([, n]) => String(n).includes(String(a.supplier).trim())).map(([id]) => id as string);
  if (supIds && !supIds.length) return { error: `ما في مورّد اسمه فيه «${a.supplier}»` };
  const rows = await all(() => {
    let q = db.from("purchases").select("item_name, unit, quantity, unit_price, supplier_id, purchase_date, created_at").gte("created_at", from + "T00:00:00Z").lt("created_at", shift(to, 1) + "T00:00:00Z");
    if (has(a?.item)) q = q.ilike("item_name", like(a.item));
    if (supIds) q = q.in("supplier_id", supIds);
    return q.order("created_at");
  }, 10000);
  const per = new Map<string, any>();
  rows.forEach((p) => {
    if (!(num(p.unit_price) > 0)) return;
    const k = p.item_name + " / " + (p.unit || "");
    const e = per.get(k) || { item: p.item_name, unit: p.unit, min: Infinity, max: 0, last: 0, last_supplier: "", last_date: "", times: 0, qty: 0, spent: 0 };
    e.min = Math.min(e.min, num(p.unit_price)); e.max = Math.max(e.max, num(p.unit_price));
    e.last = num(p.unit_price); e.last_supplier = names.get(p.supplier_id) || ""; e.last_date = p.purchase_date || String(p.created_at).slice(0, 10);
    e.times++; e.qty += num(p.quantity); e.spent += num(p.quantity) * num(p.unit_price);
    per.set(k, e);
  });
  const items = [...per.values()].map((e) => ({ ...e, min: r2(e.min), max: r2(e.max), last: r2(e.last), qty: r2(e.qty), spent: r2(e.spent) })).sort((x, y) => y.spent - x.spent);
  return { from, to, lines: rows.length, items: items.slice(0, 40),
    last_lines: rows.slice(-25).map((p) => ({ date: p.purchase_date || String(p.created_at).slice(0, 10), item: p.item_name, qty: r2(num(p.quantity)), unit: p.unit, unit_price: r2(num(p.unit_price)), supplier: names.get(p.supplier_id) || "" })) };
}

async function stock(db: Db, a: any) {
  const pick = (t: string) => {
    let q = db.from(t).select("name, unit, current_stock, low_stock_threshold, unit_price").limit(1000);
    if (has(a?.name)) q = q.ilike("name", like(a.name));
    return q;
  };
  const [i, s] = await Promise.all([pick("ingredients"), pick("supplies")]);
  const rows = [...(i.data || []).map((x: any) => ({ ...x, kind: "مادة خام" })), ...(s.data || []).map((x: any) => ({ ...x, kind: "مستلزمات" }))]
    .map((x) => ({ name: x.name, kind: x.kind, unit: x.unit, stock: r2(num(x.current_stock)), alert_at: num(x.low_stock_threshold) || null, unit_price: r2(num(x.unit_price)) || null }));
  if (has(a?.name)) return { items: rows.slice(0, 40) };
  const low = rows.filter((x) => (x.alert_at && x.stock <= x.alert_at) || x.stock <= 0);
  return { low_or_out: low.slice(0, 60), total_items: rows.length, note: "هاد اللي تحت حد التنبيه أو خلص. اسأل باسم مادة لتجيب رصيدها." };
}

async function staff(db: Db, a: any) {
  const { from, to } = range(a, 7);
  const [people, punches, pay, adv] = await Promise.all([
    profileNames(db),
    all(() => db.from("employee_punches").select("profile_id, punched_at").gte("punched_at", from + "T00:00:00Z").lt("punched_at", shift(to, 1) + "T06:00:00Z").order("punched_at")),
    db.from("payroll_payments").select("profile_id, period_start, period_end, hours_worked, net_amount, bonus_amount, paid_at").gte("paid_at", from + "T00:00:00Z").lt("paid_at", shift(to, 1) + "T00:00:00Z").limit(500),
    db.from("salary_advances").select("profile_id, amount, advance_date, kind, note").gte("advance_date", from).lte("advance_date", to).limit(500),
  ]);
  const name = (id: string) => (people.get(id) as any)?.full_name || "موظف";
  // دخول/خروج: كل بصمتين ورا بعض لنفس الموظف (خلال 16 ساعة) = وردية
  const by = new Map<string, string[]>();
  punches.forEach((p) => { const l = by.get(p.profile_id) || []; l.push(p.punched_at); by.set(p.profile_id, l); });
  const now = Date.now();
  const res: any[] = [];
  by.forEach((list, id) => {
    let hours = 0, shifts = 0, open: string | null = null;
    const days = new Set<string>();
    for (let k = 0; k < list.length; k++) {
      const tin = Date.parse(list[k]), tout = list[k + 1] ? Date.parse(list[k + 1]) : NaN;
      if (!isNaN(tout) && tout - tin <= 16 * 3600e3) { hours += (tout - tin) / 3600e3; shifts++; days.add(new Date(tin).toISOString().slice(0, 10)); k++; }
      else if (isNaN(tout) && now - tin < 16 * 3600e3) open = list[k];
    }
    const p: any = people.get(id) || {};
    res.push({ name: name(id), hours: r2(hours), shifts, days_worked: days.size, hourly_wage: num(p.hourly_wage) || null, clocked_in_now_since: open });
  });
  let out = res.sort((x, y) => y.hours - x.hours);
  if (has(a?.name)) out = out.filter((x) => String(x.name).includes(String(a.name).trim()));
  return { from, to, note: "الساعات تقريبية من البصمات (كل دخول وخروج)؛ صفحة الرواتب أدق", employees: out,
    payroll_paid: (pay.data || []).map((x: any) => ({ name: name(x.profile_id), period: `${x.period_start} ← ${x.period_end}`, hours: r2(num(x.hours_worked)), net: r2(num(x.net_amount)), bonus: r2(num(x.bonus_amount)), paid_at: String(x.paid_at).slice(0, 10) })),
    advances: (adv.data || []).map((x: any) => ({ name: name(x.profile_id), amount: r2(num(x.amount)), date: x.advance_date, kind: x.kind, note: String(x.note || "").slice(0, 60) })) };
}

async function cashClosings(db: Db, a: any) {
  const { from, to } = range(a, 14);
  const { data, error } = await db.from("cash_closings").select("closing_date, created_at, expected_closing, actual_closing, difference, cash_sales, cash_out, notes").gte("closing_date", from).lte("closing_date", to).order("created_at").limit(500);
  if (error) throw new Error(error.message);
  const rows = (data || []).map((c: any) => ({ date: c.closing_date, at_amman: new Date(Date.parse(c.created_at) + 3 * 3600e3).toISOString().slice(11, 16), expected: r2(num(c.expected_closing)), actual: r2(num(c.actual_closing)), difference: r2(num(c.difference)), cash_sales: r2(num(c.cash_sales)), cash_out: r2(num(c.cash_out)) }));
  const closed = new Set(rows.map((x: any) => x.date));
  const missing: string[] = [];
  for (let d = from; d <= to && missing.length < 60; d = shift(d, 1)) if (!closed.has(d) && d < todayUtc()) missing.push(d);
  return { from, to, closings: rows, shortage_total: r2(-rows.filter((x: any) => x.difference < 0).reduce((t: number, x: any) => t + x.difference, 0)), excess_total: r2(rows.filter((x: any) => x.difference > 0).reduce((t: number, x: any) => t + x.difference, 0)), days_without_closing: missing };
}

async function products(db: Db, a: any) {
  let q = db.from("products").select("name, price, hall_price, meal_price, cost_manual, category, is_active").limit(400);
  if (has(a?.name)) q = q.ilike("name", like(a.name));
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  return { items: (data || []).filter((p: any) => p.is_active !== false).slice(0, 60).map((p: any) => ({ name: p.name, price: num(p.price), hall_price: num(p.hall_price) || null, meal_price: num(p.meal_price) || null, cost_manual: num(p.cost_manual) || null, category: p.category })) };
}

const FNS: Record<string, (db: Db, a: any) => Promise<any>> = {
  sales_summary: salesSummary, item_sales: itemSales, expenses, suppliers, purchases, stock, staff, cash_closings: cashClosings, products,
};
export async function runTool(db: Db, name: string, args: any) {
  const fn = FNS[name];
  if (!fn) return { error: "أداة مش معروفة" };
  try { return await fn(db, args || {}); } catch (e) { return { error: String((e as Error)?.message || e).slice(0, 200) }; }
}
