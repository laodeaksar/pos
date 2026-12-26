-- Rate limit login bersama antar-instance Worker.
-- Tabel hanya diakses service_role lewat RPC; tidak ada akses anon/authenticated.
create table if not exists public.login_attempts (
  rate_key text primary key,
  failure_count integer not null default 0,
  reset_at timestamptz not null
);

alter table public.login_attempts enable row level security;

create or replace function public.login_rate_limit_check(p_key text)
returns boolean
language sql
security definer
set search_path = public
as $$
  select coalesce(
    (select failure_count >= 5 and reset_at > now()
       from public.login_attempts where rate_key = p_key),
    false
  );
$$;

create or replace function public.login_rate_limit_record_failure(p_key text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.login_attempts (rate_key, failure_count, reset_at)
  values (p_key, 1, now() + interval '15 minutes')
  on conflict (rate_key) do update
    set failure_count = case
          when public.login_attempts.reset_at <= now() then 1
          else public.login_attempts.failure_count + 1
        end,
        reset_at = case
          when public.login_attempts.reset_at <= now()
            then now() + interval '15 minutes'
          else public.login_attempts.reset_at
        end;
  delete from public.login_attempts where reset_at <= now() - interval '1 day';
end;
$$;

create or replace function public.login_rate_limit_record_success(p_key text)
returns void
language sql
security definer
set search_path = public
as $$
  delete from public.login_attempts where rate_key = p_key;
$$;

revoke all on table public.login_attempts from anon, authenticated;
revoke all on function public.login_rate_limit_check(text) from anon, authenticated;
revoke all on function public.login_rate_limit_record_failure(text) from anon, authenticated;
revoke all on function public.login_rate_limit_record_success(text) from anon, authenticated;
grant execute on function public.login_rate_limit_check(text) to service_role;
grant execute on function public.login_rate_limit_record_failure(text) to service_role;
grant execute on function public.login_rate_limit_record_success(text) to service_role;
