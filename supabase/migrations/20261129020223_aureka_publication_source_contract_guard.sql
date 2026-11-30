
-- Exact source comparison for new safety/risk drafts and their approvals.
-- Existing published history and withdrawals are unaffected.
create or replace function aureka_system.publication_safe_partition(p_rows jsonb)
returns jsonb language sql immutable security invoker set search_path='' as $$
 select case when jsonb_typeof(p_rows)='array' and jsonb_array_length(p_rows)>0
 and not exists(select 1 from jsonb_array_elements(p_rows) x where jsonb_typeof(x->'count') is distinct from 'number' or (x->>'count')::numeric<0 or (x->>'count')::numeric between 1 and 4)
 and exists(select 1 from jsonb_array_elements(p_rows) x where (x->>'count')::numeric>0)
 then p_rows else '[]'::jsonb end
$$;
revoke all on function aureka_system.publication_safe_partition(jsonb) from public,anon,authenticated;
create or replace function aureka_system.enforce_publication_source_contract()
returns trigger language plpgsql security invoker set search_path='' as $$
declare
 v_summary jsonb; v_data jsonb; v_expected jsonb:='{}'::jsonb; v_part jsonb;
 v_year integer; v_row jsonb; v_code text; v_seen text[]:='{}';
 v_actual numeric; v_target numeric; v_n numeric; v_d numeric; v_op text; v_met boolean;
 v_title text; v_profile record;
begin
 if tg_op='UPDATE' then
   if new.status is distinct from 'published' or old.status is not distinct from 'published' then return new; end if;
 end if;
 if auth.uid() is null or not coalesce(aureka_system.password_rotation_complete(),false) then
   raise exception 'Akses publikasi ditolak.' using errcode='42501';
 end if;
 if jsonb_typeof(new.payload) is distinct from 'object' or new.period_label is null then
   raise exception 'Kontrak publikasi tidak valid.' using errcode='22023';
 end if;
 if new.domain in ('safety','risk') then
   if new.period_label !~ '^20[0-9]{2}$' then raise exception 'Periode publikasi agregat tidak valid.' using errcode='22023'; end if;
   v_year:=new.period_label::integer;
   v_summary:=public.aureka_gov_infographics_summary_secure(v_year,null);
   if v_summary->>'year' is distinct from v_year::text or v_summary->'room_id' is distinct from 'null'::jsonb then
     raise exception 'Cakupan rumah sakit tidak tersedia.' using errcode='42501';
   end if;
   v_data:=case when new.domain='safety' then v_summary->'incidents' else v_summary->'risk' end;
   select aureka_system.publication_safe_partition(coalesce(jsonb_agg(jsonb_build_object('label',v_year::text||'-'||lpad(x->>'month',2,'0'),'count',x->'total') order by (x->>'month')::integer),'[]'::jsonb)) into v_part
   from jsonb_array_elements(v_data->'monthly') x;
   if jsonb_array_length(v_part)>0 then v_expected:=v_expected||jsonb_build_object('monthly',v_part); end if;
   if new.domain='safety' then
     v_part:=aureka_system.publication_safe_partition(jsonb_build_array(jsonb_build_object('label','Terbuka','count',v_data->'open'),jsonb_build_object('label','Ditutup','count',v_data->'closed')));
     if jsonb_array_length(v_part)>0 and (v_data->>'open')::numeric+(v_data->>'closed')::numeric=(v_data->>'total')::numeric then v_expected:=v_expected||jsonb_build_object('actions',v_part); end if;
   else
     select aureka_system.publication_safe_partition(coalesce(jsonb_agg(jsonb_build_object('label',x->>'label','count',x->'count')),'[]'::jsonb)) into v_part
     from jsonb_array_elements(v_data->'levels') x where x->>'label' ~* '^(very high|high|moderate|medium|low|very low|sangat tinggi|tinggi|sedang|rendah|sangat rendah)$';
     if jsonb_array_length(v_part)>0 and (select sum((x->>'count')::numeric) from jsonb_array_elements(v_part) x)=(v_data->>'total')::numeric then v_expected:=v_expected||jsonb_build_object('levels',v_part); end if;
   end if;
   if v_expected='{}'::jsonb or not (new.payload @> v_expected and v_expected @> new.payload)
   or exists(select 1 from jsonb_each(new.payload) e where case when jsonb_typeof(e.value)='array' then jsonb_array_length(e.value) is distinct from jsonb_array_length(v_expected->e.key) else true end) then
     raise exception 'Agregat publik tidak sesuai sumber terkini atau batas privasi. Buat ulang draf.' using errcode='22023';
   end if;
   return new;
 end if;
 if new.domain is distinct from 'inm' or not coalesce(public.aureka_has_permission('quality.read.aggregate'),false) then raise exception 'Akses agregat mutu ditolak.' using errcode='42501'; end if;
 if new.period_label !~ '^20[0-9]{2}-(0[1-9]|1[0-2])$' or (new.payload - 'indicators') <> '{}'::jsonb
 or jsonb_typeof(new.payload->'indicators') is distinct from 'array' then raise exception 'Format INM tidak valid.' using errcode='22023';end if;
 v_year:=left(new.period_label,4)::integer;
 if jsonb_array_length(new.payload->'indicators') not between 1 and 13 then raise exception 'Jumlah INM tidak valid.' using errcode='22023'; end if;
 for v_row in select value from jsonb_array_elements(new.payload->'indicators') loop
   if jsonb_typeof(v_row) is distinct from 'object' or not (v_row ?& array['code','title','actual','target','operator','unit','period','numerator','denominator','status','source'])
   or (v_row - array['code','title','actual','target','operator','unit','period','numerator','denominator','status','source'])<>'{}'::jsonb then
     raise exception 'Field INM tidak valid.' using errcode='22023';
   end if;
   v_code:=v_row->>'code';
   v_title:=case v_code
    when 'KKT' then 'Kepatuhan Kebersihan Tangan'
    when 'KPAPD' then 'Kepatuhan Penggunaan Alat Pelindung Diri'
    when 'KIP' then 'Kepatuhan Identifikasi Pasien'
    when 'WTSC' then 'Waktu Tanggap Seksio Sesarea Emergensi'
    when 'WTRJ' then 'Waktu Tunggu Rawat Jalan'
    when 'POE' then 'Penundaan Operasi Elektif'
    when 'KWVD' then 'Kepatuhan Waktu Visite Dokter'
    when 'PHKL' then 'Pelaporan Hasil Kritis Laboratorium'
    when 'KF' then 'Kepatuhan Penggunaan Formularium Nasional'
    when 'KCP' then 'Kepatuhan terhadap Clinical Pathway'
    when 'KPRPJ' then 'Kepatuhan Upaya Pencegahan Risiko Pasien Jatuh'
    when 'KWTK' then 'Kecepatan Waktu Tanggap terhadap Komplain'
    when 'IKP' then 'Kepuasan Pasien' end;
   if v_title is null or v_code=any(v_seen) or v_row->>'title' is distinct from v_title or v_row->>'period' is distinct from new.period_label
   or jsonb_typeof(v_row->'actual') is distinct from 'number' or jsonb_typeof(v_row->'target') is distinct from 'number' then
     raise exception 'Katalog atau nilai INM tidak valid.' using errcode='22023';
   end if;
   v_seen:=array_append(v_seen,v_code);
   select i.code,i.target_value,i.target_operator,i.unit_of_measure into strict v_profile
   from aureka_quality.indicator_profiles i where i.profile_year=v_year and i.is_active and i.indicator_type ~* '^INM([[:space:]]|$)'
   and btrim(regexp_replace(lower(i.title),'[^a-z0-9]+',' ','g')) in (lower(v_title),case v_code
     when 'KWTK' then 'kecepatan respon terhadap komplain'
     when 'KWVD' then 'kepatuhan jam visite dokter spesialis'
     when 'KPRPJ' then 'kepatuhan upaya pencegahan risiko cedera akibat pasien jatuh'
     when 'IKP' then 'indeks kepuasan pasien'
     when 'WTSC' then 'waktu tanggap operasi sectio caesarea emergency'
     when 'PHKL' then 'waktu lapor hasil tes kritis laboratorium' else lower(v_title) end);
   v_actual:=(v_row->>'actual')::numeric;v_target:=(v_row->>'target')::numeric;v_op:=v_row->>'operator';
   if v_target is distinct from v_profile.target_value or v_op is distinct from v_profile.target_operator or v_op is null
   or v_op not in ('>=','>','<=','<','=') or v_row->>'source' is distinct from ('Indikator Mutu tervalidasi · profil '||v_profile.code||' · '||new.period_label) then
     raise exception 'Metadata INM tidak sesuai profil aktif.' using errcode='22023';
   end if;
   if v_row->'numerator'='null'::jsonb and v_row->'denominator'='null'::jsonb then
     if v_row->>'unit' is distinct from v_profile.unit_of_measure or v_actual<0 then raise exception 'Satuan INM tidak valid.' using errcode='22023'; end if;
   else
     if jsonb_typeof(v_row->'numerator') is distinct from 'number' or jsonb_typeof(v_row->'denominator') is distinct from 'number' or v_row->>'unit' is distinct from '%' then
       raise exception 'Rasio INM tidak valid.' using errcode='22023';
     end if;
     v_n:=(v_row->>'numerator')::numeric;v_d:=(v_row->>'denominator')::numeric;
     if v_d<5 or v_n<0 or v_n>v_d or abs(v_actual-round(v_n*100/nullif(v_d,0),2))>0.01 then raise exception 'Rasio INM tidak konsisten.' using errcode='22023'; end if;
   end if;
   v_met:=case v_op when '>=' then v_actual>=v_target when '>' then v_actual>v_target when '<=' then v_actual<=v_target when '<' then v_actual<v_target else v_actual=v_target end;
   if v_row->>'status' is distinct from (case when v_met then 'Memenuhi target' else 'Belum memenuhi target' end) then
     raise exception 'Status INM tidak konsisten.' using errcode='22023';
   end if;
 end loop;
 return new;
exception when no_data_found or too_many_rows then
 raise exception 'Profil INM belum unik atau belum aktif. Rekonsiliasi master.' using errcode='22023';
end;
$$;
revoke all on function aureka_system.enforce_publication_source_contract() from public,anon,authenticated;
drop trigger if exists aureka_publication_source_contract on aureka_system.public_portal_snapshots;
create trigger aureka_publication_source_contract before insert or update of status on aureka_system.public_portal_snapshots for each row execute function aureka_system.enforce_publication_source_contract();
comment on function aureka_system.enforce_publication_source_contract() is 'Safety/risk source comparison; INM catalog, profile metadata and arithmetic, not server recomputation of observations. No automatic approval.';
do $$begin
 if aureka_system.publication_safe_partition('[{"label":"a","count":1},{"label":"b","count":12}]') <> '[]'::jsonb then raise exception 'suppression regression';end if;
 if aureka_system.publication_safe_partition('[{"label":"a","count":5}]') <> '[{"label":"a","count":5}]'::jsonb then raise exception 'valid partition regression';end if;
end;$$;

