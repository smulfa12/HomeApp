-- =============================================================
--  Rumahku — Migrasi 016: simulasi & jadwal angsuran pinjaman (KPR, kendaraan, …)
--  rates : suku bunga bertahap (floating), mis.
--          [{"from": 1, "rate": 7.5}, {"from": 37, "rate": 11}]
--          from = mulai bulan ke-berapa, rate = bunga per tahun (%)
--  method: 'annuity' (anuitas, umum untuk KPR) atau 'flat'
--
--  Jalankan SEKALI di Supabase: SQL Editor → New query → paste → Run.
--  Aman dijalankan ulang. Butuh migrasi 008.
-- =============================================================

create table if not exists public.fin_loans (
  id            text primary key,
  name          text not null,
  account_id    text references public.fin_accounts (id) on delete set null,  -- akun hutang (opsional)
  principal     double precision not null check (principal > 0),
  tenor_months  integer not null check (tenor_months between 1 and 600),
  start_month   text not null,                                   -- 'YYYY-MM' angsuran pertama
  method        text not null default 'annuity' check (method in ('annuity', 'flat')),
  rates         jsonb not null default '[]'::jsonb,
  note          text,
  created_at    text,
  updated_at    text,
  created_by    uuid default auth.uid() references auth.users (id) on delete set null
);
create index if not exists fin_loans_account_id_idx on public.fin_loans (account_id);

alter table public.fin_loans enable row level security;
drop policy if exists "akses per menu" on public.fin_loans;
create policy "akses per menu" on public.fin_loans for all to authenticated
  using (public.can_access('finance')) with check (public.can_access('finance'));
grant select, insert, update, delete on public.fin_loans to authenticated;
revoke all on public.fin_loans from anon;
do $$ begin
  alter publication supabase_realtime add table public.fin_loans;
exception when duplicate_object or undefined_object then null;
end $$;

notify pgrst, 'reload schema';
