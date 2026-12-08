begin;

update storage.buckets
set allowed_mime_types = array[
  'text/csv', 'text/tab-separated-values', 'text/plain', 'application/json',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'application/pdf'
]
where id = 'nara-uploads' and public = false;

alter table public.nara_attachments drop constraint nara_attachment_original_check;
alter table public.nara_attachments add constraint nara_attachment_original_check check (
  (file_name is null and file_hash is null and mime_type is null and original_bytes is null and storage_path is null)
  or (
    file_name is not null and char_length(file_name) between 1 and 160
    and file_hash is not null and file_hash ~ '^[0-9a-f]{64}$'
    and mime_type is not null and mime_type in (
      'text/csv', 'text/tab-separated-values', 'text/plain', 'application/json',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'application/pdf'
    )
    and original_bytes is not null and original_bytes between 1 and 5242880
    and storage_path is not null
    and storage_path = user_id::text || '/' || session_id || '/' || turn_id::text || '/' || file_hash
  )
);

commit;
