-- =============================================================
--  Rumahku — Migrasi 027: Log harian di Home (air, makan, pup, sholat)
--  - hlt_day_log : satu baris per tanggal per akun
--                  water   = daftar minum [{ml, at}]
--                  meals   = daftar makan [{id, slot, name, emoji, portion, kcal, protein, carbs, fat, fiber, at, source}]
--                  poop    = jam-jam pup ['07:10', …]
--                  prayers = sholat yang sudah ['subuh', 'dzuhur', …]
--  - hlt_foods   : makanan "Punyaku" (ditulis / diubah sendiri), muncul di pencarian
--
--  DATA PRIBADI: tiap akun hanya bisa melihat & mengubah datanya sendiri
--  (termasuk admin). Butuh akses menu "Calendar" (lihat 017).
--
--  Jalankan SEKALI di Supabase: SQL Editor → New query → paste → Run.
--  Aman dijalankan ulang. Jalankan SEBELUM memakai aplikasi v1.81.
-- =============================================================

create table if not exists public.hlt_day_log (
  id          text primary key,
  date        date not null,
  water       jsonb not null default '[]',
  meals       jsonb not null default '[]',
  poop        text[] not null default '{}',
  prayers     text[] not null default '{}',
  created_at  text,
  updated_at  text,
  created_by  uuid not null default auth.uid() references auth.users (id) on delete cascade,
  constraint hlt_day_log_water_arr check (jsonb_typeof(water) = 'array' and jsonb_array_length(water) <= 100),
  constraint hlt_day_log_meals_arr check (jsonb_typeof(meals) = 'array' and jsonb_array_length(meals) <= 60),
  constraint hlt_day_log_poop_len check (cardinality(poop) <= 20),
  constraint hlt_day_log_prayers_ok check (prayers <@ array['subuh', 'dzuhur', 'ashar', 'maghrib', 'isya']::text[])
);
create index if not exists hlt_day_log_owner_idx on public.hlt_day_log (created_by, date);

create table if not exists public.hlt_foods (
  id          text primary key,
  name        text not null check (length(name) between 1 and 60),
  emoji       text,
  portion     text,                                   -- cth. "1 mangkuk"
  kcal        numeric not null default 0 check (kcal between 0 and 5000),
  protein     numeric check (protein between 0 and 500),
  carbs       numeric check (carbs between 0 and 1000),
  fat         numeric check (fat between 0 and 500),
  fiber       numeric check (fiber between 0 and 200),
  uses        integer not null default 0,
  created_at  text,
  updated_at  text,
  created_by  uuid not null default auth.uid() references auth.users (id) on delete cascade
);
create index if not exists hlt_foods_owner_idx on public.hlt_foods (created_by);

-- Keamanan: HANYA pemilik + punya akses menu Calendar
do $$
declare t text;
begin
  foreach t in array array['hlt_day_log', 'hlt_foods'] loop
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
