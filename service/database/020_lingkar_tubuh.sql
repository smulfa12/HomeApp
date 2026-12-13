-- =====================================================================
--  020 — Program diet: lingkar perut, perut bawah & lengan atas + target lingkar
--  Jalankan SEKALI di Supabase: SQL Editor → New query → paste → Run.
--  Aman dijalankan ulang. Jalankan SEBELUM memakai aplikasi v1.58.
-- =====================================================================
alter table public.hlt_diet_log add column if not exists belly       numeric(5,1);  -- lingkar perut sejajar pusar (cm)
alter table public.hlt_diet_log add column if not exists lower_belly numeric(5,1);  -- lingkar perut bawah ± 5 cm di bawah pusar (cm)
alter table public.hlt_diet_log add column if not exists arm         numeric(4,1);  -- lingkar lengan atas (cm)

alter table public.hlt_diet_log drop constraint if exists hlt_diet_log_belly_chk;
alter table public.hlt_diet_log add constraint hlt_diet_log_belly_chk check (belly is null or belly between 30 and 250);
alter table public.hlt_diet_log drop constraint if exists hlt_diet_log_lower_belly_chk;
alter table public.hlt_diet_log add constraint hlt_diet_log_lower_belly_chk check (lower_belly is null or lower_belly between 30 and 250);
alter table public.hlt_diet_log drop constraint if exists hlt_diet_log_arm_chk;
alter table public.hlt_diet_log add constraint hlt_diet_log_arm_chk check (arm is null or arm between 10 and 80);

-- target lingkar per bagian tubuh (cm): {"waist":78,"belly":82,"lowerBelly":86,"hip":95,"arm":28}
alter table public.hlt_diet_plan add column if not exists measure_targets jsonb not null default '{}';

-- muat ulang skema API supaya kolom baru langsung dikenal
notify pgrst, 'reload schema';
