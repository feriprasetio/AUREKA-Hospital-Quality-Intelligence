CREATE OR REPLACE FUNCTION public.aureka_actionable_safety(p_year integer, p_room bigint DEFAULT NULL::bigint, p_include_fmea boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
 with incidents as materialized (
   select i.id,i.incident_code,i.incident_type,i.unit_name,i.incident_date,i.status,
     coalesce(i.submitted_at,i.created_at) as reported_at,
     case
       when coalesce(i.summary,'') ~* '(hampir (jatuh|terjatuh)|nyaris (jatuh|terjatuh))' then 'Hampir terjatuh'
       when coalesce(i.summary,'') ~* '(jatuh|terjatuh)' then 'Kejadian terkait jatuh'
       when coalesce(i.summary,'') ~* '(obat|medikasi|dosis)' then 'Kejadian terkait obat'
       when coalesce(i.summary,'') ~* '(identitas|identifikasi|gelang)' then 'Kejadian terkait identifikasi'
       when coalesce(i.summary,'') ~* '(spesimen|sampel)' then 'Kejadian terkait spesimen'
       when coalesce(i.summary,'') ~* '(ular|hewan)' then 'Kejadian terkait lingkungan/hewan'
       when coalesce(i.summary,'') ~* '(infus|kateter)' then 'Kejadian terkait alat/tindakan'
       else null end as case_category
   from aureka_patient_safety.incidents i
   where (p_room is null or i.room_id=p_room)
     and coalesce(i.incident_date,(i.created_at at time zone 'Asia/Pontianak')::date)>=make_date(p_year,1,1)
     and coalesce(i.incident_date,(i.created_at at time zone 'Asia/Pontianak')::date)<make_date(p_year+1,1,1)
 ), latest as (select * from incidents order by (status='draft'), incident_date desc nulls last, reported_at desc nulls last,id desc limit 1),
 candidates as (
   select count(*)::integer as n from incidents i
   where i.status<>'draft' and not exists (select 1 from aureka_risk.fmea_analyses f
     where f.analysis_type='reactive' and f.source_incident_id=i.id)
 )
 select jsonb_build_object('year',p_year,'generated_at',now(),
    'latest',(select to_jsonb(l) from latest l),
    'draft_count',(select count(*)::integer from incidents where status='draft'),
    'submitted_count',(select count(*)::integer from incidents where status<>'draft'),
    'fmea_candidates',case when p_include_fmea and aureka_patient_safety.can_manage_workflow() then (select n from candidates) else null end)
$function$
;
revoke all on function public.aureka_actionable_safety(integer,bigint,boolean) from public,anon;
grant execute on function public.aureka_actionable_safety(integer,bigint,boolean) to authenticated;
