-- Rate-limit rows hold an IP address (personal data under the GDPR). A daily
-- limit only needs today's counter, so data minimisation and storage
-- limitation (Art. 5(1)(c) and (e) GDPR) mean older rows go. Each call first
-- deletes every row from earlier days, so nothing outlives its day by more
-- than the time until the next request. The table stays tiny, so this is cheap.

create or replace function public.increment_rate_limit(p_ip_address text, p_endpoint text)
returns integer
language plpgsql
as $$
declare
  v_count integer;
begin
  delete from public.api_rate_limits where request_date < current_date;

  insert into public.api_rate_limits (ip_address, endpoint, request_date, request_count)
  values (p_ip_address, p_endpoint, current_date, 1)
  on conflict (ip_address, endpoint, request_date)
  do update set request_count = api_rate_limits.request_count + 1, updated_at = now()
  returning request_count into v_count;

  return v_count;
end;
$$;

-- create or replace keeps the existing grants (service_role only, see
-- 20260909000000); restated here so this file is correct on its own.
revoke execute on function public.increment_rate_limit(text, text) from public, anon, authenticated;
grant execute on function public.increment_rate_limit(text, text) to service_role;

-- Remove what earlier days already left behind.
delete from public.api_rate_limits where request_date < current_date;
