-- Exact monthly reporting evidence, scoped to existing PIC oversight and RLS.
create or replace function public.aureka_actionable_pic_month(p_month date, p_room bigint default null)
returns jsonb language sql stable security invoker set search_path = '' as $$
 with bounds as (
   select date_trunc('month',p_month::timestamp)::date as start_date,
          (date_trunc('month',p_month::timestamp)+interval '1 month')::date as end_date
 ), authorized as materialized (
   select distinct (x->>'user_id')::uuid as user_id,(x->>'room_id')::bigint as room_id,
          x->>'pic_name' as pic_name,x->>'room_name' as room_name
   from jsonb_array_elements(public.aureka_pic_performance_dashboard(1)->'rows') x
   where p_room is null or (x->>'room_id')::bigint=p_room
 ), visible as materialized (
   select a.* from authorized a
   where a.room_id=any(aureka_system.quality_read_room_ids())
 ), stats as (
   select v.user_id,v.room_id,v.pic_name,v.room_name,
     count(q.id)::integer as records,
     min(q.created_at) as first_input_at,max(q.created_at) as last_input_at
   from visible v cross join bounds b
   left join aureka_quality.quality_records q on q.entered_by=v.user_id and q.room_id=v.room_id
     and q.profile_year=extract(year from b.start_date)::integer
     and q.record_date>=b.start_date and q.record_date<b.end_date
     and q.status in ('ready','validated')
   group by v.user_id,v.room_id,v.pic_name,v.room_name
 )
 select jsonb_build_object('month',(select start_date from bounds),'generated_at',now(),
   'scope_complete',(select count(*) from visible)=(select count(*) from authorized),
   'rows',coalesce((select jsonb_agg(to_jsonb(s) order by s.room_name,s.pic_name) from stats s),'[]'::jsonb))
$$;
revoke all on function public.aureka_actionable_pic_month(date,bigint) from public,anon;
grant execute on function public.aureka_actionable_pic_month(date,bigint) to authenticated;

-- No narrative or patient identifiers are returned by this dashboard endpoint.
create or replace function public.aureka_actionable_safety(p_year integer,p_room bigint default null,p_include_fmea boolean default false)
returns jsonb language sql stable security invoker set search_path = '' as $$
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
   where i.status<>'draft' and (p_room is null or i.room_id=p_room)
     and coalesce(i.incident_date,(i.created_at at time zone 'Asia/Pontianak')::date)>=make_date(p_year,1,1)
     and coalesce(i.incident_date,(i.created_at at time zone 'Asia/Pontianak')::date)<make_date(p_year+1,1,1)
 ), latest as (select * from incidents order by reported_at desc nulls last,id desc limit 1),
 candidates as (
   select count(*)::integer as n from incidents i
   where not exists (select 1 from aureka_risk.fmea_analyses f
     where f.analysis_type='reactive' and f.source_incident_id=i.id)
 )
 select jsonb_build_object('year',p_year,'generated_at',now(),
    'latest',(select to_jsonb(l) from latest l),
    'fmea_candidates',case when p_include_fmea and aureka_patient_safety.can_manage_workflow() then (select n from candidates) else null end)
$$;
revoke all on function public.aureka_actionable_safety(integer,bigint,boolean) from public,anon;
grant execute on function public.aureka_actionable_safety(integer,bigint,boolean) to authenticated;
