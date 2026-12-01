-- مسودات فواتير المشتريات بالسحابة: صوّر الفاتورة من التلفون واحفظها مسودة، وكمّلها من أي جهاز.
-- بتتحمّل بـ purchase-invoices.html. صور المسودة بنفس الـ bucket (purchase-invoices) تحت مجلد drafts/.
-- للمالك والمدير فقط (is_admin). شغّله بعد schema-purchase-invoices.sql

create table if not exists public.purchase_invoice_drafts (
  id uuid primary key default gen_random_uuid(),
  label text,                                   -- اسم المسودة (اختياري)، بيحطّه المستخدم
  data jsonb not null default '{}'::jsonb,      -- { payMode, fields, lines }
  photo_paths text[] not null default '{}',     -- مسارات الصور بالـ bucket
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists purchase_invoice_drafts_updated_idx
  on public.purchase_invoice_drafts (updated_at desc);

alter table public.purchase_invoice_drafts enable row level security;

drop policy if exists purchase_invoice_drafts_admin on public.purchase_invoice_drafts;
create policy purchase_invoice_drafts_admin on public.purchase_invoice_drafts
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

grant select, insert, update, delete on public.purchase_invoice_drafts to authenticated;

-- حذف صور المسودات (بس تحت drafts/) لما تنحذف المسودة أو تتحول لفاتورة
do $$
begin
  if to_regclass('storage.objects') is not null then
    drop policy if exists purchase_invoices_drafts_delete on storage.objects;
    create policy purchase_invoices_drafts_delete on storage.objects
      for delete using (bucket_id = 'purchase-invoices' and name like 'drafts/%' and public.is_admin());
  end if;
end $$;

notify pgrst, 'reload schema';
