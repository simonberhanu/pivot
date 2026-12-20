/** Shared SELECTs that build the API's JSON shapes inside Postgres. */

const INTERVIEW_JSON = (i: string) => `json_build_object(
  'id', ${i}.id, 'round', ${i}.round, 'title', ${i}.title, 'kind', ${i}.kind, 'starts_at', ${i}.starts_at,
  'duration_min', ${i}.duration_min, 'location', ${i}.location, 'status', ${i}.status, 'notes', ${i}.notes)`

/** One application as an ApplicationCard. Alias the application `a` and its company `c`. */
export const CARD_COLUMNS = `
  a.id, a.title, a.stage, a.close_reason,
  json_build_object('id', c.id, 'name', c.name) as company,
  a.location, a.work_mode, a.pay_min, a.pay_max, a.currency, a.source, a.applied_on, a.follow_up_on,
  a.stage_changed_at,
  greatest(0, floor(extract(epoch from now() - a.stage_changed_at) / 86400))::int as days_in_stage,
  (select ${INTERVIEW_JSON('i')} from interviews i
    where i.application_id = a.id and i.status = 'scheduled' and (i.starts_at is null or i.starts_at >= now())
    order by i.starts_at is null, i.starts_at limit 1) as next_interview,
  (select json_build_object('base_salary', o.base_salary, 'currency', o.currency, 'bonus', o.bonus,
      'equity', o.equity, 'start_date', o.start_date, 'respond_by', o.respond_by, 'status', o.status, 'notes', o.notes)
    from offers o where o.application_id = a.id) as offer`

export const CARD_FROM = `from applications a join companies c on c.id = a.company_id`

export const DETAIL_EXTRA = `
  a.employment_type, a.job_url, a.description_md, a.created_at,
  coalesce((select json_agg(${INTERVIEW_JSON('i')} order by i.starts_at nulls last, i.round)
    from interviews i where i.application_id = a.id), '[]') as interviews,
  coalesce((select json_agg(json_build_object('id', n.id, 'body_md', n.body_md, 'pinned', n.pinned,
      'created_at', n.created_at, 'updated_at', n.updated_at) order by n.pinned desc, n.created_at desc)
    from notes n where n.application_id = a.id), '[]') as notes,
  coalesce((select json_agg(json_build_object('relation', ac.relation, 'contact', json_build_object(
      'id', ct.id, 'name', ct.name, 'title', ct.title, 'email', ct.email, 'phone', ct.phone,
      'linkedin_url', ct.linkedin_url, 'notes', ct.notes, 'last_contacted_on', ct.last_contacted_on,
      'company', case when cc.id is null then null else json_build_object('id', cc.id, 'name', cc.name) end))
      order by ct.name)
    from application_contacts ac join contacts ct on ct.id = ac.contact_id
    left join companies cc on cc.id = ct.company_id
    where ac.application_id = a.id), '[]') as contacts,
  coalesce((select json_agg(json_build_object('from_stage', e.from_stage, 'to_stage', e.to_stage, 'note', e.note,
      'occurred_at', e.occurred_at) order by e.occurred_at)
    from stage_events e where e.application_id = a.id), '[]') as stage_history`

/** Tasks as Task objects. Alias the task `t`. */
export const TASK_COLUMNS = `
  t.id, t.title, t.kind, t.due_on, t.due_time, t.remind_at, t.completed_at, t.interview_id,
  case when ta.id is null then null else json_build_object(
    'id', ta.id, 'title', ta.title, 'company_name', tc.name, 'stage', ta.stage) end as application`

export const TASK_FROM = `from tasks t
  left join applications ta on ta.id = t.application_id
  left join companies tc on tc.id = ta.company_id`

/** Tasks of closed or archived roles drop out of lists. */
export const TASK_VISIBLE = `(t.application_id is null or (ta.archived_at is null and ta.stage <> 'closed'))`

export const CONTACT_COLUMNS = `
  ct.id, ct.name, ct.title, ct.email, ct.phone, ct.linkedin_url, ct.notes, ct.last_contacted_on,
  case when cc.id is null then null else json_build_object('id', cc.id, 'name', cc.name) end as company`

export const LEAD_COLUMNS = `
  l.id, l.title, json_build_object('id', c.id, 'name', c.name) as company, l.location, l.work_mode,
  l.pay_min, l.pay_max, l.currency, l.url, l.posted_at, l.status, l.application_id,
  (l.status = 'new' and l.posted_at is not null and now() - l.posted_at <= interval '3 days') as is_new`
