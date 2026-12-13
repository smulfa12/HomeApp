-- =============================================================
--  Rumahku — Migrasi 021: Ritual skincare & body care (menu Calendar)
--  - hlt_care_steps : langkah rutinitas pagi / malam (skincare & body care),
--                     boleh hanya di hari tertentu (mis. masker Rab & Sab)
--  - hlt_care_log   : langkah yang sudah dicentang per tanggal
--
--  DATA PRIBADI: tiap akun hanya bisa melihat & mengubah datanya sendiri
--  (termasuk admin). Butuh akses menu "Calendar" (lihat 017).
--
--  Jalankan SEKALI di Supabase: SQL Editor → New query → paste → Run.
--  Aman dijalankan ulang. Jalankan SEBELUM memakai aplikasi v1.61.
-- =============================================================

create table if not exists public.hlt_care_steps (
  id          text primary key,
  slot        text not null check (slot in ('pagi', 'malam')),
  kind        text not null check (kind in ('skin', 'body')),
  name        text not null check (length(name) between 1 and 60),
  product     text,                                   -- nama produk (opsional)
  days        smallint[] not null default '{}',       -- kosong = tiap hari; 0=Minggu … 6=Sabtu
  sort        integer not null default 0,
  archived    boolean not null default false,
  created_at  text,
  updated_at  text,
  created_by  uuid not null default auth.uid() references auth.users (id) on delete cascade
);
create index if not exists hlt_care_steps_owner_idx on public.hlt_care_steps (created_by);

create table if not exists public.hlt_care_log (
  id          text primary key,
  date        date not null,
  done        text[] not null default '{}',           -- id langkah yang sudah selesai hari itu
  created_at  text,
  updated_at  text,
  created_by  uuid not null default auth.uid() references auth.users (id) on delete cascade
);
create index if not exists hlt_care_log_owner_idx on public.hlt_care_log (created_by, date);

-- Keamanan: HANYA pemilik + punya akses menu Calendar
do $$
declare t text;
begin
  foreach t in array array['hlt_care_steps', 'hlt_care_log'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "pribadi per akun" on public.%I', t);
    execute format('create policy "pribadi per akun" on public.%I for all to authenticated using (created_by = auth.uid() and public.can_access(%L)) with check (created_by = auth.uid() and public.can_access(%L))', t, 'kalender', 'kalender');
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('revoke all on public.%I from anon', t);
    begin
      execute format('alter publication supabase_realtime add table public.%I', t);
    exception when duplicate_object or undefined_object then null;
    end;
  end loop;
end $$;

notify pgrst, 'reload schema';
