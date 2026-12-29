// A lost response keeps the reference for an identical retry in this page.
(() => {
  const attempts = new Map();
  const sending = new Set();
  const newRef = () => crypto.randomUUID ? crypto.randomUUID() :
    "10000000-1000-4000-8000-100000000000".replace(/[018]/g,c=>
      (Number(c) ^ crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (Number(c)/4))).toString(16));
  window.olvPaySupplier = async (client,row,expected,allowCredit=false) => {
    if (!window.olvSupplierPaymentOnlineOnly || !navigator.onLine)
      throw new Error("تسديد المورد يحتاج اتصالاً وتحديث الصفحة");
    if (!Number.isFinite(expected)) throw new Error("حدّث رصيد المورد قبل الدفع");
    const id=row.supplier_id;
    if (sending.has(id)) throw new Error("دفعة المورد قيد التأكيد");
    const args={p_supplier:id,p_invoice:row.applies_to_invoice || null,p_amount:row.amount,
      p_expected:expected,p_method:row.payment_method,p_date:row.transaction_date,
      p_description:row.description ?? null,p_allow_credit:allowCredit};
    const key=JSON.stringify(args);
    const ref=attempts.get(key) || newRef();
    attempts.set(key,ref);
    sending.add(id);
    try {
      const {data,error}=await client.rpc("pay_supplier_checked",{...args,p_ref:ref});
      if (error?.code==="PGRST202") throw new Error("يلزم تفعيل تأكيد دفعات المورد قبل التسديد");
      if (error) throw error;
      if (data!==ref) throw new Error("لم يصل تأكيد الدفعة، راجع كشف المورد قبل إعادة المحاولة");
      attempts.delete(key);
      return data;
    } finally {sending.delete(id);}
  };
})();
