-- =============================================================
--  Rumahku — Migrasi 014: barang "In Use" yang habis mengurangi stok
--  stock_mode : kapan stok dikurangi — 'start' (saat mulai dipakai, mis. dari
--               Stock Out) atau 'finish' (saat ditandai habis / dibuang);
--               kosong = belum dikurangi / bukan barang stok
--  stock_qty  : jumlah stok yang dikurangi (dikembalikan bila "pakai lagi")
--
--  Jalankan SEKALI di Supabase: SQL Editor → New query → paste → Run.
--  Aman dijalankan ulang. Butuh migrasi 011 & 012.
-- =============================================================

alter table public.inv_in_use add column if not exists stock_mode text;
alter table public.inv_in_use add column if not exists stock_qty double precision;
alter table public.inv_in_use drop constraint if exists inv_in_use_stock_mode_check;
alter table public.inv_in_use add constraint inv_in_use_stock_mode_check
  check (stock_mode is null or stock_mode in ('start', 'finish'));

-- Data lama: bila pada tanggal dibuka ada stok keluar untuk barang yang sama,
-- berarti stok sudah dikurangi saat mulai dipakai (dari Stock Out) → 'start'.
-- Yang sudah selesai sebelumnya juga dianggap 'start' (tidak dikurangi ulang).
update public.inv_in_use u set stock_mode = 'start', stock_qty = u.qty
  where u.stock_mode is null and u.item_id is not null
    and (u.finished_on is not null
         or exists (select 1 from public.inv_movements m
                    where m.item_id = u.item_id and m.type = 'out' and m.date = u.opened_on));

notify pgrst, 'reload schema';
