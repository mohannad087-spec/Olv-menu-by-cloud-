// A read-only count list. Never infer a physical count from a book balance.
(function () {
  function reviewRows(items, sold) {
    return items.map(i => ({
      id:i.id, name:i.name, unit:i.unit, balance:Number(i.current_stock),
      negative:Number(i.current_stock)<0, missing:!(Number(i.unit_price)>0),
      used:sold ? sold.has(i.id) : null
    })).filter(r=>r.negative || r.missing).sort((a,b)=>
      Number(b.used)-Number(a.used) || Number(b.missing)-Number(a.missing) ||
      Number(b.negative)-Number(a.negative) || a.name.localeCompare(b.name,"ar"));
  }
  async function recent(db,kind) {
    const end=Date.now(), ids=new Set();
    for(let offset=0;;){
      const {data,error}=await db.from("stock_movements").select("id,item_id")
        .eq("item_kind",kind).eq("reason","sale").lt("delta",0)
        .gte("created_at",new Date(end-86400000).toISOString()).lte("created_at",new Date(end).toISOString())
        .order("id").range(offset,offset+499);
      if(error || !Array.isArray(data)) throw error || Error("offline");
      if(!data.length) return ids;
      data.forEach(m=>ids.add(m.item_id));
      offset+=data.length;
    }
  }
  const label=r=>[r.negative?"رصيد سالب":"",r.missing?"تكلفة ناقصة":""].filter(Boolean).join(" · ");
  function sheet(rows){
    const cell=v=>'"'+String(v??"").replace(/^[\s]*[=+@-]/,"'$&").replace(/"/g,'""')+'"';
    return "\uFEFF"+["المادة,الوحدة,الرصيد المسجل,سبب المراجعة,خصم بيع آخر ٢٤ ساعة,الكمية الفعلية,تكلفة الوحدة,مرجع الشراء,معرف البطاقة",
      ...rows.map(r=>[cell(r.name),cell(r.unit),Number.isFinite(r.balance)?r.balance:"",cell(label(r)),r.used==null?"غير متاح":r.used?"نعم":"لا","","","",cell(r.id)].join(","))].join("\r\n");
  }
  if(typeof window==="undefined"){module.exports={reviewRows,sheet,recent};return;}
  window.olvCountReview=function(items,kind){
    const root=document.getElementById("count-review");
    if(!root)return;
    if(!root.ready){
      root.ready=true;
      root.innerHTML='<summary style="cursor:pointer;color:var(--gold);font-weight:bold"></summary>'+
        '<p>عدّ الموجود فعلياً بنفس وحدة البطاقة. راجع فواتير الشراء والتحويلات قبل أي تسوية. تنزيل الكشف لا يغيّر الأرصدة.</p>'+
        '<select aria-label="فلتر الجرد"><option value="all">كل الحالات</option><option value="used">خصم بيع آخر ٢٤ ساعة</option><option value="negative">رصيد سالب</option><option value="missing">تكلفة ناقصة</option></select> '+
        '<button class="btn small" type="button">تنزيل كشف الجرد CSV</button><p role="status"></p><div style="max-height:320px;overflow:auto"></div>';
      root.querySelector("select").onchange=()=>root.draw();
      root.ontoggle=async()=>{
        if(!root.open || root.loading)return;
        root.loading=true;root.sold=null;root.draw();
        try{root.sold=await recent(window.supabaseClient,kind);}
        catch{root.sold=null;}
        finally{root.loading=false;root.draw();}
      };
      root.querySelector("button").onclick=()=>{
        const a=document.createElement("a");
        a.href=URL.createObjectURL(new Blob([sheet(root.rows)],{type:"text/csv;charset=utf-8"}));
        a.download="OLV-"+kind+"-"+new Date().toISOString().slice(0,10)+".csv";
        a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000);
      };
    }
    root.draw=()=>{
      const rows=reviewRows(items,root.sold),filter=root.querySelector("select").value;
      root.hidden=!rows.length;
      root.querySelector("summary").textContent="مراجعة الجرد والتكلفة · "+rows.length+" بطاقة · سالب "+rows.filter(r=>r.negative).length+" · بدون سعر "+rows.filter(r=>r.missing).length;
      const list=root.rows=rows.filter(r=>filter==="all" || r[filter]);
      root.querySelector("button").disabled=!list.length || !!root.loading;
      root.querySelector("p[role]").textContent=root.loading?"جاري فحص حركات البيع…":!root.sold?"تعذّر تحميل حركة البيع. أغلق القائمة وافتحها لإعادة المحاولة.":"المعروض "+list.length+" · الأولوية للمواد المستخدمة خلال ٢٤ ساعة";
      const box=root.querySelector("div");
      box.replaceChildren();
      for(const r of list){
        const line=document.createElement("p");
        line.style.cssText="padding:10px 0;border-bottom:1px solid var(--hair);margin:0";
        line.textContent=r.name+" · "+r.balance+" "+r.unit+" · "+label(r)+(r.used?" · خلال ٢٤ ساعة":"");
        box.append(line);
      }
    };
    root.draw();
  };
})();
