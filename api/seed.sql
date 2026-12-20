-- Demo data for the single-user dev mode (user id 'demo-user').
-- Dates are relative to the day the seed runs, so "today" always has something on it.
-- Re-running replaces the demo user's data and touches nothing else.

delete from profiles where id = 'demo-user';

insert into profiles (id, display_name, headline, timezone, theme)
values ('demo-user', 'Sam Rivera', 'Product designer, open to senior roles', 'America/New_York', 'neon-cobalt');

insert into companies (id, user_id, name, website, followed) values
  ('10000000-0000-0000-0000-000000000001', 'demo-user', 'Halcyon Labs',  'https://halcyon.example',  true),
  ('10000000-0000-0000-0000-000000000002', 'demo-user', 'Fieldnote',     'https://fieldnote.example', true),
  ('10000000-0000-0000-0000-000000000003', 'demo-user', 'Northwind',     'https://northwind.example', false),
  ('10000000-0000-0000-0000-000000000004', 'demo-user', 'Lumen Health',  null, false),
  ('10000000-0000-0000-0000-000000000005', 'demo-user', 'Orbit Freight', null, false),
  ('10000000-0000-0000-0000-000000000006', 'demo-user', 'Brightline',    null, true),
  ('10000000-0000-0000-0000-000000000007', 'demo-user', 'Meridian',      null, true),
  ('10000000-0000-0000-0000-000000000008', 'demo-user', 'Kestrel',       null, true),
  ('10000000-0000-0000-0000-000000000009', 'demo-user', 'Tandem Bank',   null, false),
  ('10000000-0000-0000-0000-00000000000a', 'demo-user', 'Quill',         null, false);

insert into applications
  (id, user_id, company_id, title, stage, close_reason, location, work_mode, employment_type,
   pay_min, pay_max, source, job_url, applied_on, follow_up_on, stage_changed_at, sort_order, description_md, created_at)
values
  ('20000000-0000-0000-0000-000000000001', 'demo-user', '10000000-0000-0000-0000-000000000001',
   'Senior Product Designer', 'interview', null, 'San Francisco', 'hybrid', 'full_time',
   165000, 190000, 'referral', 'https://halcyon.example/jobs/senior-product-designer',
   current_date - 21, null, now() - interval '7 days', 1,
   E'## About the role\nOwn end-to-end design for onboarding and activation across web and mobile, partnering with a PM and four engineers.\n\n## What you''ll do\n- Lead discovery, flows and high-fidelity UI for activation\n- Contribute components to the design system\n- Run usability sessions and share findings weekly\n\n## Requirements\n- 6+ years designing shipped product\n- Strong systems thinking and prototyping',
   now() - interval '29 days'),
  ('20000000-0000-0000-0000-000000000002', 'demo-user', '10000000-0000-0000-0000-000000000002',
   'Design Systems Lead', 'interview', null, null, 'remote', 'full_time',
   175000, 205000, 'linkedin', null, current_date - 14, null, now() - interval '3 days', 2, null,
   now() - interval '18 days'),
  ('20000000-0000-0000-0000-000000000003', 'demo-user', '10000000-0000-0000-0000-000000000003',
   'Frontend Engineer', 'offer', null, null, 'remote', 'full_time',
   145000, 145000, 'job_board', null, current_date - 30, null, now() - interval '2 days', 1, null,
   now() - interval '34 days'),
  ('20000000-0000-0000-0000-000000000004', 'demo-user', '10000000-0000-0000-0000-000000000004',
   'Product Manager', 'applied', null, 'Chicago', 'hybrid', 'full_time',
   null, null, 'company_site', null, current_date - 4, current_date + 3, now() - interval '4 days', 1, null,
   now() - interval '6 days'),
  ('20000000-0000-0000-0000-000000000005', 'demo-user', '10000000-0000-0000-0000-000000000005',
   'UX Researcher', 'applied', null, null, 'remote', 'full_time',
   120000, 140000, 'linkedin', null, current_date - 9, current_date + 2, now() - interval '9 days', 2, null,
   now() - interval '11 days'),
  ('20000000-0000-0000-0000-000000000006', 'demo-user', '10000000-0000-0000-0000-000000000009',
   'Senior UX Designer', 'applied', null, null, 'remote', 'full_time',
   150000, 170000, 'job_board', null, current_date - 12, current_date + 6, now() - interval '12 days', 3, null,
   now() - interval '13 days'),
  ('20000000-0000-0000-0000-000000000007', 'demo-user', '10000000-0000-0000-0000-000000000006',
   'Staff Product Designer', 'saved', null, null, 'remote', 'full_time',
   170000, 200000, 'finder', null, null, null, now() - interval '2 days', 1, null,
   now() - interval '2 days'),
  ('20000000-0000-0000-0000-000000000008', 'demo-user', '10000000-0000-0000-0000-000000000007',
   'Product Designer II', 'saved', null, 'New York', 'hybrid', 'full_time',
   null, null, 'import', 'https://meridian.example/careers/product-designer-ii', null, null, now() - interval '5 days', 2, null,
   now() - interval '5 days'),
  ('20000000-0000-0000-0000-000000000009', 'demo-user', '10000000-0000-0000-0000-00000000000a',
   'Product Designer', 'closed', 'rejected', null, 'remote', 'full_time',
   null, null, 'linkedin', null, current_date - 40, null, now() - interval '20 days', 1, null,
   now() - interval '45 days');

insert into stage_events (application_id, from_stage, to_stage, occurred_at) values
  ('20000000-0000-0000-0000-000000000001', null,        'saved',     now() - interval '29 days'),
  ('20000000-0000-0000-0000-000000000001', 'saved',     'applied',   now() - interval '21 days'),
  ('20000000-0000-0000-0000-000000000001', 'applied',   'interview', now() - interval '7 days'),
  ('20000000-0000-0000-0000-000000000002', null,        'applied',   now() - interval '14 days'),
  ('20000000-0000-0000-0000-000000000002', 'applied',   'interview', now() - interval '3 days'),
  ('20000000-0000-0000-0000-000000000003', null,        'applied',   now() - interval '30 days'),
  ('20000000-0000-0000-0000-000000000003', 'applied',   'interview', now() - interval '18 days'),
  ('20000000-0000-0000-0000-000000000003', 'interview', 'offer',     now() - interval '2 days'),
  ('20000000-0000-0000-0000-000000000004', null,        'applied',   now() - interval '4 days'),
  ('20000000-0000-0000-0000-000000000005', null,        'applied',   now() - interval '9 days'),
  ('20000000-0000-0000-0000-000000000006', null,        'applied',   now() - interval '12 days'),
  ('20000000-0000-0000-0000-000000000007', null,        'saved',     now() - interval '2 days'),
  ('20000000-0000-0000-0000-000000000008', null,        'saved',     now() - interval '5 days'),
  ('20000000-0000-0000-0000-000000000009', null,        'applied',   now() - interval '40 days'),
  ('20000000-0000-0000-0000-000000000009', 'applied',   'closed',    now() - interval '20 days');

insert into interviews (id, application_id, round, title, kind, starts_at, duration_min, location, status) values
  ('30000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', 1, 'Recruiter screen', 'phone',
   ((current_date - 7) + time '11:00') at time zone 'America/New_York', 30, null, 'completed'),
  ('30000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000001', 2, 'Portfolio review', 'video',
   ((current_date + 2) + time '14:00') at time zone 'America/New_York', 45, 'Video link in calendar invite', 'scheduled'),
  ('30000000-0000-0000-0000-000000000003', '20000000-0000-0000-0000-000000000002', 1, 'Hiring manager screen', 'phone',
   ((current_date + 4) + time '10:30') at time zone 'America/New_York', 30, null, 'scheduled');

insert into offers (application_id, base_salary, bonus, equity, start_date, respond_by, status) values
  ('20000000-0000-0000-0000-000000000003', 145000, '10% target', '0.05% over 4 years', current_date + 30, current_date + 4, 'pending');

insert into contacts (id, user_id, company_id, name, title, email, last_contacted_on) values
  ('40000000-0000-0000-0000-000000000001', 'demo-user', '10000000-0000-0000-0000-000000000001', 'Priya Raman', 'Recruiter',      'priya@halcyon.example',  current_date - 1),
  ('40000000-0000-0000-0000-000000000002', 'demo-user', '10000000-0000-0000-0000-000000000001', 'Marcus Lee',  'Design Manager', 'marcus@halcyon.example', current_date - 7),
  ('40000000-0000-0000-0000-000000000003', 'demo-user', null,                                   'Ana Ortiz',   'Former colleague', null,                  current_date - 29);

insert into application_contacts (application_id, contact_id, relation) values
  ('20000000-0000-0000-0000-000000000001', '40000000-0000-0000-0000-000000000001', 'recruiter'),
  ('20000000-0000-0000-0000-000000000001', '40000000-0000-0000-0000-000000000002', 'interviewer'),
  ('20000000-0000-0000-0000-000000000001', '40000000-0000-0000-0000-000000000003', 'referrer');

insert into notes (application_id, body_md, pinned, created_at) values
  ('20000000-0000-0000-0000-000000000001', 'Panel is Priya (recruiter), Marcus (design manager) and one PM. Expect a deep dive on the onboarding redesign.', true, now() - interval '1 day'),
  ('20000000-0000-0000-0000-000000000001', 'Team is rebuilding their design system in Q1. Lead with the tokens and component audit work.', false, now() - interval '7 days'),
  ('20000000-0000-0000-0000-000000000001', 'Referred by Ana Ortiz. Mention her in the intro email.', false, now() - interval '29 days');

insert into tasks (user_id, application_id, interview_id, title, kind, due_on, due_time, completed_at) values
  ('demo-user', '20000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000002', 'Review portfolio case study', 'prep', current_date, '16:00', null),
  ('demo-user', '20000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000002', 'Draft questions for the panel', 'prep', current_date, '18:00', null),
  ('demo-user', '20000000-0000-0000-0000-000000000001', null, 'Send thank-you notes', 'follow_up', current_date + 2, '17:00', null),
  ('demo-user', '20000000-0000-0000-0000-000000000005', null, 'Follow up with recruiter', 'follow_up', current_date + 2, null, null),
  ('demo-user', '20000000-0000-0000-0000-000000000004', null, 'Follow up on application', 'follow_up', current_date + 3, null, null),
  ('demo-user', '20000000-0000-0000-0000-000000000002', '30000000-0000-0000-0000-000000000003', 'Prep hiring manager questions', 'prep', current_date + 3, null, null),
  ('demo-user', '20000000-0000-0000-0000-000000000003', null, 'Respond to offer', 'deadline', current_date + 4, null, null),
  ('demo-user', '20000000-0000-0000-0000-000000000001', null, 'Send portfolio link to Priya', 'follow_up', current_date - 1, null, now() - interval '1 day');

insert into job_leads (user_id, company_id, external_id, title, location, work_mode, pay_min, pay_max, currency, url, posted_at, status, application_id) values
  ('demo-user', '10000000-0000-0000-0000-000000000006', 'bl-1042', 'Senior Product Designer, Growth', 'Remote',             'remote', 160000, 185000, 'USD', 'https://brightline.example/jobs/1042', now() - interval '1 day',  'new',   null),
  ('demo-user', '10000000-0000-0000-0000-000000000008', 'ks-77',   'Product Designer, Platform',      'New York',           'hybrid', 150000, 175000, 'USD', 'https://kestrel.example/jobs/77',      now() - interval '2 days', 'new',   null),
  ('demo-user', '10000000-0000-0000-0000-000000000002', 'fn-310',  'Design Engineer',                 'Remote (US)',        'remote', 145000, 170000, 'USD', 'https://fieldnote.example/jobs/310',   now() - interval '4 days', 'new',   null),
  ('demo-user', '10000000-0000-0000-0000-000000000007', 'md-18',   'Staff Product Designer',          'New York',           'onsite', 190000, 220000, 'USD', 'https://meridian.example/jobs/18',     now() - interval '6 days', 'new',   null),
  ('demo-user', '10000000-0000-0000-0000-000000000006', 'bl-1001', 'Staff Product Designer',          'Remote',             'remote', 170000, 200000, 'USD', 'https://brightline.example/jobs/1001', now() - interval '9 days', 'saved', '20000000-0000-0000-0000-000000000007');
