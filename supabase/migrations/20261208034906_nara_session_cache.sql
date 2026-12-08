begin;

-- The retired prototype used UUID session keys and a global cache.
-- Archive only an entirely empty, recognized prototype; never discard data or guess ownership.
do $reconcile$
begin
  if to_regclass('public.nara_sessions') is not null
    or to_regclass('public.nara_messages') is not null
    or to_regclass('public.nara_attachments') is not null
    or to_regclass('public.nara_response_cache') is not null then
    if (select data_type from information_schema.columns
        where table_schema = 'public' and table_name = 'nara_sessions' and column_name = 'id')
        is distinct from 'uuid'
       or to_regclass('public.nara_messages') is null
       or to_regclass('public.nara_attachments') is null
       or to_regclass('public.nara_response_cache') is null then
      raise exception 'Unexpected NARA legacy schema; manual reconciliation required';
    end if;
    lock table public.nara_sessions, public.nara_messages, public.nara_attachments,
      public.nara_response_cache in access exclusive mode;
    if exists (select 1 from public.nara_sessions)
      or exists (select 1 from public.nara_messages)
      or exists (select 1 from public.nara_attachments)
      or exists (select 1 from public.nara_response_cache)
      or exists (select 1 from storage.objects where bucket_id = 'nara-uploads') then
      raise exception 'NARA legacy data exists; refusing automatic schema replacement';
    end if;
    create schema nara_legacy_reconciliation;
    revoke all on schema nara_legacy_reconciliation from public, anon, authenticated;
    revoke all on public.nara_sessions, public.nara_messages,
      public.nara_attachments, public.nara_response_cache from public, anon, authenticated;
    alter table public.nara_sessions set schema nara_legacy_reconciliation;
    alter table public.nara_messages set schema nara_legacy_reconciliation;
    alter table public.nara_attachments set schema nara_legacy_reconciliation;
    alter table public.nara_response_cache set schema nara_legacy_reconciliation;
  end if;
end;
$reconcile$;

create table public.nara_sessions (
  user_id uuid not null references auth.users(id) on delete cascade,
  id text not null check (id ~ '^[a-z0-9]{8,40}$'),
  title text not null check (char_length(title) between 1 and 80),
  module_slug text,
  unit_scope text not null,
  period_scope text not null,
  total_tokens_used bigint not null default 0,
  total_tokens_saved bigint not null default 0,
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);

create table public.nara_messages (
  id bigint generated always as identity primary key,
  user_id uuid not null,
  session_id text not null,
  turn_id uuid not null,
  role text not null check (role in ('user', 'assistant')),
  content text not null check (char_length(content) between 1 and 50000),
  artifact_json jsonb,
  api_engine_used text,
  prompt_tokens integer not null default 0 check (prompt_tokens >= 0),
  completion_tokens integer not null default 0 check (completion_tokens >= 0),
  unique (user_id, session_id, turn_id, role),
  foreign key (user_id, session_id) references public.nara_sessions(user_id, id) on delete cascade
);

create table public.nara_attachments (
  user_id uuid not null,
  session_id text not null,
  turn_id uuid not null,
  distilled_context jsonb not null,
  distilled_tokens integer not null check (distilled_tokens >= 0),
  primary key (user_id, session_id, turn_id),
  foreign key (user_id, session_id) references public.nara_sessions(user_id, id) on delete cascade
);

create table public.nara_response_cache (
  user_id uuid not null references auth.users(id) on delete cascade,
  cache_key text not null check (cache_key ~ '^[0-9a-f]{64}$'),
  response_text text not null check (char_length(response_text) between 1 and 50000),
  artifact_json jsonb not null,
  saved_tokens integer not null default 0 check (saved_tokens >= 0),
  hit_count bigint not null default 0 check (hit_count >= 0),
  expires_at timestamptz not null,
  primary key (user_id, cache_key)
);

create index nara_sessions_recent_idx on public.nara_sessions (user_id, updated_at desc);
create index nara_messages_recent_idx on public.nara_messages (user_id, session_id, id desc);

alter table public.nara_sessions enable row level security;
alter table public.nara_messages enable row level security;
alter table public.nara_attachments enable row level security;
alter table public.nara_response_cache enable row level security;

create policy nara_sessions_owner on public.nara_sessions to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy nara_messages_owner on public.nara_messages to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy nara_attachments_owner on public.nara_attachments to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy nara_cache_owner on public.nara_response_cache to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

revoke all on public.nara_sessions, public.nara_messages, public.nara_attachments, public.nara_response_cache from public, anon, authenticated;
grant select, insert, update, delete on public.nara_sessions, public.nara_response_cache to authenticated;
grant select, insert on public.nara_messages, public.nara_attachments to authenticated;

create function public.nara_lookup_response(p_cache_key text)
returns table (response_text text, artifact_json jsonb, saved_tokens integer, hit_count bigint)
language plpgsql
security invoker
set search_path = ''
as $$
begin
  delete from public.nara_response_cache as cache
   where cache.user_id = (select auth.uid()) and cache.expires_at <= now();
  return query
  update public.nara_response_cache as cache
     set hit_count = cache.hit_count + 1
   where cache.user_id = (select auth.uid()) and cache.cache_key = p_cache_key
     and cache.expires_at > now()
  returning cache.response_text, cache.artifact_json, cache.saved_tokens, cache.hit_count;
end;
$$;

create function public.nara_persist_turn(
  p_session_id text, p_turn_id uuid, p_module_slug text, p_unit_scope text, p_period_scope text,
  p_question text, p_answer text, p_artifact jsonb, p_engine text,
  p_prompt_tokens integer, p_completion_tokens integer, p_saved_tokens integer,
  p_attachment jsonb, p_distilled_tokens integer
)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  caller uuid := auth.uid();
begin
  if caller is null then raise exception 'Authentication required'; end if;

  insert into public.nara_sessions (user_id, id, title, module_slug, unit_scope, period_scope)
  values (caller, p_session_id, left(p_question, 80), p_module_slug, p_unit_scope, p_period_scope)
  on conflict (user_id, id) do nothing;

  perform 1 from public.nara_sessions where user_id = caller and id = p_session_id for update;

  insert into public.nara_messages (user_id, session_id, turn_id, role, content, prompt_tokens)
  values (caller, p_session_id, p_turn_id, 'user', p_question, p_prompt_tokens)
  on conflict (user_id, session_id, turn_id, role) do nothing;
  if not found then return; end if;

  insert into public.nara_messages (user_id, session_id, turn_id, role, content, artifact_json, api_engine_used, completion_tokens)
  values (caller, p_session_id, p_turn_id, 'assistant', p_answer, p_artifact, p_engine, p_completion_tokens);

  if p_attachment is not null then
    insert into public.nara_attachments (user_id, session_id, turn_id, distilled_context, distilled_tokens)
    values (caller, p_session_id, p_turn_id, p_attachment, p_distilled_tokens);
  end if;

  update public.nara_sessions
     set total_tokens_used = total_tokens_used + p_prompt_tokens::bigint + p_completion_tokens,
         total_tokens_saved = total_tokens_saved + p_saved_tokens,
         updated_at = now()
   where user_id = caller and id = p_session_id;
end;
$$;

create function public.nara_delete_session(p_session_id text)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  delete from public.nara_sessions where user_id = (select auth.uid()) and id = p_session_id;
  delete from public.nara_response_cache where user_id = (select auth.uid());
end;
$$;

revoke all on function public.nara_delete_session(text) from public, anon;
grant execute on function public.nara_delete_session(text) to authenticated;
revoke all on function public.nara_lookup_response(text) from public, anon;
revoke all on function public.nara_persist_turn(text, uuid, text, text, text, text, text, jsonb, text, integer, integer, integer, jsonb, integer) from public, anon;
grant execute on function public.nara_lookup_response(text) to authenticated;
grant execute on function public.nara_persist_turn(text, uuid, text, text, text, text, text, jsonb, text, integer, integer, integer, jsonb, integer) to authenticated;

commit;
