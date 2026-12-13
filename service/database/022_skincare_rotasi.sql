-- =============================================================
--  Rumahku — Migrasi 022: Jadwal Skincare — rotasi, periode, takaran, vitamin
--  - kind 'supp' (💊 Vitamin & suplemen) selain skin / body
--  - note          : takaran / catatan singkat (mis. "¼ sdt", "1 pump")
--  - cycle_*       : rotasi N malam (skin cycling), mis. glycolic malam 1 & 9 dari 16
--  - start_on/end_on: periode pakai (mulai bertahap / sementara)
--
--  Butuh 021 sudah dijalankan. Jalankan SEBELUM memakai aplikasi v1.62.
--  Aman dijalankan ulang.
-- =============================================================

alter table public.hlt_care_steps add column if not exists note         text;
alter table public.hlt_care_steps add column if not exists cycle_len    smallint not null default 0;
alter table public.hlt_care_steps add column if not exists cycle_start  date;
alter table public.hlt_care_steps add column if not exists cycle_nights smallint[] not null default '{}';
alter table public.hlt_care_steps add column if not exists start_on     date;
alter table public.hlt_care_steps add column if not exists end_on       date;

alter table public.hlt_care_steps drop constraint if exists hlt_care_steps_kind_check;
alter table public.hlt_care_steps add  constraint hlt_care_steps_kind_check check (kind in ('skin', 'body', 'supp'));

alter table public.hlt_care_steps drop constraint if exists hlt_care_steps_cycle_check;
alter table public.hlt_care_steps add  constraint hlt_care_steps_cycle_check
  check (cycle_len = 0 or (cycle_len between 2 and 31 and cycle_start is not null));

alter table public.hlt_care_steps drop constraint if exists hlt_care_steps_note_check;
alter table public.hlt_care_steps add  constraint hlt_care_steps_note_check check (note is null or length(note) <= 200);

notify pgrst, 'reload schema';
