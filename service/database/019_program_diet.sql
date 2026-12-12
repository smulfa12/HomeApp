-- =============================================================
--  Rumahku — Migrasi 019: Program Diet (menu Calendar → Diet)
--  - hlt_diet_plan : program (berat awal/target, fase & checkpoint)
--  - hlt_diet_log  : catatan harian (timbang, langkah, kalori, protein,
--                    air, latihan, lingkar pinggang/panggul)
--
--  DATA PRIBADI: tiap akun hanya bisa melihat & mengubah datanya sendiri
--  (termasuk admin). Butuh akses menu "Calendar" (lihat 017).
--
--  Jalankan SEKALI di Supabase: SQL Editor → New query → paste → Run.
--  Aman dijalankan ulang. Jalankan SEBELUM memakai aplikasi v1.54.
-- =============================================================

create table if not exists public.hlt_diet_plan (
  id             text primary key,
  name           text,
  start_date     date not null,
  start_weight   numeric(5,1) not null check (start_weight between 25 and 300),
  target_weight  numeric(5,1) not null check (target_weight between 25 and 300),
  height_cm      numeric(4,1) check (height_cm is null or height_cm between 100 and 230),
  weeks          smallint not null check (weeks between 1 and 104),
  min_kcal       smallint not null default 1200 check (min_kcal between 800 and 3000),
  water_ml       smallint check (water_ml is null or water_ml between 0 and 10000),
  -- [{name, toWeek, kcal, protein, carbs, fat, stepsMin, stepsMax, refeedKcal}]
  phases         jsonb not null default '[]',
  -- [{week, weight}] target berat di akhir minggu tertentu
  checkpoints    jsonb not null default '[]',
  note           text,
  created_at     text,
  updated_at     text,
  created_by     uuid not null default auth.uid() references auth.users (id) on delete cascade
);

create table if not exists public.hlt_diet_log (
  id          text primary key,
  date        date not null,
  weight      numeric(5,1) check (weight is null or weight between 25 and 300),
  step_count  integer check (step_count is null or step_count between 0 and 100000),
  kcal        integer check (kcal is null or kcal between 0 and 10000),
  protein     integer check (protein is null or protein between 0 and 500),
  water_ml    integer check (water_ml is null or water_ml between 0 and 10000),
  waist       numeric(5,1) check (waist is null or waist between 30 and 250),   -- lingkar pinggang (cm)
  hip         numeric(5,1) check (hip is null or hip between 30 and 250),       -- lingkar panggul (cm)
  workout     boolean not null default false,
  note        text,
  created_at  text,
  updated_at  text,
  created_by  uuid not null default auth.uid() references auth.users (id) on delete cascade
);
create index if not exists hlt_diet_log_owner_idx on public.hlt_diet_log (created_by, date);

-- Keamanan: HANYA pemilik + punya akses menu Calendar
do $$
declare t text;
begin
  foreach t in array array['hlt_diet_plan', 'hlt_diet_log'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "pribadi per akun" on public.%I', t);
    execute format('create policy "pribadi per akun" on public.%I for all to authenticated using (created_by = auth.uid() and public.can_access(%L)) with check (created_by = auth.uid() and public.can_access(%L))', t, 'kalender', 'kalender');
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('revoke all on public.%I from anon', t);
    begin
      execute format('alter publication supabase_realtime add table public.%I', t);
    exception when duplicate_object or undefined_object then null;
    end;
  end loop;
end $$;

notify pgrst, 'reload schema';
