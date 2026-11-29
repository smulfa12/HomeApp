-- =============================================================
--  Rumahku — Migrasi 013: tanggal jatuh tempo deposito
--  maturity_date : tanggal jatuh tempo berikutnya (kosong = bukan deposito)
--  tenor_months  : perpanjang otomatis (ARO) tiap N bulan; 0 = tidak diperpanjang
--  Dipakai untuk pengingat "input bunga deposito" saat jatuh tempo.
--
--  Jalankan SEKALI di Supabase: SQL Editor → New query → paste → Run.
--  Aman dijalankan ulang.
-- =============================================================

alter table public.fin_accounts add column if not exists maturity_date date;
alter table public.fin_accounts add column if not exists tenor_months integer not null default 0;
alter table public.fin_accounts drop constraint if exists fin_accounts_tenor_months_check;
alter table public.fin_accounts add constraint fin_accounts_tenor_months_check
  check (tenor_months in (0, 1, 3, 6, 12));

notify pgrst, 'reload schema';
