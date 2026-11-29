CREATE OR REPLACE FUNCTION public.aureka_gov_save_action(p jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'aureka_governance', 'aureka_system', 'public', 'auth'
AS $function$
declare v record; v_id uuid := nullif(p->>'id','')::uuid; a record; v_method text;
begin
  select * into v from aureka_governance.me();
  if v.role_code is null then raise exception 'Akses ditolak.'; end if;
  v_method := coalesce(nullif(p->>'improvement_method',''),'PDSA');
  if v_method not in ('PDSA','PDCA') then raise exception 'Metode perbaikan harus PDSA atau PDCA.'; end if;
  if v_id is null then
    if length(trim(coalesce(p->>'cycle_plan',''))) < 5 or length(trim(coalesce(p->>'cycle_do',''))) < 5
       or length(trim(coalesce(p->>'cycle_study_check',''))) < 5 or length(trim(coalesce(p->>'cycle_act',''))) < 5 then
      raise exception 'Lengkapi seluruh tahap Plan, Do, Study/Check, dan Act sebelum menyimpan RTL.';
    end if;
    if v.role_code not in ('ADMIN','PMKP') then raise exception 'Hanya Komite PMKP / Super Admin yang dapat membuat RTL.'; end if;
    insert into aureka_governance.actions
      (recommendation_id,parent_action_id,title,description,responsible_level,assigned_to_name,assigned_room_id,due_date,
       expected_output,improvement_method,cycle_plan,cycle_do,cycle_study_check,cycle_act)
    values
      (nullif(p->>'recommendation_id','')::uuid,nullif(p->>'parent_action_id','')::uuid,p->>'title',coalesce(p->>'description',''),
       p->>'responsible_level',nullif(p->>'assigned_to_name',''),nullif(p->>'assigned_room_id','')::bigint,
       nullif(p->>'due_date','')::date,coalesce(p->>'expected_output',''),v_method,
       coalesce(p->>'cycle_plan',''),coalesce(p->>'cycle_do',''),coalesce(p->>'cycle_study_check',''),coalesce(p->>'cycle_act',''))
    returning id into v_id;
    perform aureka_governance.write_audit('create','action',v_id::text,p);
    return v_id;
  end if;
  select * into a from aureka_governance.actions where id=v_id for update;
  if not found then raise exception 'RTL tidak ditemukan.'; end if;
  if p->>'status'='terverifikasi' and a.status is distinct from 'terverifikasi' then raise exception 'Status terverifikasi hanya melalui evaluasi efektivitas.' using errcode='22023';end if;
  if a.status='terverifikasi' and coalesce(nullif(p->>'status',''),a.status)='terverifikasi' and (p ? 'cycle_plan' or p ? 'cycle_do' or p ? 'cycle_study_check' or p ? 'cycle_act' or p ? 'expected_output' or p ? 'evidence_url' or p ? 'recommendation_id' or p ? 'parent_action_id' or p ? 'assigned_room_id' or p ? 'title' or p ? 'description' or p ? 'improvement_method') then raise exception 'Buka kembali RTL sebelum mengubah bukti atau ruang lingkup yang telah diverifikasi.' using errcode='22023';end if;
  if (p ? 'improvement_method' or p ? 'cycle_plan' or p ? 'cycle_do' or p ? 'cycle_study_check' or p ? 'cycle_act') and (
       length(trim(coalesce(p->>'cycle_plan',a.cycle_plan))) < 5 or
       length(trim(coalesce(p->>'cycle_do',a.cycle_do))) < 5 or
       length(trim(coalesce(p->>'cycle_study_check',a.cycle_study_check))) < 5 or
       length(trim(coalesce(p->>'cycle_act',a.cycle_act))) < 5
     ) then
    raise exception 'Lengkapi seluruh tahap Plan, Do, Study/Check, dan Act sebelum menyimpan RTL.';
  end if;
  if v.role_code in ('ADMIN','PMKP') then
    update aureka_governance.actions set
      recommendation_id=case when p ? 'recommendation_id' then nullif(p->>'recommendation_id','')::uuid else recommendation_id end,
      parent_action_id=case when p ? 'parent_action_id' then nullif(p->>'parent_action_id','')::uuid else parent_action_id end,
      title=coalesce(nullif(p->>'title',''),title),description=coalesce(p->>'description',description),
      responsible_level=coalesce(nullif(p->>'responsible_level',''),responsible_level),
      assigned_to_name=case when p ? 'assigned_to_name' then nullif(p->>'assigned_to_name','') else assigned_to_name end,
      assigned_room_id=case when p ? 'assigned_room_id' then nullif(p->>'assigned_room_id','')::bigint else assigned_room_id end,
      due_date=case when p ? 'due_date' then nullif(p->>'due_date','')::date else due_date end,
      expected_output=coalesce(p->>'expected_output',expected_output),
      improvement_method=coalesce(nullif(p->>'improvement_method',''),improvement_method),
      cycle_plan=coalesce(p->>'cycle_plan',cycle_plan),cycle_do=coalesce(p->>'cycle_do',cycle_do),
      cycle_study_check=coalesce(p->>'cycle_study_check',cycle_study_check),cycle_act=coalesce(p->>'cycle_act',cycle_act),
      status=coalesce(nullif(p->>'status',''),status),progress_note=coalesce(p->>'progress_note',progress_note),
      evidence_url=case when p ? 'evidence_url' then nullif(p->>'evidence_url','') else evidence_url end,updated_at=now()
    where id=v_id;
  elsif (a.responsible_level=v.role_code) or
    (a.responsible_level='UNIT' and v.role_code in ('PIC','VALIDATOR') and a.assigned_room_id=v.room_id) then
    if coalesce(p->>'status','') not in ('','berjalan','selesai') then
      raise exception 'Penanggung jawab hanya dapat mengubah status ke berjalan/selesai.';
    end if;
    update aureka_governance.actions set status=coalesce(nullif(p->>'status',''),status),
      progress_note=coalesce(p->>'progress_note',progress_note),
      evidence_url=case when p ? 'evidence_url' then nullif(p->>'evidence_url','') else evidence_url end,updated_at=now()
    where id=v_id;
  else
    raise exception 'RTL ini bukan dalam lingkup penugasan Anda.';
  end if;
  perform aureka_governance.write_audit('update','action',v_id::text,p);
  return v_id;
end;
$function$;
create or replace function aureka_governance.action_evaluation_contract(p_result text,p_decision text,p_note text,p_has_evidence boolean,p_has_output boolean,p_cycle_complete boolean)
returns boolean language sql immutable security invoker set search_path='' as $$
 select coalesce(p_result in ('efektif','sebagian','tidak_efektif') and p_decision in ('ditutup','dilanjutkan') and length(btrim(p_note))>=10
 and (p_decision='dilanjutkan' or (p_result='efektif' and p_has_evidence and p_has_output and p_cycle_complete)),false)
$$;
revoke all on function aureka_governance.action_evaluation_contract(text,text,text,boolean,boolean,boolean) from public,anon,authenticated,service_role;
create or replace function public.aureka_gov_evaluate_action(p_action_id uuid,p_result text,p_decision text,p_note text,p_evidence_url text default null)
returns uuid language plpgsql security definer set search_path='' as $$
declare v record; a aureka_governance.actions%rowtype; v_id uuid;
begin
 select * into v from aureka_governance.me();
 if auth.uid() is null or coalesce(v.role_code,'') not in ('ADMIN','PMKP','DIREKTUR')
 then raise exception 'Akses evaluasi efektivitas ditolak.' using errcode='42501';end if;
 select * into a from aureka_governance.actions x where x.id=p_action_id and aureka_system.can_access_room_or_global(x.assigned_room_id) for update;
 if not found then raise exception 'RTL tidak tersedia pada cakupan akun.' using errcode='42501';end if;
 if a.status is distinct from 'selesai' then raise exception 'Evaluasi hanya untuk RTL selesai yang menunggu verifikasi.' using errcode='22023';end if;
 if not aureka_governance.action_evaluation_contract(p_result,p_decision,p_note,
  nullif(btrim(p_evidence_url),'') is not null or nullif(btrim(a.evidence_url),'') is not null,
  nullif(btrim(a.expected_output),'') is not null,
  length(btrim(coalesce(a.cycle_plan,'')))>=5 and length(btrim(coalesce(a.cycle_do,'')))>=5 and length(btrim(coalesce(a.cycle_study_check,'')))>=5 and length(btrim(coalesce(a.cycle_act,'')))>=5)
 then raise exception 'Evaluasi memerlukan dasar penilaian. Penutupan hanya untuk hasil efektif dengan output, empat tahap siklus dan tautan bukti.' using errcode='22023';end if;
 if p_decision='ditutup' and v.role_code in ('ADMIN','PMKP') and exists(
 select 1 from aureka_governance.action_source_links l
 left join lateral (select c.source_id,c.source_status from aureka_governance.improvement_source_catalog(l.source_kind) c where c.source_id=l.source_id) s on true
 where l.action_id=p_action_id and l.unlinked_at is null and (s.source_id is null or lower(coalesce(s.source_status,'')) in ('archived','dibatalkan','cancelled','canceled','withdrawn','revoked','inactive')))
 then raise exception 'Relasi sumber RTL tidak tersedia atau tidak aktif. Rekonsiliasi sebelum penutupan.' using errcode='22023';end if;
 -- Directors may evaluate their authorized actions but source detail catalog remains PMKP/ADMIN only.
 if p_decision='ditutup' and v.role_code='DIREKTUR' and exists(select 1 from aureka_governance.action_source_links l where l.action_id=p_action_id and l.unlinked_at is null)
 then raise exception 'RTL dengan relasi lintas modul memerlukan verifikasi sumber oleh PMKP atau Admin.' using errcode='42501';end if;
 insert into aureka_governance.action_evaluations(action_id,result,decision,note,evidence_url,evaluator_user_id,evaluator_name)
 values(p_action_id,p_result,p_decision,btrim(p_note),coalesce(nullif(btrim(p_evidence_url),''),nullif(btrim(a.evidence_url),'')),v.user_id,v.full_name) returning id into v_id;
 update aureka_governance.actions set status=case when p_decision='ditutup' then 'terverifikasi' else 'berjalan' end,updated_at=now() where id=p_action_id;
 perform aureka_governance.write_audit('evaluate','action',p_action_id::text,jsonb_build_object('result',p_result,'decision',p_decision,'evaluation_id',v_id));
 return v_id;
end;$$;
revoke all on function public.aureka_gov_evaluate_action(uuid,text,text,text,text) from public,anon;
grant execute on function public.aureka_gov_evaluate_action(uuid,text,text,text,text) to authenticated;
do $test$ begin
 if not aureka_governance.action_evaluation_contract('efektif','ditutup','Bukti lengkap',true,true,true)
 or not aureka_governance.action_evaluation_contract('sebagian','dilanjutkan','Bukti lengkap',false,false,false)
 or aureka_governance.action_evaluation_contract('tidak_efektif','ditutup','Bukti lengkap',true,true,true)
 or aureka_governance.action_evaluation_contract('efektif','ditutup','Bukti lengkap',false,true,true)
 or aureka_governance.action_evaluation_contract('efektif','ditutup','Bukti lengkap',true,false,true)
 or aureka_governance.action_evaluation_contract('efektif','ditutup','Bukti lengkap',true,true,false)
 or aureka_governance.action_evaluation_contract(null,'ditutup','Bukti lengkap',true,true,true)
 then raise exception 'Evaluation contract regression';end if;
 begin perform public.aureka_gov_evaluate_action('00000000-0000-0000-0000-000000000000','efektif','ditutup','Bukti lengkap','https://example.invalid');raise exception 'Unauthorized evaluation accepted';exception when insufficient_privilege then null;end;
end;$test$;

