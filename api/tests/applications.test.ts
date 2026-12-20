import { describe, expect, it } from 'vitest'
import { addDays } from '../src/services/dates'
import { HALCYON, LUMEN, NORTHWIND, client, db, json, useDatabase } from './helpers'

useDatabase()
const api = client()

async function create(extra: Record<string, unknown> = {}) {
  const r = await api.post('/applications', { title: 'Product Designer', company_name: 'Acme Robotics', ...extra })
  expect(r.status).toBe(201)
  return json(r)
}

describe('applications', () => {
  it('reuses a company case-insensitively and records the first stage', async () => {
    const a = await create({ company_name: 'halcyon labs' })
    expect(a.company.name).toBe('Halcyon Labs')
    expect(a.stage).toBe('saved')
    expect(a.stage_history.map((e: any) => e.to_stage)).toEqual(['saved'])
  })

  it('applied adds a follow-up; moving to interview drops it', async () => {
    const a = await create()
    const applied = await json(await api.post(`/applications/${a.id}/stage`, { to: 'applied' }))
    const today = (await json(await api.get('/pipeline'))).today
    expect(applied.applied_on).toBe(today)
    expect(applied.follow_up_on).toBe(addDays(today, 7))
    const fu = applied.tasks.filter((t: any) => t.kind === 'follow_up')
    expect(fu).toHaveLength(1)
    expect(fu[0].due_on).toBe(applied.follow_up_on)

    const iv = await json(await api.post(`/applications/${a.id}/stage`, { to: 'interview' }))
    expect(iv.tasks.filter((t: any) => t.kind === 'follow_up')).toEqual([])
    expect(iv.stage_history.map((e: any) => e.to_stage)).toEqual(['saved', 'applied', 'interview'])
  })

  it('closing needs a reason and hides the role’s tasks', async () => {
    expect((await api.post(`/applications/${LUMEN}/stage`, { to: 'closed' })).status).toBe(422)
    const r = await api.post(`/applications/${LUMEN}/stage`, { to: 'closed', close_reason: 'rejected' })
    expect(r.status).toBe(200)
    expect((await json(r)).close_reason).toBe('rejected')
    const planner = await json(await api.get('/planner'))
    const companies = planner.days.flatMap((d: any) => d.items).map((i: any) => i.application?.company_name)
    expect(companies).not.toContain('Lumen Health')
    expect((await api.post(`/applications/${LUMEN}/stage`, { to: 'closed', close_reason: 'rejected' })).status).toBe(409)
  })

  it('scheduling an interview moves a saved role to interview', async () => {
    const a = await create()
    const r = await api.post(`/applications/${a.id}/interviews`, { title: 'Recruiter screen', kind: 'phone', starts_at: '2030-01-05T15:00:00Z' })
    expect(r.status).toBe(201)
    expect((await json(r)).round).toBe(1)
    const d = await json(await api.get(`/applications/${a.id}`))
    expect(d.stage).toBe('interview')
    expect(d.next_interview.title).toBe('Recruiter screen')
  })

  it('an offer with a respond-by date adds a deadline', async () => {
    const r = await api.put(`/applications/${HALCYON}/offer`, { base_salary: 180000, respond_by: '2030-02-01', status: 'pending' })
    expect(r.status).toBe(200)
    expect((await json(r)).base_salary).toBe(180000)
    const d = await json(await api.get(`/applications/${HALCYON}`))
    expect(d.stage).toBe('offer')
    expect(d.tasks.some((t: any) => t.kind === 'deadline' && t.due_on === '2030-02-01')).toBe(true)
  })

  it('notes and contacts', async () => {
    const n = await api.post(`/applications/${NORTHWIND}/notes`, { body_md: 'Ask about the equity refresh.' })
    expect(n.status).toBe(201)
    const noteId = (await json(n)).id
    const ct = await api.post(`/applications/${NORTHWIND}/contacts`, {
      relation: 'recruiter',
      contact: { name: 'Jo Park', email: 'jo@northwind.example' },
    })
    expect(ct.status).toBe(201)
    const contactId = (await json(ct)).contact.id
    let d = await json(await api.get(`/applications/${NORTHWIND}`))
    expect(d.notes[0].body_md).toBe('Ask about the equity refresh.')
    expect(d.contacts[0].contact.company.name).toBe('Northwind')

    expect((await json(await api.patch(`/notes/${noteId}`, { pinned: true }))).pinned).toBe(true)
    expect((await api.del(`/applications/${NORTHWIND}/contacts/${contactId}`)).status).toBe(204)
    expect((await api.del(`/notes/${noteId}`)).status).toBe(204)
    d = await json(await api.get(`/applications/${NORTHWIND}`))
    expect(d.contacts).toEqual([])
    expect(d.notes.some((x: any) => x.id === noteId)).toBe(false)
  })

  it('tasks toggle, and pay ranges are validated', async () => {
    const t = await json(await api.post('/tasks', { title: 'Update portfolio site', kind: 'other', due_on: '2030-01-01' }))
    expect((await json(await api.patch(`/tasks/${t.id}`, { done: true }))).completed_at).not.toBeNull()
    expect((await json(await api.patch(`/tasks/${t.id}`, { done: false }))).completed_at).toBeNull()
    const bad = await api.post('/applications', { title: 'X', company_name: 'Y', pay_min: 10, pay_max: 5 })
    expect(bad.status).toBe(422)
    expect((await json(bad)).detail).toBe('pay_min must not exceed pay_max')
  })

  it("other users' rows are invisible", async () => {
    await db.pool.query("insert into profiles (id) values ('someone-else')")
    await db.pool.query("insert into companies (id, user_id, name) values ('90000000-0000-0000-0000-000000000001', 'someone-else', 'Secret Co')")
    await db.pool.query(
      "insert into applications (id, user_id, company_id, title) values ('90000000-0000-0000-0000-000000000002', 'someone-else', '90000000-0000-0000-0000-000000000001', 'Hidden role')",
    )
    expect((await api.get('/applications/90000000-0000-0000-0000-000000000002')).status).toBe(404)
    expect((await json(await api.get('/search?q=Hidden'))).applications).toEqual([])
    expect((await api.get('/applications/not-a-uuid')).status).toBe(404)
  })

  it('archive hides a role', async () => {
    expect((await api.del(`/applications/${LUMEN}`)).status).toBe(204)
    expect((await api.get(`/applications/${LUMEN}`)).status).toBe(404)
    expect((await json(await api.get('/pipeline'))).counts.applied).toBe(2)
  })

  it('profile updates check the time zone', async () => {
    expect((await api.patch('/me', { timezone: 'Mars/Olympus' })).status).toBe(422)
    const me = await json(await api.patch('/me', { theme: 'neon-synth', follow_up_days: 5 }))
    expect([me.theme, me.follow_up_days]).toEqual(['neon-synth', 5])
  })
})
