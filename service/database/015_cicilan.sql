-- =============================================================
--  Rumahku — Migrasi 015: tagihan cicilan (KPR, kendaraan, dll.)
--  loan_account_id : tagihan Bills ini adalah cicilan untuk akun hutang tsb.
--                    Saat dibayar: pokok mengurangi hutang, bunga jadi beban,
--                    total cicilan masuk budget.
--
--  Jalankan SEKALI di Supabase: SQL Editor → New query → paste → Run.
--  Aman dijalankan ulang. Butuh migrasi 010.
-- =============================================================

alter table public.fin_bills add column if not exists loan_account_id text;
alter table public.fin_bills drop constraint if exists fin_bills_loan_account_id_fkey;
alter table public.fin_bills add constraint fin_bills_loan_account_id_fkey
  foreign key (loan_account_id) references public.fin_accounts (id) on delete set null;
create index if not exists fin_bills_loan_account_id_idx on public.fin_bills (loan_account_id);

notify pgrst, 'reload schema';
