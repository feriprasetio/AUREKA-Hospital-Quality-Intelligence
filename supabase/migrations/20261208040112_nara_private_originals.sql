begin;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('nara-uploads', 'nara-uploads', false, 5242880, array['text/csv', 'text/tab-separated-values', 'text/plain'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

alter table public.nara_sessions add column deleting_at timestamptz;

create policy nara_messages_session_open on public.nara_messages as restrictive for insert to authenticated
with check (exists (
  select 1 from public.nara_sessions as session
  where session.user_id = nara_messages.user_id and session.id = nara_messages.session_id
    and session.deleting_at is null
));

alter table public.nara_attachments
  add column file_name text,
  add column file_hash text,
  add column mime_type text,
  add column original_bytes integer,
  add column storage_path text,
  add constraint nara_attachment_original_check check (
    (file_name is null and file_hash is null and mime_type is null and original_bytes is null and storage_path is null)
    or (
      file_name is not null and char_length(file_name) between 1 and 160
      and file_hash is not null and file_hash ~ '^[0-9a-f]{64}$'
      and mime_type is not null and mime_type in ('text/csv', 'text/tab-separated-values', 'text/plain')
      and original_bytes is not null and original_bytes between 1 and 5242880
      and storage_path is not null
      and storage_path = user_id::text || '/' || session_id || '/' || turn_id::text || '/' || file_hash
    )
  );

grant update (file_name, file_hash, mime_type, original_bytes, storage_path) on public.nara_attachments to authenticated;

create function public.nara_reserve_original(
  p_session_id text, p_turn_id uuid, p_file_name text, p_file_hash text, p_mime_type text, p_original_bytes integer
)
returns text
language plpgsql security invoker set search_path = ''
as $$
declare
  caller uuid := auth.uid();
  object_name text;
begin
  perform 1 from public.nara_sessions
    where user_id = caller and id = p_session_id and deleting_at is null for share;
  if not found then return null; end if;

  update public.nara_attachments
     set file_name = p_file_name, file_hash = p_file_hash, mime_type = p_mime_type,
         original_bytes = p_original_bytes,
         storage_path = caller::text || '/' || p_session_id || '/' || p_turn_id::text || '/' || p_file_hash
   where user_id = caller and session_id = p_session_id and turn_id = p_turn_id
     and (storage_path is null or (file_hash, file_name, mime_type, original_bytes) =
       (p_file_hash, p_file_name, p_mime_type, p_original_bytes))
  returning storage_path into object_name;
  return object_name;
end;
$$;

create function public.nara_can_write_original(p_name text)
returns boolean
language plpgsql security invoker set search_path = ''
as $$
begin
  perform 1 from public.nara_sessions as session
    where session.user_id = (select auth.uid()) and session.deleting_at is null
      and exists (
        select 1 from public.nara_attachments as attachment
        where attachment.user_id = session.user_id and attachment.session_id = session.id
          and attachment.storage_path = p_name
      )
    for share;
  return found;
end;
$$;

-- Keep the Zero-File write block everywhere except explicitly reserved NARA originals.
alter policy aureka_zero_file_insert_block on storage.objects
with check (bucket_id = 'nara-uploads' and public.nara_can_write_original(name));

alter policy aureka_zero_file_update_block on storage.objects
using (bucket_id = 'nara-uploads' and (storage.foldername(name))[1] = (select auth.uid())::text)
with check (bucket_id = 'nara-uploads' and public.nara_can_write_original(name));

-- Existing restrictive SELECT/DELETE blocks must also allow the owner's private bucket.
-- Without these narrow exceptions, uploads cannot be verified, downloaded or removed.
alter policy aureka_zero_file_select_block on storage.objects
using (bucket_id = 'nara-uploads' and (storage.foldername(name))[1] = (select auth.uid())::text);

alter policy aureka_zero_file_delete_block on storage.objects
using (bucket_id = 'nara-uploads' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy nara_original_insert on storage.objects for insert to authenticated
with check (bucket_id = 'nara-uploads' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy nara_original_update on storage.objects for update to authenticated
using (bucket_id = 'nara-uploads' and (storage.foldername(name))[1] = (select auth.uid())::text)
with check (bucket_id = 'nara-uploads' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy nara_original_read on storage.objects for select to authenticated
using (bucket_id = 'nara-uploads' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy nara_original_delete on storage.objects for delete to authenticated
using (bucket_id = 'nara-uploads' and (storage.foldername(name))[1] = (select auth.uid())::text);

create function public.nara_prepare_session_delete(p_session_id text)
returns text[]
language plpgsql security invoker set search_path = ''
as $$
begin
  update public.nara_sessions set deleting_at = coalesce(deleting_at, now())
   where user_id = (select auth.uid()) and id = p_session_id;

  return array(
    select o.name from storage.objects as o
    where o.bucket_id = 'nara-uploads' and (storage.foldername(o.name))[1] = (select auth.uid())::text
      and (storage.foldername(o.name))[2] = p_session_id
  );
end;
$$;

create function public.nara_guard_session_delete()
returns trigger
language plpgsql security invoker set search_path = ''
as $$
begin
  if exists (
    select 1 from storage.objects as o
    where o.bucket_id = 'nara-uploads' and (storage.foldername(o.name))[1] = old.user_id::text
      and (storage.foldername(o.name))[2] = old.id
  ) then
    raise exception 'Remove stored NARA originals before deleting the session';
  end if;
  return old;
end;
$$;

create trigger nara_guard_session_delete before delete on public.nara_sessions
for each row execute function public.nara_guard_session_delete();

revoke all on function public.nara_guard_session_delete() from public, anon;

create function public.nara_list_originals(p_session_id text)
returns table (file_name text, storage_path text)
language sql security invoker set search_path = ''
as $$
  select a.file_name, a.storage_path
  from public.nara_attachments as a
  join storage.objects as o on o.bucket_id = 'nara-uploads' and o.name = a.storage_path
  where a.user_id = (select auth.uid()) and a.session_id = p_session_id
  order by o.created_at desc;
$$;

revoke all on function public.nara_reserve_original(text, uuid, text, text, text, integer),
  public.nara_can_write_original(text), public.nara_prepare_session_delete(text), public.nara_list_originals(text)
  from public, anon;
grant execute on function public.nara_reserve_original(text, uuid, text, text, text, integer),
  public.nara_can_write_original(text), public.nara_prepare_session_delete(text), public.nara_list_originals(text)
  to authenticated;

commit;
