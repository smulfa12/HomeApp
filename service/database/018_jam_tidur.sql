-- =====================================================================
--  018 — Jurnal: realisasi jam bangun & jam tidur
--  Jalankan SEKALI di Supabase: SQL Editor → New query → paste → Run.
--  Aman dijalankan ulang. Jalankan SEBELUM memakai aplikasi v1.48.
-- =====================================================================
alter table public.hlt_journal add column if not exists wake_time  text;  -- 'HH:MM' bangun pagi itu
alter table public.hlt_journal add column if not exists sleep_time text;  -- 'HH:MM' tidur malam itu (00:00–11:59 = lewat tengah malam)

alter table public.hlt_journal drop constraint if exists hlt_journal_wake_time_chk;
alter table public.hlt_journal add constraint hlt_journal_wake_time_chk check (wake_time is null or wake_time = '' or wake_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$');
alter table public.hlt_journal drop constraint if exists hlt_journal_sleep_time_chk;
alter table public.hlt_journal add constraint hlt_journal_sleep_time_chk check (sleep_time is null or sleep_time = '' or sleep_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$');

notify pgrst, 'reload schema';
