-- =============================================================
--  Rumahku — Migrasi 024: Kelompok stok (Inventory)
--  Barang beda merek tapi sama kebutuhan (mis. kantong sampah merk A & B)
--  diberi nama kelompok yang sama. Minimum stok dihitung dari TOTAL stok
--  kelompok, jadi merk A habis tidak masuk daftar belanja selama merk B ada.
--
--  Jalankan SEKALI di Supabase: SQL Editor → New query → paste → Run.
--  Aman dijalankan ulang. Jalankan SEBELUM memakai aplikasi v1.68.
-- =============================================================

alter table public.inv_items add column if not exists stock_group text;

alter table public.inv_items drop constraint if exists inv_items_stock_group_check;
alter table public.inv_items add  constraint inv_items_stock_group_check check (stock_group is null or length(stock_group) <= 60);

create index if not exists inv_items_stock_group_idx on public.inv_items (lower(stock_group)) where stock_group is not null;

notify pgrst, 'reload schema';
