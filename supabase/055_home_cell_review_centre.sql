-- Home Cell / People / Data review. Install after 054 and private R3 batch 07.
-- The migration builds a private queue. Installing it does not place anyone,
-- resolve a dispute, activate a cell, or post money. Safe to rerun.
begin;
create table if not exists care_private.hco_review_items (
  id text primary key, section text not null, title text not null, context text not null,
  info jsonb not null default '{}', revision integer not null default 1,
  state text not null default 'open' check(state in ('open','waiting','done')),
  result jsonb not null default '{}'
);
create table if not exists care_private.hco_review_events (
  seq bigint generated always as identity primary key,
  item text not null references care_private.hco_review_items(id),
  actor uuid not null references auth.users(id), action text not null,
  reason text not null, before_state jsonb not null, after_state jsonb not null,
  at_time timestamptz not null default clock_timestamp()
);
alter table care_private.hco_review_items enable row level security;
alter table care_private.hco_review_events enable row level security;
revoke all on care_private.hco_review_items,care_private.hco_review_events from public,anon,authenticated,service_role;

do $seed$
declare batch jsonb;
begin
 if to_regclass('vbc_hc_dec22.runs') is null then
   raise notice 'No December archive here. Run 055 again after importing batch 07.'; return;
 end if;
 select report into batch from vbc_hc_dec22.runs where report->>'batch_type'='r3-finish-v1' and report->>'mode'='APPLIED';
 if batch is null then raise exception 'Complete the R3 import through 07 before running 055.';end if;
 if exists(select from care_private.hco_review_items) then return;end if;

 insert into care_private.hco_review_items(id,section,title,context,info)
 select 'cell:'||s.n,'cells',s.v->>1,s.v->>2,
 jsonb_build_object('old',s.n,'type','map','profiles',(select count(*) from vbc_hc_dec22.source p
 where p.kind='people' and p.v->>1=s.n::text))
 from vbc_hc_dec22.source s where s.kind='directory' and s.n in(1,53,71,73,74,76);

 -- Same name in a different area must never reactivate the wrong cell.
 insert into care_private.hco_review_items(id,section,title,context,info)
 select 'blank:'||b.code,'cells',b.cell_name,b.area_name,
 jsonb_build_object('old',b.code,'type','restore','cell',c.id)
 from (values (14,'Ayepe','Monatan Zone'),(15,'Olodo','Monatan Zone'),
 (19,'UI 1','Agbowo-UI'),(20,'UI 2','Agbowo-UI'),(28,'Mokola','Total Garden/Mokola'),
 (29,'Mokola 3','Total Garden/Mokola'),(30,'Oke-Itunu','Total Garden/Mokola'),
 (0,'Holiness Estate','Ojoo Area'),(44,'Sango','Sango-Apete'),(48,'Ologuneru 3','Ologuneru Zone'),
 (54,'Eleyele 3','Eleyele/Jericho Zone')) b(code,cell_name,area_name)
 left join public.hco_areas a on a.name=b.area_name
 left join public.hco_cells c on c.area_id=a.id and c.name=b.cell_name;

 insert into care_private.hco_review_items(id,section,title,context,info)
 select 'person:'||s.n,'people',s.v->>2,d.v->>1,
 jsonb_build_object('n',s.n,'old',d.n,'cell',r.cell,'issue',r.outcome,
 'count',(select count(*) from vbc_hc_dec22.source m where m.kind='marks' and m.v->>1=s.n::text))
 from vbc_hc_dec22.source s join vbc_hc_dec22.review r using(kind,n)
 join vbc_hc_dec22.source d on d.kind='directory' and d.n::text=s.v->>1
 where s.kind='people' and r.outcome like 'hold:%';

 insert into care_private.hco_review_items(id,section,title,context,info)
 select 'duplicate:'||b.n,'duplicates',a.v->>2,(d.v->>1)||' / '||(e.v->>1),
 jsonb_build_object('first',a.n,'second',b.n,'second_name',b.v->>2,
 'same_phone',nullif(a.v->>3,'')=nullif(b.v->>3,''),'same_birthday',
 case when nullif(a.v->>8,'') is not null and nullif(a.v->>9,'') is not null and nullif(b.v->>8,'') is not null and nullif(b.v->>9,'') is not null then (a.v->>8,a.v->>9)=(b.v->>8,b.v->>9) end)
 from (values (17,176),(40,111),(42,96),(51,161),(51,163),(56,62),(118,140),(30,45)) z(x,y)
 join vbc_hc_dec22.source a on a.kind='people' and a.n=z.x
 join vbc_hc_dec22.source b on b.kind='people' and b.n=z.y
 join vbc_hc_dec22.source d on d.kind='directory' and d.n::text=a.v->>1
 join vbc_hc_dec22.source e on e.kind='directory' and e.n::text=b.v->>1;

 -- A disputed date is one decision, even though it has two conflicting source marks.
 insert into care_private.hco_review_items(id,section,title,context,info)
 select 'mark:'||s.n,'attendance',p.v->>2,c.name,
 jsonb_build_object('first',p.n,'second',q.v->1,'date',s.v->4,'service',s.v->3,
 'a',s.n,'b',q.n,'left',s.v->5,'right',q.v->5,'cell',a.cell)
 from vbc_hc_dec22.source s join vbc_hc_dec22.review r using(kind,n)
 join vbc_hc_dec22.applied a on a.kind='people' and a.n::text=s.v->>1
 join public.hco_cells c on c.id=a.cell
 join vbc_hc_dec22.source p on p.kind='people' and p.n=a.n
 join vbc_hc_dec22.review sec on sec.kind='people' and sec.outcome='secondary archived: first #'||a.n
 join vbc_hc_dec22.source q on q.kind='marks' and q.v->>1=sec.n::text
 and (q.v->>2,q.v->>3,q.v->>4)=(s.v->>2,s.v->>3,s.v->>4) and q.v->>5<>s.v->>5
 join vbc_hc_dec22.review qr on qr.kind=q.kind and qr.n=q.n and qr.outcome=r.outcome
 where s.kind='marks' and r.outcome='hold: conflicting attendance';
 if (select count(*) from care_private.hco_review_items where section='attendance')<>(batch->>'disputed_pairs_held')::int
 then raise exception 'Disputed attendance does not match the original batch.';end if;

 insert into care_private.hco_review_items(id,section,title,context,info)
 select 'visit:'||s.n,'visits',s.v->>2,d.v->>1,
 jsonb_build_object('n',s.n,'date',s.v->6,'cell',r.cell,'issue',r.outcome)
 from vbc_hc_dec22.source s join vbc_hc_dec22.review r using(kind,n)
 join vbc_hc_dec22.source d on d.kind='directory' and d.n::text=s.v->>1
 where s.kind='visitors' and r.outcome like 'hold:%';

 insert into care_private.hco_review_items(id,section,title,context,info)
 with pairs as (
   select v->>1 dc,v->>2 ref,v->>3 dt,v->>4 k,(v->>5)::numeric amt,
     count(*) lines,sum((v->>6)::numeric) cr,sum((v->>7)::numeric) dr
   from vbc_hc_dec22.source where kind='money' group by 1,2,3,4,5
 ), flow as (
   select dc,bool_and(lines=2 and cr=dr and cr=amt) balanced,
   sum(case k when 'offering' then cr else 0 end) income,
   sum(case k when 'expenses' then cr else 0 end) expenses,
   sum(case k when 'excess' then cr else 0 end) sent from pairs group by dc
 ), wallets as (
   select v->>1 dc,sum(case when v->>2='offering' then (v->>3)::numeric else 0 end) retained,
   sum(case when v->>2='excess' then (v->>3)::numeric else 0 end) excess
   from vbc_hc_dec22.source where kind='wallets' group by 1
 )
 select 'money:'||dc,'finance',s.v->>1,s.v->>2,
 jsonb_build_object('old',s.n,'cell',r.cell,'income',income,'expenses',expenses,
 'sent',sent,'retained',retained,'variance',income-expenses-sent-retained,
 'balanced',balanced and excess=sent and income-expenses-sent=retained)
 from flow join wallets using(dc) join vbc_hc_dec22.source s on s.kind='directory' and s.n::text=dc
 join vbc_hc_dec22.review r on r.kind=s.kind and r.n=s.n;
end $seed$;


-- Only fills an empty space in an eligible historical register. Never rewrites a report.
create or replace function care_private.hco_review_mark(
 who uuid, source_no int, first_no int, why text, run_id uuid
) returns void language plpgsql set search_path='' as $$
declare
 src jsonb; person uuid; dest uuid; dt date; service text; val text; sid uuid;
 mt public.hco_meetings; ss public.hco_service_sessions; current_mark text;
begin
 select v into strict src from vbc_hc_dec22.source where kind='marks' and n=source_no;
 select target,cell into strict person,dest from vbc_hc_dec22.applied where kind='people' and n=first_no;
 dt:=(src->>4)::date; service:=src->>3; val:=src->>5;
 if val not in ('present','absent') or dt>=date '2026-12-23'
 or not exists(select from public.hco_member_cells m join public.care_members p on p.id=m.member_id and p.archived_at is null
   join public.hco_cells c on c.id=m.cell_id and c.is_active join public.hco_areas a on a.id=c.area_id and a.is_active
   where m.member_id=person and m.cell_id=dest and m.active and m.left_at is null)
 or exists(select from vbc_hc_dec22.applied where kind='marks' and n=source_no)
 then raise exception 'CHECK_REGISTER' using errcode='22023';end if;
 if service='home_cell' then
   if extract(dow from dt)<>0 or dt+3>=(now() at time zone 'Africa/Lagos')::date or
     exists(select from care_private.report_extensions where cell_id=dest and sunday=dt and expires_at>now())
     or exists(select from public.hco_meetings where cell_id=dest and meeting_date between dt-6 and dt-1)
   then raise exception 'CHECK_REGISTER' using errcode='22023';end if;
   select * into mt from public.hco_meetings where cell_id=dest and meeting_date=dt for update;
   if not found then
     insert into public.hco_meetings(cell_id,meeting_date,starts_at,ends_at,status,notes)
     select id,dt,meeting_start,meeting_end,'draft','Historical attendance only. Current default times. No finance or approval.'
     from public.hco_cells where id=dest returning * into mt;
   elsif mt.status<>'draft' or not exists(select from vbc_hc_dec22.applied where kind='marks' and parent=mt.id)
   then raise exception 'CHECK_REGISTER' using errcode='22023';end if;
   sid:=mt.id;
   select status into current_mark from public.hco_attendance where meeting_id=sid and member_id=person;
   if current_mark is null then
     insert into public.hco_attendance(meeting_id,member_id,status) values(sid,person,val);
     insert into public.hco_attendance_changes(meeting_id,member_id,new_status,changed_by) values(sid,person,val,who);
     update public.hco_meetings set version=version+1 where id=sid;
   end if;
 else
   if service='door_to_door' and not exists(select from public.hco_service_dates d where d.kind=service
       and (d.replaces_date=dt or d.service_date=dt or (not d.cancelled and date_trunc('month',d.service_date::timestamp)=date_trunc('month',dt::timestamp)))) then
     insert into public.hco_service_dates(kind,service_date,note,set_by)
       values(service,dt,'Verified historical door-to-door register',who) on conflict do nothing;
   end if;
   if not care_private.hco_service_date_ok(service,dt) or exists(select from public.hco_service_dates
     where kind=service and replaces_date=dt and not cancelled)
   then raise exception 'CHECK_REGISTER' using errcode='22023';end if;
   select * into ss from public.hco_service_sessions where cell_id=dest and kind=service and session_date=dt for update;
   if not found then
     insert into public.hco_service_sessions(cell_id,kind,session_date,note,created_by,updated_by)
     values(dest,service,dt,'Historical attendance from data review',who,who) returning * into ss;
   elsif ss.status<>'held' or not exists(select from vbc_hc_dec22.applied where kind='marks' and parent=ss.id)
   then raise exception 'CHECK_REGISTER' using errcode='22023';end if;
   sid:=ss.id;
   select status into current_mark from public.hco_service_attendance where session_id=sid and member_id=person;
   if current_mark is null then
     insert into public.hco_service_attendance(session_id,member_id,status,recorded_by) values(sid,person,val,who);
     insert into public.hco_service_changes(session_id,member_id,field,after,reason,actor) values(sid,person,'mark',val,why,who);
     update public.hco_service_sessions set version=version+1,updated_by=who,updated_at=now() where id=sid;
   end if;
 end if;
 if current_mark is not null and current_mark<>val then raise exception 'CHECK_REGISTER' using errcode='22023';end if;
 insert into vbc_hc_dec22.applied values('marks',source_no,person,dest,sid,run_id);
 update vbc_hc_dec22.review set outcome='verified: attendance',cell=dest where kind='marks' and n=source_no;
end $$;
revoke all on function care_private.hco_review_mark(uuid,int,int,text,uuid) from public,anon,authenticated,service_role;


create or replace function public.hco_import_review(p_actor uuid,p_action text,p_data jsonb default '{}')
returns jsonb language plpgsql security definer set search_path='' as $$
<<centre>>
declare
 item care_private.hco_review_items; related care_private.hco_review_items;
 task text:=p_data->>'id'; why text:=btrim(p_data->>'reason'); zone text:=p_data->>'section';
 next_state text:='done'; result jsonb:='{}'; payload jsonb; contacts jsonb; options jsonb;
 dest uuid; person uuid; ref uuid; run_id uuid:=gen_random_uuid(); current_cell public.hco_cells;
 n int; old_id int; chosen int; spare int; src jsonb; label text; details text;
 family text:=btrim(p_data->>'surname'); given text:=btrim(p_data->>'given');
 ph text; val numeric; markrow record; dup text; expected text;
begin
 if p_actor is null or care_private.hco_person(p_actor) is distinct from p_actor
 or not exists(select from auth.users where id=p_actor and coalesce(raw_app_meta_data->>'hco_cell_login_for','')=''
    and coalesce(raw_app_meta_data->>'hco_password_change_required','')<>'true')
 or exists(select from public.hco_access where user_id=p_actor and suspended_at is not null)
 or exists(select from public.care_staff where user_id=p_actor and not is_active)
 or not exists(select from public.hco_assignments where user_id=p_actor and active and role='coordinator')
 then raise exception 'DENIED' using errcode='42501';end if;
 if not exists(select from care_private.hco_review_items) then raise exception 'NO_IMPORT' using errcode='55000';end if;
 if p_action='read' then
   select coalesce(jsonb_agg(jsonb_build_object('id','contact:'||a.n,'title',trim(m.other_names||' '||m.surname),
     'context',coalesce(c.name,'Check placement'),'info',jsonb_build_object('phone',nullif(trim(m.phone),'') is null,
     'birthday',a.n=51 and (m.birthday_day is null or m.birthday_month is null)),'state','open','section','contacts') order by c.name,a.n),'[]') into contacts
   from vbc_hc_dec22.applied a join public.care_members m on m.id=a.target and m.archived_at is null
   left join public.hco_member_cells mc on mc.member_id=m.id and mc.active and mc.left_at is null
   left join public.hco_cells c on c.id=mc.cell_id
   where a.kind='people' and (nullif(trim(m.phone),'') is null or (a.n=51 and (m.birthday_day is null or m.birthday_month is null)));
   if zone='contacts' then payload:=contacts;
   elsif zone='history' then
     select coalesce(jsonb_agg(j order by seq desc),'[]') into payload from (
       select e.seq,jsonb_build_object('id',e.seq::text,'title',i.title,'context',i.context,
          'info',jsonb_build_object('action',e.action,'reason',e.reason,'at',e.at_time,
          'by',coalesce(nullif(s.display_name,''),'Coordinator · '||left(e.actor::text,8)),
          'from',e.before_state->>'state','to',e.after_state->>'state','result',e.after_state->'result')) j
       from care_private.hco_review_events e join care_private.hco_review_items i on i.id=e.item
       left join public.care_staff s on s.user_id=e.actor
       where e.seq<coalesce((p_data->>'before')::bigint,9223372036854775807)
       order by e.seq desc limit 50) z;
   elsif zone in ('people','visits','duplicates','attendance','finance','cells') then
     select coalesce(jsonb_agg(to_jsonb(i)||jsonb_build_object('address',case when i.info->>'type'='restore' then (select c.address from public.hco_cells c where c.id::text=i.info->>'cell') end,
       'leader',case when i.info->>'type'='restore' then (select d.leader_details from public.hco_directory_contacts d where d.cell_id::text=i.info->>'cell') end,
       'lastNote',
       (select reason from care_private.hco_review_events where care_private.hco_review_events.item=i.id order by seq desc limit 1),
       'destination',coalesce((link.result->>'cell')::uuid,(i.info->>'cell')::uuid),
       'prerequisite',case when i.section='people' and i.id in ('person:30','person:45') and
       not exists(select from care_private.hco_review_items where id='duplicate:45' and state='done') then 'Review duplicate #30 / #45 first.'
       when i.section='people' and link.id is not null and link.result->>'cell' is null then 'Verify the historical cell first.'
       end) order by (i.state='done'),i.title,i.info->>'date',i.id),'[]') into payload
     from care_private.hco_review_items i left join care_private.hco_review_items link
       on link.section='cells' and link.info->>'old'=i.info->>'old' and i.section in ('people','finance')
     where i.section=zone;
   end if;
   if zone in ('people','cells','finance') then
     select jsonb_agg(jsonb_build_object('id',c.id,'name',a.name||' / '||c.name) order by a.name,c.name)
     into options from public.hco_cells c join public.hco_areas a on a.id=c.area_id and a.is_active
     where c.is_active and not exists(select from care_private.hco_review_items i where i.info->>'type'='restore'
       and i.state<>'done' and i.title=c.name and i.context=a.name);
   end if;
   return jsonb_build_object('rows',coalesce(payload,'[]'),'cells',coalesce(options,'[]'),
     'counts',(select jsonb_object_agg(section,cnt) from (select section,count(*) filter(where state<>'done') cnt
      from care_private.hco_review_items group by section) f)||jsonb_build_object('contacts',jsonb_array_length(contacts),
      'history',(select count(*) from care_private.hco_review_events)),
     'done',(select count(*) from care_private.hco_review_items where state='done'));
 end if;


 if p_action is null or p_action not in ('wait','archive','map','restore','same','distinct','place','mark','visit','reconcile','release')
   or coalesce(length(why),0) not between 6 and 400 or why !~ '[^[:space:]]'
 then raise exception 'INVALID' using errcode='22023'; end if;
 perform pg_advisory_xact_lock(20261222,191);
 select * into item from care_private.hco_review_items where id=task for update;
 if not found or item.state='done' or item.revision::text is distinct from p_data->>'revision'
 then raise exception 'STALE' using errcode='40001';end if;
 n:=(item.info->>'n')::int; old_id:=(item.info->>'old')::int;
 dest:=(item.info->>'cell')::uuid;
 if p_action='wait' then next_state:='waiting';
 elsif p_action='archive' and (item.section='visits' or (item.section='people' and
   (n not in (30,45) or exists(select from care_private.hco_review_items where id='duplicate:45' and state='done')))) then
   update vbc_hc_dec22.review set outcome='retained: historical only' where kind=case when item.section='people' then 'people' else 'visitors' end and review.n=(item.info->>'n')::int;
   result:=jsonb_build_object('decision','Historical only');
 elsif p_action='map' and item.info->>'type'='map' then
   dest:=(p_data->>'cell')::uuid;
   select a.name||' / '||c.name into label from public.hco_cells c join public.hco_areas a on a.id=c.area_id
   where c.is_active and a.is_active and c.id=dest and not exists(
     select from care_private.hco_review_items i where i.info->>'type'='restore' and i.state<>'done' and i.title=c.name and i.context=a.name)
   for update of c;
   if label is null then raise exception 'CELL_NOT_READY' using errcode='22023';end if;
   update vbc_hc_dec22.review r set outcome='verified: directory',cell=dest where r.kind='directory' and r.n=old_id;
   result:=jsonb_build_object('cell',dest,'destination',label);
 elsif p_action='restore' and item.info->>'type'='restore' then
   label:=btrim(p_data->>'address');details:=btrim(p_data->>'leader');
   if coalesce(length(label),0) not between 5 and 500 or coalesce(length(details),0) not between 3 and 150
   then raise exception 'INVALID' using errcode='22023';end if;
   select c.* into current_cell from public.hco_cells c join public.hco_areas a on a.id=c.area_id
     where a.name=item.context and a.is_active and c.name=item.title and (dest is null or c.id=dest) for update of c;
   if not found then raise exception 'CELL_NOT_READY' using errcode='22023';end if;
   dest:=current_cell.id;
   if (nullif(trim(current_cell.address),'') is not null and trim(current_cell.address)<>label)
   or exists(select from public.hco_directory_contacts where cell_id=dest and trim(leader_details) not in ('',details))
   then raise exception 'DIRECTORY_CHANGED' using errcode='22023';end if;
   update public.hco_cells set address=label,is_active=true where id=dest;
   insert into public.hco_directory_contacts as d(cell_id,leader_details,updated_by)
     values(dest,details,p_actor) on conflict(cell_id) do update set leader_details=excluded.leader_details,
     version=d.version+1,updated_at=now(),updated_by=p_actor where trim(d.leader_details) in ('',excluded.leader_details);
   if not found then raise exception 'STALE' using errcode='40001';end if;
   if old_id<>0 then update vbc_hc_dec22.review r set outcome='verified: restored',cell=dest where r.kind='directory' and r.n=old_id;end if;
   result:=jsonb_build_object('cell',dest,'destination',item.context||' / '||item.title,'wasActive',current_cell.is_active,
      'address',label,'leader',details);
 elsif item.section='duplicates' and (p_action='same' or (p_action='distinct' and task='duplicate:45')) then
   if task='duplicate:45' and p_action='same' then
     update care_private.hco_review_items set state='done',revision=revision+1,result='{"decision":"Retained under #30"}'
       where id='person:45' and state<>'done';
     update vbc_hc_dec22.review r set outcome='secondary archived: first #30' where r.kind='people' and r.n=45;
   end if;
   result:=jsonb_build_object('decision',case when p_action='same' then 'Keep first #'||(item.info->>'first') else 'Different people' end);
 elsif p_action='reconcile' and item.section='finance' then
   if coalesce(p_data->>'amount','') !~ '^[0-9]{1,10}([.][0-9]{1,2})?$'
    or coalesce(length(trim(p_data->>'reference')),0) not between 3 and 120 then raise exception 'INVALID' using errcode='22023';end if;
   val:=(p_data->>'amount')::numeric;
   result:=jsonb_build_object('verified',val,'reference',trim(p_data->>'reference'),
      'difference',val-(item.info->>'retained')::numeric,'posted',false);


 elsif p_action='place' and item.section='people' and n<>124 then
   if n in (30,45) and not exists(select from care_private.hco_review_items where id='duplicate:45' and state='done')
   then raise exception 'DUPLICATE_FIRST' using errcode='22023';end if;
   select * into related from care_private.hco_review_items where section='cells' and info->>'old'=old_id::text;
   if found then dest:=(related.result->>'cell')::uuid;end if;
   if dest is null or dest::text is distinct from p_data->>'cell' or not exists(select from public.hco_cells c
     join public.hco_areas a on a.id=c.area_id where c.id=dest and c.is_active and a.is_active for share of c,a)
   then raise exception 'CELL_NOT_READY' using errcode='22023';end if;
   select v into strict src from vbc_hc_dec22.source s where s.kind='people' and s.n=(item.info->>'n')::int;
   if coalesce(length(family),0) not between 1 and 100 or coalesce(length(given),0) not between 1 and 120 or
      family !~ '[^[:space:]]' or given !~ '[^[:space:]]' then raise exception 'INVALID' using errcode='22023';end if;
   perform pg_advisory_xact_lock(hashtextextended(lower(given||' '||family),55));
   expected:=lower(given||' '||family);
   if nullif(p_data->>'existing','') is not null then
     select m.id into person from public.care_members m where m.id=(p_data->>'existing')::uuid
       and m.archived_at is null and m.status<>'visitor' and lower(m.other_names||' '||m.surname)=expected
       and exists(select from public.hco_member_cells l where l.member_id=m.id and l.cell_id=dest and l.active and l.left_at is null)
       and not exists(select from vbc_hc_dec22.applied a where a.target=m.id and a.kind='people') for update;
     if not found then raise exception 'MATCH' using errcode='22023';end if;
   else
     if exists(select from public.care_members m where lower(m.other_names||' '||m.surname) in(expected,lower(src->>2))
        or lower(m.surname||' '||m.other_names) in(expected,lower(src->>2)))
       or exists(select from public.care_guest_submissions g where lower(g.other_names||' '||g.surname) in(expected,lower(src->>2))
        or lower(g.surname||' '||g.other_names) in(expected,lower(src->>2)))
     then raise exception 'MATCH' using errcode='22023';end if;
     -- Shared and unverified contact numbers stay blank for the Cell Leader.
     ph:=src->>3;
     if (select count(*) from vbc_hc_dec22.source s where s.kind='people' and s.v->>3=ph)>1 then ph:=null;end if;
     if exists(select from public.care_members m where ph in(m.phone,m.whatsapp))
       or exists(select from public.care_guest_submissions g where ph in(g.phone,g.whatsapp))
     then raise exception 'MATCH' using errcode='22023';end if;
     insert into public.care_members(surname,other_names,status,phone,residential_address,occupation,gender,marital_status,
       birthday_month,birthday_day,joined_on,created_by) values(family,given,'new_member',ph,nullif(src->>4,''),nullif(src->>5,''),
       case src->>6 when 'M' then 'Male' when 'F' then 'Female' end,case src->>7 when 'Widowed' then 'Others' else src->>7 end,
       (src->>8)::int,(src->>9)::int,(src->>10)::date,p_actor) returning id into person;
     update public.care_preferences set contact_consent=false,email_opt_in=false,sms_opt_in=false,celebrations_opt_in=false,
       programmes_opt_in=false,newsletters_opt_in=false,source='import',evidence_note='Historical record; no permission supplied.'
       where member_id=person;
     if not found then raise exception 'PREFERENCES';end if;
     insert into public.hco_member_cells(member_id,cell_id,joined_at)
       select person,dest,least((src->>10)::date,min((s.v->>4)::date))::timestamp at time zone 'Africa/Lagos'
       from vbc_hc_dec22.source s where s.kind='marks' and s.v->>1=item.info->>'n';
   end if;
   insert into vbc_hc_dec22.runs values(run_id,p_actor,now(),jsonb_build_object('batch_type','review','item',task));
   insert into vbc_hc_dec22.applied values('people',n,person,dest,null,run_id);
   update vbc_hc_dec22.review r set outcome='verified: placed',cell=dest where r.kind='people' and r.n=(item.info->>'n')::int;
   result:=jsonb_build_object('member',person,'cell',dest,'decision',case when p_data->>'existing' is null then 'Placed' else 'Linked' end);
   if (item.info->>'count')::int>0 then
     insert into care_private.hco_review_items(id,section,title,context,info)
       values('release:'||n,'attendance',given||' '||family,item.context,item.info||jsonb_build_object('cell',dest,'type','release','marks',
        (select jsonb_agg(jsonb_build_object('service',s.v->3,'date',s.v->4,'mark',s.v->5) order by s.v->>4)
          from vbc_hc_dec22.source s where s.kind='marks' and s.v->>1=item.info->>'n')));
   end if;


 elsif item.section='attendance' and p_action in ('mark','release') then
   insert into vbc_hc_dec22.runs values(run_id,p_actor,now(),jsonb_build_object('batch_type','review','item',task));
   if p_action='mark' and item.info ? 'a' and p_data->>'value' in ('present','absent') then
     chosen:=(item.info->>'a')::int; spare:=(item.info->>'b')::int;
     if p_data->>'value'=item.info->>'right' then chosen:=(item.info->>'b')::int; spare:=(item.info->>'a')::int;end if;
     if (select count(*) from vbc_hc_dec22.review r where r.kind='marks' and r.n in(chosen,spare)
       and r.outcome='hold: conflicting attendance')<>2 then raise exception 'STALE' using errcode='40001';end if;
     perform care_private.hco_review_mark(p_actor,chosen,(item.info->>'first')::int,why,run_id);
     update vbc_hc_dec22.review r set outcome='archived: conflict resolved' where r.kind='marks' and r.n=spare;
     result:=jsonb_build_object('chosen',chosen,'mark',p_data->>'value','date',item.info->>'date','service',item.info->>'service');
   elsif p_action='release' and item.info->>'type'='release' then
     chosen:=0;
     for markrow in select s.n from vbc_hc_dec22.source s join vbc_hc_dec22.review r using(kind,n)
       where s.kind='marks' and s.v->>1=item.info->>'n' and r.outcome='hold: coordinator - unresolved cell' order by s.n
     loop
       perform care_private.hco_review_mark(p_actor,markrow.n,n,why,run_id);
       chosen:=chosen+1;
     end loop;
     if chosen<>(item.info->>'count')::int then raise exception 'STALE' using errcode='40001';end if;
     result:=jsonb_build_object('released',chosen);
   else raise exception 'INVALID' using errcode='22023';end if;
 elsif item.section='visits' and p_action='visit' then
   select v into strict src from vbc_hc_dec22.source s where s.kind='visitors' and s.n=(item.info->>'n')::int;
   ph:=care_private.normalize_phone(p_data->>'phone');
   if coalesce(length(family),0) not between 1 and 100 or coalesce(length(given),0) not between 1 and 120
     or ph is null or (ph like '+234%' and ph !~ '^[+]234[1-9][0-9]{9}$')
     or (n=8 and ph=src->>3) or p_data->>'verified' is distinct from 'yes'
   then raise exception 'INVALID' using errcode='22023';end if;
   if not exists(select from public.hco_cells c join public.hco_areas a on a.id=c.area_id where c.id=dest and a.is_active and c.is_active)
   or exists(select from public.hco_meetings where cell_id=dest and meeting_date=(src->>6)::date and status='no_meeting')
   then raise exception 'CELL_NOT_READY' using errcode='22023';end if;
   if exists(select from public.care_members m where ph in(m.phone,m.whatsapp) or lower(m.other_names||' '||m.surname)=lower(given||' '||family))
    or exists(select from public.care_guest_submissions g where ph in(g.phone,g.whatsapp) or lower(g.other_names||' '||g.surname)=lower(given||' '||family))
   then raise exception 'MATCH' using errcode='22023';end if;
   insert into public.care_guest_submissions(submission_key,source,other_names,surname,phone,visit_date,entered_by,
     contact_consent,consent_evidence,policy_version) values(gen_random_uuid(),'manual',given,family,ph,(src->>6)::date,p_actor,
     false,'Historical Home Cell visit only. No messaging permission.','legacy-hc-20261222') returning id into person;
   insert into public.hco_visits(cell_id,guest_submission_id,visited_at,registered_by,request_id,notes)
     values(dest,person,(src->>6)::date::timestamp at time zone 'Africa/Lagos',p_actor,gen_random_uuid(),'Verified historical Home Cell visit. Time unknown.') returning id into ref;
   insert into vbc_hc_dec22.runs values(run_id,p_actor,now(),jsonb_build_object('batch_type','review','item',task));
   insert into vbc_hc_dec22.applied values('visitors',n,person,dest,ref,run_id);
   update vbc_hc_dec22.review r set outcome='verified: visit' where r.kind='visitors' and r.n=(item.info->>'n')::int;
   result:=jsonb_build_object('visit',ref,'date',src->>6);
 else raise exception 'INVALID' using errcode='22023';end if;

 update care_private.hco_review_items set state=next_state,revision=revision+1,result=centre.result where id=task;
 insert into care_private.hco_review_events(item,actor,action,reason,before_state,after_state)
 values(task,p_actor,p_action,why,to_jsonb(item),jsonb_build_object('state',next_state,'result',result,'revision',item.revision+1));
 insert into public.hco_audit(actor_id,action,details) values(p_actor,'home_cell_import_review',
   jsonb_build_object('item',task,'decision',p_action,'revision',item.revision+1));
 return jsonb_build_object('ok',true,'state',next_state);
end $$;
revoke all on function public.hco_import_review(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.hco_import_review(uuid,text,jsonb) to service_role;
commit;
