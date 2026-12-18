-- Visitors' chats, chat summaries and saved article summaries now live only in
-- their own browser (IndexedDB). The server keeps none of them, so the tables
-- go, along with any rows already stored. Those rows were tied to anonymous
-- session cookies and cannot be matched to anyone's browser anyway.
-- Only api_rate_limits and increment_rate_limit stay.
--
-- Deploy order: ship the code that no longer reads these tables first, then
-- apply this migration.

drop function if exists public.get_chat_session_previews();
drop table if exists public.chat_session_summary cascade;
drop table if exists public.chatbot_messages cascade;
drop table if exists public.articles_summary cascade;

-- keepalive: a tiny read-only call for the scheduled GitHub Actions job
-- (.github/workflows/supabase-keepalive.yml). Supabase pauses free projects
-- after about a week without activity; a real database call every few days
-- keeps it awake. It touches no table and returns a constant.
create or replace function public.keepalive()
returns integer
language sql
stable
as $$
  select 1;
$$;

-- Same lock-down as increment_rate_limit (20260909000000): Supabase grants
-- EXECUTE to anon/authenticated through default privileges, so revoke both.
revoke execute on function public.keepalive() from public, anon, authenticated;
grant execute on function public.keepalive() to service_role;
