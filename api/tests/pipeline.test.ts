import { describe, expect, it } from 'vitest'
import { addDays } from '../src/services/dates'
import { HALCYON, client, json, useDatabase } from './helpers'

useDatabase()
const api = client()

describe('pipeline', () => {
  it('counts, groups and upcoming', async () => {
    const r = await api.get('/pipeline')
    expect(r.status).toBe(200)
    const data = await json(r)
    expect(data.counts).toEqual({ saved: 2, applied: 3, interview: 2, offer: 1, closed: 1 })
    const g = data.groups
    // Interviews ordered by next interview: Halcyon (in 2 days) before Fieldnote (in 4).
    expect(g.interview.map((c: any) => c.company.name)).toEqual(['Halcyon Labs', 'Fieldnote'])
    expect(g.interview[0].next_interview.round).toBe(2)
    expect(g.offer[0].offer.base_salary).toBe(145000)
    const followUps = g.applied.map((c: any) => c.follow_up_on)
    expect(followUps).toEqual([...followUps].sort())
    for (const group of Object.values(g) as any[][]) for (const c of group) expect(c.stage).not.toBe('closed')
    expect(data.upcoming[0].title).toBe('Review portfolio case study')
    expect(data.upcoming.every((t: any) => t.completed_at === null)).toBe(true)
    expect(data.upcoming.length).toBeLessThanOrEqual(5)
    expect(typeof data.groups.applied[0].days_in_stage).toBe('number')
  })

  it('filters by work mode', async () => {
    const data = await json(await api.get('/pipeline?work_mode=remote'))
    const cards = Object.values(data.groups).flat() as any[]
    expect(cards.length).toBeGreaterThan(0)
    expect(cards.every((c) => c.work_mode === 'remote')).toBe(true)
  })

  it('detail has everything the drawer needs', async () => {
    const d = await json(await api.get(`/applications/${HALCYON}`))
    expect(d.notes[0].pinned).toBe(true)
    expect(new Set(d.contacts.map((c: any) => c.relation))).toEqual(new Set(['recruiter', 'interviewer', 'referrer']))
    expect(d.stage_history.map((e: any) => e.to_stage)).toEqual(['saved', 'applied', 'interview'])
    expect(d.interviews).toHaveLength(2)
    expect(d.description_md.startsWith('## About the role')).toBe(true)
    expect(d.contacts.find((c: any) => c.relation === 'recruiter').contact.company.name).toBe('Halcyon Labs')
  })

  it('planner groups tasks and interviews by day in the profile time zone', async () => {
    const data = await json(await api.get('/planner'))
    const days = Object.fromEntries(data.days.map((d: any) => [d.date, d.items]))
    expect(days[data.today].map((i: any) => i.title)).toEqual(['Review portfolio case study', 'Draft questions for the panel'])
    const inTwo = days[addDays(data.today, 2)]
    expect(new Set(inTwo.map((i: any) => i.type))).toEqual(new Set(['task', 'interview']))
    const iv = inTwo.find((i: any) => i.type === 'interview')
    expect(iv.time).toBe('14:00:00')
    expect(iv.detail).toBe('Round 2 · video · 45m')
    expect(data.completed_this_week).toBe(1)
  })

  it('search finds roles and contacts', async () => {
    const d = await json(await api.get('/search?q=halcyon'))
    expect(d.applications.map((a: any) => a.title)).toEqual(['Senior Product Designer'])
    expect((await json(await api.get('/search?q=priya'))).contacts[0].name).toBe('Priya Raman')
    expect((await api.get('/search?q=')).status).toBe(422)
  })
})
