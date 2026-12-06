-- =============================================================
--  Rumahku — Migrasi 017: menu Calendar — siklus menstruasi, jurnal
--  kesehatan & pengaturan siklus.
--
--  DATA PRIBADI: tiap akun hanya bisa melihat & mengubah datanya sendiri
--  (termasuk admin). Juga butuh akses menu "Calendar" (lihat 008).
--
--  Jalankan SEKALI di Supabase: SQL Editor → New query → paste → Run.
--  Aman dijalankan ulang. Butuh migrasi 008.
-- =============================================================

-- Catatan haid: tanggal mulai & selesai (selesai kosong = masih berlangsung)
create table if not exists public.hlt_periods (
  id          text primary key,
  start_date  date not null,
  end_date    date,
  flow        text check (flow is null or flow in ('ringan', 'sedang', 'banyak')),
  note        text,
  created_at  text,
  updated_at  text,
  created_by  uuid not null default auth.uid() references auth.users (id) on delete cascade,
  check (end_date is null or end_date >= start_date)
);
create index if not exists hlt_periods_owner_idx on public.hlt_periods (created_by, start_date);

-- Jurnal kesehatan harian (skala 1–5)
create table if not exists public.hlt_journal (
  id            text primary key,
  date          date not null,
  mood          smallint check (mood between 1 and 5),          -- suasana hati
  energy        smallint check (energy between 1 and 5),        -- energi emosional
  interest      smallint check (interest between 1 and 5),      -- ketertarikan menikmati aktivitas
  overthinking  smallint check (overthinking between 1 and 5),
  anger         smallint check (anger between 1 and 5),         -- amarah
  feelings      text[] not null default '{}',                   -- checklist perasaan / gejala
  description   text,                                           -- gimana rasanya hari ini
  note          text,
  created_at    text,
  updated_at    text,
  created_by    uuid not null default auth.uid() references auth.users (id) on delete cascade
);
create index if not exists hlt_journal_owner_idx on public.hlt_journal (created_by, date);

-- Pengaturan siklus awal (dipakai bila riwayat belum cukup)
create table if not exists public.hlt_profile (
  id             text primary key,
  cycle_length   smallint not null default 28 check (cycle_length between 15 and 60),
  period_length  smallint not null default 5 check (period_length between 1 and 14),
  created_at     text,
  updated_at     text,
  created_by     uuid not null default auth.uid() references auth.users (id) on delete cascade
);

-- Keamanan: HANYA pemilik + punya akses menu Calendar
do $$
declare t text;
begin
  foreach t in array array['hlt_periods', 'hlt_journal', 'hlt_profile'] loop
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

-- Menu baru "Calendar": akun baru & akun yang sudah ada otomatis boleh membuka
alter table public.app_users alter column menus set default '{inventory,finance,kegiatan,resep,kalender}';
update public.app_users set menus = array_append(menus, 'kalender') where not ('kalender' = any (menus));

notify pgrst, 'reload schema';
