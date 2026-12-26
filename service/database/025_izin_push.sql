-- =============================================================
--  Rumahku — Migrasi 025: izin baca untuk server push + status pengecekan
--  - Project Supabase baru tidak otomatis memberi izin tabel ke service_role,
--    sehingga Edge Function rumahku-push ditolak ("permission denied for table
--    fin_bills / act_todos") dan pengingat tidak pernah terkirim.
--    Izin yang diberi HANYA baca, dan hanya tabel yang dipakai pengingat.
--    Data pribadi Calendar (hlt_*) TIDAK diberi izin.
--  - push_keys.last_run / last_result: hasil pengecekan otomatis terakhir,
--    ditampilkan di Settings → Notifications.
--
--  Butuh 023. Jalankan SEKALI di Supabase: SQL Editor → New query → paste → Run.
--  Aman dijalankan ulang. Jalankan SEBELUM memakai aplikasi v1.75.
-- =============================================================

do $$
declare t text;
begin
  foreach t in array array['act_todos', 'fin_bills', 'fin_accounts', 'fin_transactions', 'inv_items', 'inv_in_use', 'app_users'] loop
    if to_regclass('public.' || t) is not null then
      execute format('grant select on public.%I to service_role', t);
    end if;
  end loop;
end $$;

alter table public.push_keys add column if not exists last_run    timestamptz;
alter table public.push_keys add column if not exists last_result jsonb;

-- push_status: + kapan server terakhir mengecek & hasilnya (tanpa data siapa pun)
drop function if exists public.push_status(text);
create function public.push_status(p_endpoint text)
returns table (registered boolean, last_ok timestamptz, fail_count integer, server_ready boolean,
               server_last_run timestamptz, server_ok boolean, server_errors jsonb)
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.push_subscriptions where endpoint = p_endpoint and user_id = auth.uid()),
         (select s.last_ok from public.push_subscriptions s where endpoint = p_endpoint and user_id = auth.uid()),
         (select s.fail_count from public.push_subscriptions s where endpoint = p_endpoint and user_id = auth.uid()),
         exists (select 1 from public.push_keys),
         (select k.last_run from public.push_keys k where k.id = 1),
         (select coalesce((k.last_result ->> 'ok')::boolean, false) from public.push_keys k where k.id = 1),
         (select coalesce(k.last_result -> 'errors', '[]'::jsonb) from public.push_keys k where k.id = 1);
$$;
revoke all on function public.push_status(text) from public, anon;
grant execute on function public.push_status(text) to authenticated;

notify pgrst, 'reload schema';
