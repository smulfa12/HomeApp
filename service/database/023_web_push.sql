-- =============================================================
--  Rumahku — Migrasi 023: Web Push (notifikasi walau aplikasi ditutup)
--  - push_subscriptions : alamat push tiap HP yang menyalakan notifikasi
--  - push_sent          : catatan pengingat yang sudah dikirim (supaya tidak dobel)
--  - push_keys          : kunci VAPID — DIBUAT OTOMATIS oleh Edge Function
--                         "rumahku-push" saat pertama dipanggil
--  - Kode rahasia jadwal dibuat otomatis & disimpan di Vault Supabase.
--  - Jadwal (pg_cron) memanggil Edge Function tiap 5 menit; jadwal ini
--    dipasang otomatis oleh Edge Function (memakai alamat project-nya sendiri).
--
--  Tidak ada kunci yang perlu disalin manual. Langkah lengkap: README → Web Push.
--  Jalankan SEKALI di Supabase: SQL Editor → New query → paste → Run.
--  Aman dijalankan ulang. Jalankan SEBELUM memakai aplikasi v1.65.
-- =============================================================

create extension if not exists pg_net with schema extensions;
create extension if not exists pg_cron with schema pg_catalog;
create extension if not exists supabase_vault with schema vault;

/* ---------- Tabel ---------- */

create table if not exists public.push_subscriptions (
  endpoint    text primary key check (endpoint like 'https://%'),
  p256dh      text not null,
  auth        text not null,
  user_id     uuid not null references auth.users (id) on delete cascade,
  types       jsonb not null default '{}'::jsonb,   -- jenis pengingat yang dimatikan: {"stock": false}
  tz          text not null default 'Asia/Jakarta', -- zona waktu HP (jam pengingat kegiatan)
  user_agent  text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  last_ok     timestamptz,
  fail_count  integer not null default 0
);
create index if not exists push_subscriptions_user_idx on public.push_subscriptions (user_id);

create table if not exists public.push_sent (
  key      text primary key,
  sent_at  timestamptz not null default now()
);
create index if not exists push_sent_at_idx on public.push_sent (sent_at);

create table if not exists public.push_keys (
  id           smallint primary key default 1 check (id = 1),
  public_key   text not null,
  private_key  text not null,
  created_at   timestamptz not null default now()
);

-- Keamanan: tabel push hanya dibaca server (Edge Function, service role).
-- HP mendaftar / berhenti lewat fungsi push_subscribe / push_unsubscribe di bawah.
alter table public.push_subscriptions enable row level security;
alter table public.push_sent enable row level security;
alter table public.push_keys enable row level security;
revoke all on public.push_subscriptions, public.push_sent, public.push_keys from anon, authenticated;
grant all on public.push_subscriptions, public.push_sent, public.push_keys to service_role;

/* ---------- Daftar / berhenti (dipanggil aplikasi) ---------- */

-- Satu HP = satu endpoint. Bila HP dipakai akun lain, endpoint pindah ke akun yang login.
create or replace function public.push_subscribe(p_endpoint text, p_p256dh text, p_auth text, p_types jsonb default '{}'::jsonb, p_tz text default 'Asia/Jakarta', p_user_agent text default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Harus login'; end if;
  if p_endpoint is null or p_endpoint not like 'https://%' or length(p_endpoint) > 1000 then raise exception 'Endpoint tidak valid'; end if;
  insert into public.push_subscriptions as s (endpoint, p256dh, auth, user_id, types, tz, user_agent)
  values (p_endpoint, p_p256dh, p_auth, auth.uid(), coalesce(p_types, '{}'::jsonb), coalesce(nullif(p_tz, ''), 'Asia/Jakarta'), left(p_user_agent, 300))
  on conflict (endpoint) do update set
    p256dh = excluded.p256dh, auth = excluded.auth, user_id = excluded.user_id, types = excluded.types,
    tz = excluded.tz, user_agent = excluded.user_agent, updated_at = now(), fail_count = 0;
end;
$$;

create or replace function public.push_unsubscribe(p_endpoint text)
returns void language sql security definer set search_path = public as $$
  delete from public.push_subscriptions where endpoint = p_endpoint and user_id = auth.uid();
$$;

-- Status untuk layar Settings: HP ini terdaftar? kapan terakhir berhasil dikirim?
create or replace function public.push_status(p_endpoint text)
returns table (registered boolean, last_ok timestamptz, fail_count integer, server_ready boolean)
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.push_subscriptions where endpoint = p_endpoint and user_id = auth.uid()),
         (select s.last_ok from public.push_subscriptions s where endpoint = p_endpoint and user_id = auth.uid()),
         (select s.fail_count from public.push_subscriptions s where endpoint = p_endpoint and user_id = auth.uid()),
         exists (select 1 from public.push_keys);
$$;

revoke all on function public.push_subscribe(text, text, text, jsonb, text, text) from public, anon;
revoke all on function public.push_unsubscribe(text) from public, anon;
revoke all on function public.push_status(text) from public, anon;
grant execute on function public.push_subscribe(text, text, text, jsonb, text, text) to authenticated;
grant execute on function public.push_unsubscribe(text) to authenticated;
grant execute on function public.push_status(text) to authenticated;

/* ---------- Kode rahasia jadwal (Vault) ---------- */

do $$
begin
  if not exists (select 1 from vault.secrets where name = 'rumahku_push_secret') then
    perform vault.create_secret(replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''), 'rumahku_push_secret', 'Kode jadwal Web Push Rumahku');
  end if;
end $$;

-- Hanya server (service role) yang boleh membaca kode ini.
create or replace function public.push_cron_secret()
returns text language sql stable security definer set search_path = '' as $$
  select decrypted_secret from vault.decrypted_secrets where name = 'rumahku_push_secret' limit 1;
$$;

-- Pasang / perbarui jadwal tiap 5 menit ke alamat Edge Function (dipanggil oleh Edge Function).
create or replace function public.push_ensure_cron(p_url text)
returns void language plpgsql security definer set search_path = public as $$
declare
  cmd text;
begin
  if p_url is null or p_url !~ '^https://[a-z0-9.-]+/functions/v1/rumahku-push$' then raise exception 'URL tidak valid'; end if;
  cmd := format($cmd$
    select net.http_post(
      url := %L,
      headers := jsonb_build_object('Content-Type', 'application/json', 'x-rumahku-secret', public.push_cron_secret()),
      body := '{"run":"cron"}'::jsonb,
      timeout_milliseconds := 25000
    );
  $cmd$, p_url);
  if not exists (select 1 from cron.job where jobname = 'rumahku-push' and command = cmd) then
    perform cron.schedule('rumahku-push', '*/5 * * * *', cmd);
  end if;
end;
$$;

revoke all on function public.push_cron_secret() from public, anon, authenticated;
revoke all on function public.push_ensure_cron(text) from public, anon, authenticated;
grant execute on function public.push_cron_secret() to service_role;
grant execute on function public.push_ensure_cron(text) to service_role;

-- Catatan kiriman > 8 hari dibuang tiap hari
select cron.schedule('rumahku-push-cleanup', '17 3 * * *', $$delete from public.push_sent where sent_at < now() - interval '8 days'$$);
