import { describe, expect, it } from 'vitest'
import { client, db, json, useDatabase } from './helpers'

useDatabase()

const RAW = {
  id: '5012345678', title: 'Senior <strong>Product Designer</strong> &amp; Lead (Remote)', created: '2026-12-20T08:00:00Z',
  description: 'Design things for\n robots…', redirect_url: 'https://www.adzuna.com/land/ad/5012345678?se=abc&v=1',
  company: { display_name: 'Acme Robotics' }, location: { display_name: 'Austin, Travis County' },
  salary_min: 150000.4, salary_max: 180000, salary_is_predicted: '0', contract_time: 'full_time', contract_type: 'permanent',
}

function adzuna(answer: (url: URL) => Response = () => Response.json({ count: 45, results: Array(20).fill(RAW).map((r, i) => (i ? { ...r, id: `${i}`, redirect_url: `https://www.adzuna.com/land/ad/${i}?se=a` } : r)) })) {
  const asked: URL[] = []
  const impl: typeof fetch = async (input) => {
    asked.push(new URL(String(input)))
    return answer(asked.at(-1)!)
  }
  return { asked, api: client({ fetch: impl }) }
}
const KEY = { app_id: 'abcd1234', app_key: 'secretkey9876', country: 'us' }

describe('job search', () => {
  it('connects, searches with the filters, and never returns the key', async () => {
    const { api, asked } = adzuna()
    expect(await json(await api.get('/jobs/connection'))).toEqual({ connected: false, country: 'us' })
    const put = await api.put('/jobs/connection', KEY)
    expect(await put.text()).not.toContain(KEY.app_key)
    const r = await json(await api.get('/jobs/search?q=product%20designer&where=Austin&work_mode=remote&min_pay=150000&posted_within_days=7&page=2'))
    const u = asked.at(-1)!
    expect(u.origin + u.pathname).toBe('https://api.adzuna.com/v1/api/jobs/us/search/2')
    expect(Object.fromEntries(u.searchParams)).toEqual({
      app_id: KEY.app_id, app_key: KEY.app_key, results_per_page: '20', what: 'product designer remote', where: 'Austin',
      salary_min: '150000', max_days_old: '7',
    })
    expect([r.total, r.next_page, r.jobs.length]).toEqual([45, 3, 20])
    expect(r.jobs[0]).toEqual({
      id: '5012345678', title: 'Senior Product Designer & Lead (Remote)', company_name: 'Acme Robotics', location: 'Austin, Travis County',
      work_mode: 'remote', employment_type: 'full_time', pay_min: 150000, pay_max: 180000, pay_estimated: false, currency: 'USD',
      url: RAW.redirect_url, posted_at: RAW.created, snippet: 'Design things for robots…', application_id: null,
    })
    expect(JSON.stringify(r)).not.toContain(KEY.app_key)
  })

  it('saves a result once and marks it saved even when the tracking link changes', async () => {
    const { api } = adzuna()
    await api.put('/jobs/connection', KEY)
    const job = (await json(await api.get('/jobs/search?q=designer'))).jobs[0]
    const first = await api.post('/jobs/save', job)
    expect(first.status).toBe(201)
    const saved = await json(first)
    expect([saved.title, saved.company.name, saved.stage, saved.source]).toEqual([job.title, 'Acme Robotics', 'saved', 'adzuna'])
    const again = await json(await api.post('/jobs/save', { ...job, url: 'https://www.adzuna.com/land/ad/5012345678?se=other' }))
    expect(again.id).toBe(saved.id)
    expect((await json(await api.get('/jobs/search?q=designer'))).jobs[0].application_id).toBe(saved.id)
  })

  it('does not keep a key Adzuna rejects', async () => {
    const { api } = adzuna(() => new Response('{}', { status: 401 }))
    const r = await api.put('/jobs/connection', KEY)
    expect(r.status).toBe(422) // never 401: that would sign the person out
    expect((await json(r)).detail).toMatch(/didn't accept/)
    expect((await json(await api.get('/jobs/connection'))).connected).toBe(false)
  })

  it('changes country without the key, and forgets the key on disconnect', async () => {
    const { api, asked } = adzuna()
    expect((await api.put('/jobs/connection', { country: 'gb' })).status).toBe(422)
    await api.put('/jobs/connection', KEY)
    expect(await json(await api.put('/jobs/connection', { country: 'gb' }))).toEqual({ connected: true, country: 'gb' })
    expect(asked.at(-1)!.pathname).toContain('/jobs/gb/')
    expect((await api.del('/jobs/connection')).status).toBe(204)
    expect((await db.pool.query('select * from job_search_accounts')).rowCount).toBe(0)
    expect((await api.get('/jobs/search?q=designer')).status).toBe(422)
  })

  it('explains limits and failures without leaking the request', async () => {
    let mode = 200
    const { api } = adzuna(() => {
      if (mode === 0) throw new Error(`failed https://api.adzuna.com?app_key=${KEY.app_key}`)
      return mode === 200 ? Response.json({ count: 0, results: [] }) : new Response('x', { status: mode })
    })
    await api.put('/jobs/connection', KEY)
    for (const [m, msg] of [[429, /limit/], [500, /500/], [0, /reach Adzuna/]] as const) {
      mode = m
      const r = await api.get('/jobs/search?q=designer')
      const t = await r.text()
      expect([r.status, msg.test(t), t.includes(KEY.app_key)]).toEqual([422, true, false])
    }
  })

  it('marks estimated pay and rejects unsafe links', async () => {
    const { api } = adzuna(() => Response.json({ count: 2, results: [{ ...RAW, salary_is_predicted: '1' }, { ...RAW, id: '2', redirect_url: 'javascript:alert(1)' }] }))
    await api.put('/jobs/connection', KEY)
    const r = await json(await api.get('/jobs/search?q=designer'))
    expect([r.jobs.length, r.jobs[0].pay_estimated, r.next_page]).toEqual([1, true, null])
    expect((await api.post('/jobs/save', { ...r.jobs[0], url: 'javascript:alert(1)' })).status).toBe(422)
  })
})
