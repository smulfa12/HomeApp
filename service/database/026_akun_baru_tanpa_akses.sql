-- =============================================================
--  Rumahku — Migrasi 026: akun baru TIDAK langsung dapat akses menu
--  Sebelumnya akun yang baru mendaftar otomatis boleh membuka Inventory,
--  Finance, Activities, Calendar & Recipes. Karena kunci publik Supabase
--  memang ada di aplikasi, siapa pun yang tahu alamatnya bisa mendaftar lewat
--  API dan langsung membaca data keuangan keluarga.
--  Sekarang akun baru mulai TANPA akses sampai admin memberinya di
--  Settings → Configure. Akun yang sudah ada tidak berubah.
--
--  Tetap matikan pendaftaran di Supabase: Authentication → Sign In / Providers
--  → "Allow new users to sign up" OFF, lalu undang anggota keluarga lewat
--  Authentication → Users → Invite user.
--
--  Butuh 008. Jalankan SEKALI di SQL Editor. Aman dijalankan ulang.
-- =============================================================

alter table public.app_users alter column menus set default '{}';

notify pgrst, 'reload schema';
