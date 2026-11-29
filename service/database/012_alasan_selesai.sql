-- =============================================================
--  Rumahku — Migrasi 012: alasan barang "In Use" selesai
--  (habis dipakai / dibuang karena kedaluwarsa) untuk menu Expiring Items.
--
--  Jalankan SEKALI di Supabase: SQL Editor → New query → paste → Run.
--  Aman dijalankan ulang. Butuh migrasi 011.
-- =============================================================

alter table public.inv_in_use add column if not exists finish_reason text;
alter table public.inv_in_use drop constraint if exists inv_in_use_finish_reason_check;
alter table public.inv_in_use add constraint inv_in_use_finish_reason_check
  check (finish_reason is null or finish_reason in ('used', 'wasted'));
-- yang sudah selesai sebelumnya dianggap habis dipakai
update public.inv_in_use set finish_reason = 'used' where finished_on is not null and finish_reason is null;

-- catatan: riwayat stok (inv_movements.type) memakai jenis baru 'waste' = dibuang

notify pgrst, 'reload schema';
