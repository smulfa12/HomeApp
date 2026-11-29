-- =============================================================
--  Rumahku — Migrasi 011: katalog barang yang SEDANG DIPAKAI
--  (sudah dibuka / dipakai, bukan stok) beserta tanggal kedaluwarsanya
--  sendiri, mis. susu kotak dibuka → habiskan dalam 3 hari.
--
--  Jalankan SEKALI di Supabase: SQL Editor → New query → paste → Run.
--  Aman dijalankan ulang. Butuh migrasi 008 (role & akses menu).
-- =============================================================

create table if not exists public.inv_in_use (
  id           text primary key,
  item_id      text references public.inv_items (id) on delete set null,  -- barang asalnya (boleh kosong)
  name         text not null,
  qty          double precision not null default 1 check (qty > 0),
  unit         text,
  opened_on    date not null,          -- mulai dipakai / dibuka
  expiry       date,                   -- kedaluwarsa setelah dibuka
  location     text,
  note         text,
  finished_on  date,                   -- terisi = sudah habis / dibuang
  created_at   text,
  updated_at   text,
  created_by   uuid default auth.uid() references auth.users (id) on delete set null,
  check (expiry is null or expiry >= opened_on),
  check (finished_on is null or finished_on >= opened_on)
);
create index if not exists inv_in_use_item_id_idx on public.inv_in_use (item_id);
create index if not exists inv_in_use_active_idx on public.inv_in_use (expiry) where finished_on is null;

alter table public.inv_in_use enable row level security;
drop policy if exists "akses per menu" on public.inv_in_use;
create policy "akses per menu" on public.inv_in_use for all to authenticated
  using (public.can_access('inventory')) with check (public.can_access('inventory'));
grant select, insert, update, delete on public.inv_in_use to authenticated;
revoke all on public.inv_in_use from anon;
do $$ begin
  alter publication supabase_realtime add table public.inv_in_use;
exception when duplicate_object or undefined_object then null;
end $$;

notify pgrst, 'reload schema';
