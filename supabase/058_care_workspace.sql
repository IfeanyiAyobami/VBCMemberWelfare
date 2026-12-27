-- VBC Care workspace. Run after 057, in the same project. No fixture records or outbound jobs.
begin;
do $$ begin
 if to_regprocedure('public.vbc_portal(text,jsonb)') is null or to_regclass('care_private.hco_review_items') is null
 or to_regclass('care_private.report_dispatch') is null or to_regclass('public.care_convert_journeys') is null
 then raise exception 'Incorrect project or missing prerequisite: check 044 through 057 first.'; end if;
end $$;
-- Leadership measures use an observation window, not an assumption that an unknown is a negative.
create or replace function care_private.work_metrics(days_back int) returns jsonb
language sql stable security definer set search_path='' as $$
with clock as (select (now() at time zone 'Africa/Lagos')::date d),
guests as (select g.member_id,g.reviewed_at,g.visit_date,g.contact_consent
 from public.care_guest_submissions g join public.care_members m on m.id=g.member_id and m.archived_at is null,clock
 where g.review_status='accepted' and g.reviewed_at>=now()-make_interval(days=>days_back)
 and g.reviewed_at<=now() and not exists(select 1 from public.care_guest_submissions g2 where g2.member_id=g.member_id and g2.review_status='accepted' and (g2.reviewed_at,g2.id)<(g.reviewed_at,g.id))),
joined as (select j.member_id,j.official_joined_on d0 from public.care_journeys j join public.care_members m on m.id=j.member_id and m.archived_at is null, clock where j.official_joined_on between d-days_back+1 and d),
converts as (select c.* from public.care_convert_journeys c join public.care_members m on m.id=c.member_id and m.archived_at is null,clock where c.started_on between d-days_back+1 and d-7 and c.counsellor_id is not null),
week as (select d-extract(dow from d)::int-case when extract(dow from d)<3 then 7 else 0 end sun from clock),
reports as (select m.status,m.submitted_at,w.sun from week w join public.hco_cells c on c.is_active and c.created_at<((w.sun+1)::timestamp at time zone 'Africa/Lagos')
 join public.hco_areas a on a.id=c.area_id and a.is_active
 left join public.hco_meetings m on m.cell_id=c.id and m.meeting_date between w.sun-6 and w.sun)
select jsonb_build_object(
 'Guest conversation within 48 hours of review',(select jsonb_build_array(count(*) filter(where exists(select 1 from public.care_journey_contacts c where c.member_id=g.member_id and c.successful and c.outcome<>'no_further_contact' and c.occurred_at between g.reviewed_at and g.reviewed_at+interval '48 hours')),count(*)) from guests g where g.contact_consent and g.reviewed_at<=now()-interval '48 hours'),
 'Confirmed guest return within 30 days',(select jsonb_build_array(count(*) filter(where exists(select 1 from public.care_journey_attendance a where a.member_id=g.member_id and a.voided_at is null and a.qualifies and a.verification='independently_confirmed' and a.service_date between g.visit_date+1 and g.visit_date+30)),count(*)) from guests g,clock where g.visit_date<=d-30),
 'Placed or existing cell confirmed within 7 days',(select jsonb_build_array(count(*) filter(where exists(select 1 from public.hco_assignment_queue q where q.member_id=j.member_id and q.status in ('assigned','kept_existing') and (q.decided_at at time zone 'Africa/Lagos')::date between j.d0 and j.d0+7)),count(*)) from joined j,clock where j.d0<=d-7),
 'Home Cell attendance within 30 days',(select jsonb_build_array(count(*) filter(where exists(select 1 from public.hco_attendance a join public.hco_meetings m on a.meeting_id=m.id where a.member_id=j.member_id and a.status in ('present','late') and m.status in ('approved','submitted') and m.meeting_date between j.d0 and j.d0+30)),count(*)) from joined j,clock where j.d0<=d-30),
 'First CFC lesson within 30 days',(select jsonb_build_array(count(*) filter(where exists(select 1 from public.care_cfc_attendance a join public.care_cfc_sessions s on s.id=a.session_id where a.member_id=j.member_id and a.status='present' and s.held_on between j.d0 and j.d0+30)),count(*)) from joined j,clock where j.d0<=d-30),
 'Assigned converts checked within 7 days of care start',(select jsonb_build_array(count(*) filter(where exists(select 1 from public.care_convert_events e where e.journey_id=c.id and e.kind='checkup' and (e.happened_at at time zone 'Africa/Lagos')::date between c.started_on and c.started_on+7)),count(*)) from converts c),
 'Last closed week · reports by Wednesday',(select jsonb_build_array(count(*) filter(where status<>'draft' and submitted_at<((sun+3)::timestamp at time zone 'Africa/Lagos')),count(*)) from reports),
 'Last closed week · confirmed met',(select jsonb_build_array(count(*) filter(where status in ('submitted','approved','correction_requested')),count(*)) from reports),
 'Last closed week · no meeting',(select jsonb_build_array(count(*) filter(where status='no_meeting'),count(*)) from reports),
 'Last closed week · outstanding',(select jsonb_build_array(count(*) filter(where status is null or status='draft'),count(*)) from reports),
 'CFC · seven distinct lessons',(select jsonb_build_array(count(*) filter(where (select count(distinct week) from public.care_journey_cfc_attendance a where a.member_id=j.member_id and a.attendance_status='present')=7), count(*)) from public.care_journey_cfc j),
 'CFC · certificates outstanding',(select jsonb_build_array(count(*) filter(where certificate_collected_on is null),count(*)) from public.care_journey_cfc where completed_on is not null),
 'Active cells above ₦20,000',(select jsonb_build_array(count(*) filter(where exists(select 1 from public.hco_balance_alerts b where b.cell_id=c.id and closed_at is null)),count(*)) from public.hco_cells c join public.hco_areas ar on ar.id=c.area_id where c.is_active and ar.is_active)
)
$$;
revoke all on function care_private.work_metrics(int) from public,anon,authenticated;

-- No caller-supplied role, user ID or team membership determines scope.
create or replace function care_private.work_cases()
returns table(person uuid, label text, lane text, ref uuid, owner_id uuid, due date, next_step text, state text, can_contact boolean)
language sql stable security definer set search_path='' as $$
with rights as (select care_private.journey_cap('coordinator') coord,care_private.journey_cap('friend') friend),
base as (select m.id,concat_ws(' ',m.other_names,m.surname) nm,coalesce(p.contact_consent,false) consent
 from public.care_members m left join public.care_preferences p on p.member_id=m.id where m.archived_at is null)
select j.member_id,b.nm,case when j.official_joined_on is null then 'visitors' else 'ihf' end,j.member_id,j.assigned_to,
 (t.due_at at time zone 'Africa/Lagos')::date,
 case when j.assigned_to is null then 'Assign a Friend' when j.followup_state<>'active' or not b.consent then 'Check permission' when t.kind is not null then initcap(replace(t.kind,'_',' ')) else 'Review care plan' end,
 case when j.official_joined_on is not null and j.care_status='completed' then 'completed' else j.followup_state end,
 b.consent and j.followup_state='active'
 from public.care_journeys j join base b on b.id=j.member_id cross join rights r
 left join lateral(select k.kind,k.due_at from public.care_journey_tasks k where k.member_id=j.member_id and k.status='open' order by k.due_at,k.id limit 1)t on true
 where (r.coord or (r.friend and j.assigned_to=auth.uid())) and (not j.legacy_member or j.official_joined_on is not null)
 and (j.official_joined_on is not null or j.assigned_to is not null
 or not exists(select from public.care_convert_journeys cc where cc.member_id=j.member_id)
 or exists(select from public.care_guest_submissions gs where gs.member_id=j.member_id and gs.review_status='accepted')
 or exists(select from public.care_journey_attendance ca where ca.member_id=j.member_id and ca.voided_at is null)
 or exists(select from public.care_journey_contacts co where co.member_id=j.member_id))
union all
select c.member_id,b.nm,'converts',c.id,c.counsellor_id,c.next_action_on,
 case when c.counsellor_id is null then 'Assign a counsellor' when c.age_recorded<18 then 'Check guardian arrangements' when not b.consent then 'Check permission' else coalesce(c.next_action,'Plan next check-in') end,c.status,b.consent and c.status='active' and coalesce(c.age_recorded>=18,false)
 from public.care_convert_journeys c join base b on b.id=c.member_id cross join rights r
 where r.coord or (r.friend and c.counsellor_id=auth.uid())
$$;
revoke all on function care_private.work_cases() from public,anon,authenticated;
-- Private identities: the caller may fetch only case types they already manage.
create or replace function care_private.work_timeline(who uuid,admin_mode boolean) returns jsonb
language sql stable security definer set search_path='' as $$
with scope as (select * from care_private.work_cases() where person=who),
j as (select * from public.care_journeys where member_id=who and exists(select 1 from scope where lane<>'converts')),
events as (
 select 'Care' kind,'Officially joined' event,j.official_joined_on::text stamp from j
 union all select 'Care','Contact · '||replace(c.outcome,'_',' '),c.occurred_at::text from public.care_journey_contacts c join j using(member_id)
 union all select 'Care','Church attendance · '||replace(a.verification,'_',' '),a.service_date::text from public.care_journey_attendance a join j using(member_id) where a.voided_at is null
 union all select 'Care','Assignment recorded',e.created_at::text from public.care_journey_events e join j using(member_id) where e.action='assign'
 union all select 'Convert',replace(concat_ws(' · ',e.kind,e.outcome,e.step_key,case when e.detail->>'undone'='true' then 'reversed' end),'_',' '),e.happened_at::text from public.care_convert_events e join scope s on s.lane='converts' and s.ref=e.journey_id
 union all select 'Guest','Guest card · '||g.review_status,g.visit_date::text from public.care_guest_submissions g where admin_mode and g.member_id=who
 union all select 'Home Cell','Placement · '||replace(q.status,'_',' '),coalesce(q.decided_at,q.created_at)::text from public.hco_assignment_queue q where admin_mode and q.member_id=who
 union all select 'Home Cell',replace(n.role||' · '||n.status,'_',' '),n.decided_at::text from public.hco_assignment_notices n join public.hco_assignment_queue q on q.id=n.queue_id where admin_mode and q.member_id=who
 union all select 'Home Cell',h.name||' · '||a.status,m.meeting_date::text from public.hco_attendance a join public.hco_meetings m on m.id=a.meeting_id join public.hco_cells h on h.id=m.cell_id where admin_mode and a.member_id=who and m.status in ('approved','submitted')
 union all select 'CFC','Waiting list',w.added_on::text from public.care_cfc_waitlist w where admin_mode and w.member_id=who
 union all select 'CFC','Lesson '||s.lesson||' · '||a.status,s.held_on::text from public.care_cfc_attendance a join public.care_cfc_sessions s on s.id=a.session_id where admin_mode and a.member_id=who
 union all select 'CFC','Certificate collected',certificate_collected_on::text from public.care_journey_cfc where admin_mode and member_id=who
 union all select 'CFC','Baptism',baptised_on::text from public.care_cfc_baptisms where admin_mode and member_id=who
)
select coalesce(jsonb_agg(to_jsonb(e) order by stamp desc),'[]') from events e where stamp is not null
$$;
revoke all on function care_private.work_timeline(uuid,boolean) from public,anon,authenticated;

create or replace function public.vbc_work(action text,p jsonb) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare u uuid:=auth.uid();adm boolean:=care_private.has_role(array['administrator']);office boolean:=care_private.has_role(array['administrator','editor','viewer']) and not public.care_journey_restricted();
 coord boolean:=care_private.journey_cap('coordinator');today date:=(now() at time zone 'Africa/Lagos')::date;
 who uuid:=(p->>'person')::uuid;sun date:=today-extract(dow from today)::int;
 result jsonb;term text:=lower(btrim(coalesce(p->>'search','')));pg int:=greatest(0,least(coalesce((p->>'page')::int,0),100000));
begin
 if u is null or not exists(select 1 from public.care_staff where user_id=u and is_active)
 or exists(select 1 from public.care_cfc_leaders where user_id=u)
 or exists(select 1 from public.hco_cell_logins where leader_user_id=u)
 or exists(select 1 from auth.users where id=u and (raw_app_meta_data ? 'hco_cell_login_for' or raw_app_meta_data->>'cfc_dashboard_only'='true')) then raise insufficient_privilege;end if;
 if octet_length(p::text)>4000 or length(term)>100 then raise invalid_parameter_value;end if;
 if action='home' then
 with cases as materialized (select w.*,s.display_name owner from care_private.work_cases() w left join public.care_staff s on s.user_id=w.owner_id),
 tasks as (
 select c.person,c.ref,c.lane,c.label,c.owner,c.owner_id=u mine,c.due,c.next_step title,null::uuid id,null::timestamptz done
 from cases c where c.state='active' and (c.due is not null or c.owner_id is null)
 union all
 select c.person,c.ref,c.lane,c.label,c.owner,a.actor=u,today,'Contact · '||replace(a.outcome,'_',' '),null,a.occurred_at from cases c join public.care_journey_contacts a on a.member_id=c.person and c.lane<>'converts' where (a.occurred_at at time zone 'Africa/Lagos')::date=today
 union all
 select c.person,c.ref,c.lane,c.label,c.owner,a.actor=u,today,'Convert check-in',null,a.happened_at from cases c join public.care_convert_events a on a.journey_id=c.ref and c.lane='converts' where a.kind='checkup' and (a.happened_at at time zone 'Africa/Lagos')::date=today
 ),
 filtered as (select * from tasks where case p->>'filter' when 'mine' then mine and done is null when 'waiting' then mine is not true and done is null when 'overdue' then due<today and done is null when 'completed' then done is not null else done is null end)
 select jsonb_build_object('today',today,'admin',adm,'office',office,'coordinator',coord,'care',coord or care_private.journey_cap('friend'),
 'tasks',coalesce((select jsonb_agg(to_jsonb(z)) from (select * from filtered order by due nulls first,label,ref,id limit 30 offset pg*30)z),'[]'),
 'total',(select count(*) from filtered),'overdue',(select count(*) from tasks where due<today and done is null),
 'counts',(select jsonb_object_agg(lane,n) from (select lane,count(*) n from cases where state='active' group by lane)z),
 'birthdays',case when office then (select coalesce(jsonb_agg(jsonb_build_object('id',m.id,'name',concat_ws(' ',m.other_names,m.surname),'occasion',case when m.birthday_month=extract(month from today) and m.birthday_day=extract(day from today) then 'Birthday' else 'Anniversary' end)),'[]') from public.care_members m where m.archived_at is null and ((m.birthday_month,m.birthday_day)=(extract(month from today),extract(day from today)) or (m.anniversary_month,m.anniversary_day)=(extract(month from today),extract(day from today)))) end,
 'guestQueue',case when office then (select count(*) from public.care_guest_submissions where review_status='pending') end,
 'operations',case when adm then jsonb_build_object(
 'New members to place',(select count(*) from public.hco_assignment_queue where status='awaiting'),
 'CFC waiting list',(select count(*) from public.care_cfc_waitlist),
 'Reports awaiting review',(select count(*) from public.hco_meetings where status='submitted'),
 'Cell balance alerts',(select count(*) from public.hco_balance_alerts where closed_at is null),
 'Data review',(select count(*) from care_private.hco_review_items where state<>'done')) end
 ) into result;
 return result;
 elsif action='people' then
 with cases as materialized(select w.*,s.display_name owner from care_private.work_cases() w left join public.care_staff s on s.user_id=w.owner_id),
 choices as (
 select person,label,lane,owner,due,next_step,state,ref from cases where lane=p->>'view' and
 case p->>'filter' when 'unassigned' then owner_id is null and state='active' when 'overdue' then due<today and state='active' when 'mine' then owner_id=u when 'all' then true else state='active' end
 union all
 select m.id,concat_ws(' ',m.other_names,m.surname),'directory',null::text,null::date,null::text,m.status::text,m.id from public.care_members m where office and m.archived_at is null and (p->>'view'='people' or (adm and p->>'view'='profiles' and length(btrim(m.residential_address))>=8 and exists(select from public.care_members y where y.id<>m.id and y.archived_at is null and lower(btrim(m.residential_address))=lower(btrim(y.residential_address)))))
 union all
 select distinct person,label,'assigned',null::text,null::date,null::text,null::text,person from cases where not office and p->>'view'='people'),
 filtered as (select * from choices where strpos(lower(label),term)>0)
 select jsonb_build_object('total',(select count(*) from filtered),'rows',coalesce((select jsonb_agg(to_jsonb(z)) from (select * from filtered order by due nulls last,label,ref limit 30 offset pg*30)z),'[]')) into result;return result;

 elsif action='person' then
 if not office and not exists(select 1 from care_private.work_cases() where person=who) then raise insufficient_privilege; end if;
 select jsonb_build_object('name',concat_ws(' ',m.other_names,m.surname),'status',case when office then m.status end,
 'legacy',case when adm then (select legacy_member from public.care_journeys where member_id=who) end,
 'official',case when adm then (select official_joined_on from public.care_journeys where member_id=who) end,
 'timeline',care_private.work_timeline(who,adm),
 'cases',coalesce((select jsonb_agg(to_jsonb(c)||jsonb_build_object('owner',s.display_name,'mine',c.owner_id=u,
 'progress',case when c.lane='converts' then (select case when e.detail->>'undone'='true' then 'Not confirmed' else 'Recorded' end from public.care_convert_events e join public.care_convert_steps st using(step_key) where e.journey_id=c.ref and e.kind='step' and (st.step_key='new_life_basics' or lower(st.label) like '%new life basics%') order by e.created_at desc limit 1) end,
 'visit',case when adm and c.lane='visitors' then (select home_visit from public.care_guest_submissions g where g.member_id=who and review_status='accepted' order by g.reviewed_at desc limit 1) end,
 'last_contact',case when c.lane='converts' then (select max(happened_at) from public.care_convert_events e where e.journey_id=c.ref and e.kind='checkup') else (select max(occurred_at) from public.care_journey_contacts where member_id=who) end))
 from care_private.work_cases() c left join public.care_staff s on s.user_id=c.owner_id where c.person=who),'[]'),
 'family',case when adm then coalesce((select jsonb_agg(jsonb_build_object('name',concat_ws(' ',x.other_names,x.surname),'id',x.id)) from public.care_members x where x.id<>m.id and x.archived_at is null and length(btrim(m.residential_address))>=8 and lower(btrim(x.residential_address))=lower(btrim(m.residential_address))),'[]') end,
 'potential',case when adm then coalesce((select jsonb_agg(x.id) from public.care_members x where x.archived_at is null and x.id<>who and lower(btrim(x.surname))=lower(btrim(m.surname)) and lower(btrim(x.other_names))=lower(btrim(m.other_names))),'[]') end
 ) into result from public.care_members m where m.id=who and m.archived_at is null;
 if not found then raise insufficient_privilege;end if; return result;
 elsif action='imports' and adm then
 if to_regclass('care_private.vbc_dec26_responses') is null then return '{"available":false}';end if;
 select jsonb_build_object('available',true,'imported',count(member_id),'total',count(*) filter(where member_id is null),
 'rows',coalesce((select jsonb_agg(to_jsonb(z)) from (select n,concat_ws(' ',payload->>'first',payload->>'surname') label,reason,payload->'related' related,jsonb_array_length(possible_matches) matches from care_private.vbc_dec26_responses where member_id is null order by n limit 30 offset pg*30)z),'[]')) into result from care_private.vbc_dec26_responses;return result;
 elsif action='metrics' and adm then
 return care_private.work_metrics(case p->>'days' when '90' then 90 when '365' then 365 else 30 end);
 elsif action='messages' and adm then
 return jsonb_build_object('live',(select live from care_private.report_switch where id),
 'targets',coalesce((select jsonb_agg(jsonb_build_object('role',case when a then 'Area Leader' else 'Cell Leader' end,'ending',right(x.destination,4),'outstanding',x.outstanding,'opted',s.opted_in_at)) from (values(true),(false))v(a) cross join lateral care_private.report_targets(sun,a) x join care_private.report_subscribers s on s.user_id=x.recipient),'[]'),
 'week',sun,
 'manual',(select count(*) from public.hco_assignment_notices where status='to_send'),
 'dispatch',coalesce((select jsonb_agg(to_jsonb(z)) from (select state,sunday,slot,count(*) recipients from care_private.report_dispatch group by 1,2,3 order by sunday desc,slot desc limit 50)z),'[]'),
 'whatsapp',coalesce((select jsonb_agg(to_jsonb(z)) from (select mode,state,count(*) jobs from public.care_wa_messages where created_at>=now()-interval '30 days' group by 1,2)z),'[]'),
 'greetings',(select count(*) from public.care_celebration_greetings where greeted_at>=now()-interval '30 days'),
 'jobs',coalesce((select jsonb_agg(to_jsonb(z)) from (select channel,purpose,status,count(*) jobs from public.care_message_jobs where created_at>=now()-interval '30 days' group by 1,2,3)z),'[]'));
 elsif action='security' and adm then
 return jsonb_build_object('staff',(select count(*) from public.care_staff where is_active),
 'admins',(select jsonb_agg(display_name order by display_name) from public.care_staff where is_active and role='administrator'),
 'members',(select count(*) from public.care_members where archived_at is null),
 'attendance',(select count(*) from public.hco_attendance),'ledger',(select count(*) from public.hco_cell_ledger),
 'reminders',(select live from care_private.report_switch where id),
 'photos',(select count(*) from public.hco_meeting_photos),
 'locked',(select count(*) from care_private.portal_accounts where locked_until>now()),
 'held',(select count(*) from care_private.portal_holds),
 'reviews',(select coalesce(jsonb_object_agg(section,n),'{}') from (select section,count(*) n from care_private.hco_review_items where state<>'done' group by section)z));
 end if;
 raise insufficient_privilege;
end $$;
revoke all on function public.vbc_work(text,jsonb) from public,anon;
grant execute on function public.vbc_work(text,jsonb) to authenticated;

-- Same identity and expiry checks as /member. Only the server can present a session.
create or replace function public.vbc_my_progress(session_digest text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare who uuid; result jsonb;
begin
 if session_digest is null or session_digest !~ '^[0-9a-f]{64}$' or public.vbc_portal('me',jsonb_build_object('session',session_digest)) is null then return null;end if;
 select member_id into who from care_private.portal_accounts where session_hash=session_digest and expires_at>clock_timestamp();
 if not found then return null;end if;
 select jsonb_build_object(
 'joined',j.official_joined_on,'waiting',exists(select 1 from public.care_cfc_waitlist where member_id=who),
 'lessons',coalesce((select jsonb_agg(distinct s.lesson order by s.lesson) from public.care_cfc_attendance a join public.care_cfc_sessions s on s.id=a.session_id where a.member_id=who and a.status='present'),'[]'),
 'classes',coalesce((select jsonb_agg(to_jsonb(z)) from (select distinct s.lesson,s.held_on,s.venue from public.care_cfc_sessions s join public.care_cfc_enrolments e using(cohort_id) where e.member_id=who and s.held_on>=(now() at time zone 'Africa/Lagos')::date order by s.held_on limit 7)z),'[]'),
 'completed',c.completed_on,'collected',c.certificate_collected_on,'ready',c.certificate_ready_on,
 'baptism',b.baptised_on,'scheduled',b.scheduled_on,'baptism_collected',b.certificate_collected_on,'baptism_ready',b.certificate_ready_on,
 'attendance',coalesce((select jsonb_agg(to_jsonb(z)) from (select m.meeting_date,a.status from public.hco_attendance a join public.hco_meetings m on m.id=a.meeting_id where a.member_id=who and m.status='approved' order by m.meeting_date desc limit 8)z),'[]'),
 'choices',jsonb_build_object('Contact',p.contact_consent,'Email',p.email_opt_in,'SMS',p.sms_opt_in,'Celebrations',p.celebrations_opt_in,'Programmes',p.programmes_opt_in,'Newsletters',p.newsletters_opt_in))
 into result from public.care_members m left join public.care_journeys j on j.member_id=m.id left join public.care_journey_cfc c on c.member_id=m.id left join public.care_cfc_baptisms b on b.member_id=m.id left join public.care_preferences p on p.member_id=m.id where m.id=who;
 return result;
end $$;
revoke all on function public.vbc_my_progress(text) from public,anon,authenticated;
grant execute on function public.vbc_my_progress(text) to service_role;
commit;
