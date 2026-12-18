-- The keep-alive workflow authenticates with the publishable (anon) key, so
-- GitHub never holds the service-role key. keepalive() returns a constant and
-- touches no table, so letting the anon role call it exposes nothing.
-- increment_rate_limit stays service_role only.
grant execute on function public.keepalive() to anon;
