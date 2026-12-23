import { describe, expect, it } from 'vitest'
import { client, json, useDatabase } from './helpers'

useDatabase()

const NOW = Math.floor(Date.now() / 1000)
/** The shape himalayas.app/jobs/api/search returned on 2026-12-23. */
const raw = (n: number, over: object = {}) => ({
  title: `Product Designer ${n} &amp; Lead`, excerpt: 'Short', companyName: 'Acme Robotics', companySlug: 'acme', employmentType: 'Full Time',
  minSalary: 150000, maxSalary: 180000, salaryPeriod: 'annual', currency: 'USD', locationRestrictions: ['United States'],
  description: '<div>\n<h3>About</h3><ul><li>Design things</li></ul></div>', pubDate: NOW - 3600,
  applicationLink: `https://himalayas.app/companies/acme/jobs/designer-${n}?utm_source=api`, guid: `https://himalayas.app/companies/acme/jobs/designer-${n}`, ...over,
})
const page = (from: number, over: (i: number) => object = () => ({})) => Array.from({ length: 20 }, (_, i) => raw(from + i, over(i)))

function himalayas(answer: (url: URL) => Response) {
  const asked: URL[] = []
  const impl: typeof fetch = async (input) => {
    asked.push(new URL(String(input)))
    return answer(asked.at(-1)!)
  }
  return { asked, api: client({ fetch: impl }) }
}
const list = (jobs: object[], totalCount = 45) => Response.json({ totalCount, jobs })

describe('job search', () => {
  it('searches one page and maps the results', async () => {
    const { api, asked } = himalayas(() => list(page(0)))
    const r = await json(await api.get('/jobs/search?q=product%20designer&country=us&page=2'))
    expect(asked.map(String)).toEqual(['https://himalayas.app/jobs/api/search?q=product+designer&page=2&country=us'])
    expect([r.total, r.next_page, r.jobs.length]).toEqual([45, 3, 20])
    expect(r.jobs[0]).toEqual({
      id: 'acme/designer-0', title: 'Product Designer 0 & Lead', company_name: 'Acme Robotics', location: 'Remote, United States', work_mode: 'remote',
      employment_type: 'full_time', pay_min: 150000, pay_max: 180000, pay_text: null, currency: 'USD',
      url: 'https://himalayas.app/companies/acme/jobs/designer-0?utm_source=api', posted_at: new Date((NOW - 3600) * 1000).toISOString(), application_id: null,
    })
  })

  it('keeps hourly pay as hourly, and names your country first', async () => {
    const { api } = himalayas(() => list([
      raw(1, { salaryPeriod: 'hourly', minSalary: 61, maxSalary: 120.5, locationRestrictions: ['Canada', 'Mexico', 'United States'] }),
      raw(2, { minSalary: null, maxSalary: null, currency: null, locationRestrictions: [] }),
      raw(3, { applicationLink: 'javascript:alert(1)' }),
    ], 3))
    const r = await json(await api.get('/jobs/search?q=designer&country=us'))
    expect(r.jobs.map((j: any) => [j.pay_min, j.pay_text, j.location])).toEqual([
      [null, '$61–$120.50 an hour', 'Remote, United States + 2 more countries'],
      [null, null, 'Remote, worldwide'],
    ])
    expect(r.next_page).toBe(null)
  })

  it('filters by pay itself, reading a few pages at most', async () => {
    const { api, asked } = himalayas((u) => list(page(Number(u.searchParams.get('page')) * 100, (i) =>
      i === 0 ? {} : i === 1 ? { salaryPeriod: 'hourly', minSalary: 70, maxSalary: 90 } : i === 2 ? { currency: 'INR', minSalary: 2_000_000, maxSalary: 3_000_000 } : { minSalary: 90000, maxSalary: 110000 }), 400))
    const r = await json(await api.get('/jobs/search?q=designer&min_pay=150000'))
    expect([asked.length, r.jobs.length, r.total, r.next_page]).toEqual([3, 6, null, 4])
  })

  it('filters by date newest first and stops at the first old job', async () => {
    const { api, asked } = himalayas(() => list(page(0, (i) => ({ pubDate: NOW - i * 86_400 })), 400))
    const r = await json(await api.get('/jobs/search?q=designer&posted_within_days=7'))
    expect([asked.length, asked[0]!.searchParams.get('sort'), r.jobs.length, r.next_page]).toEqual([1, 'recent', 7, null])
  })

  it('saves the full job from Himalayas, once', async () => {
    const { api, asked } = himalayas((u) => (u.pathname.endsWith('/search') ? list([raw(1)], 1) : Response.json({ job: raw(1, { salaryPeriod: 'hourly', minSalary: 61, maxSalary: 120 }) })))
    const first = await api.post('/jobs/save', { id: 'acme/designer-1' })
    expect(first.status).toBe(201)
    expect(asked[0]!.pathname).toBe('/jobs/api/companies/acme/jobs/designer-1')
    const saved = await json(first)
    expect([saved.title, saved.company.name, saved.stage, saved.source, saved.pay_min]).toEqual(['Product Designer 1 & Lead', 'Acme Robotics', 'saved', 'himalayas', null])
    const full = await json(await api.get(`/applications/${saved.id}`))
    expect(full.description_md).toBe('Pay: $61–$120 an hour\n\n## About\n\n- Design things')
    expect(full.job_url).toContain('https://himalayas.app/companies/acme/jobs/designer-1')
    const again = await api.post('/jobs/save', { id: 'acme/designer-1' })
    expect([again.status, (await json(again)).id, asked.length]).toEqual([200, saved.id, 1])
    expect((await json(await api.get('/jobs/search?q=designer'))).jobs[0].application_id).toBe(saved.id)
  })

  it('explains closed jobs, limits and failures', async () => {
    let status = 410
    const { api, asked } = himalayas(() => {
      if (!status) throw new Error('boom')
      return new Response('{}', { status })
    })
    expect((await json(await api.post('/jobs/save', { id: 'acme/designer-1' }))).detail).toMatch(/closed/)
    for (const [s, msg] of [[429, /busy/], [500, /500/], [0, /reach Himalayas/]] as const) {
      status = s
      const r = await api.get('/jobs/search?q=designer')
      expect([r.status, msg.test((await json(r)).detail)]).toEqual([422, true])
    }
    const before = asked.length
    for (const id of ['../../admin', 'acme', 'acme/..', 'a/b/c', 'a/b?x=1']) expect((await api.post('/jobs/save', { id })).status).toBe(422)
    expect((await api.get('/jobs/search?q=designer&country=usa')).status).toBe(422)
    expect(asked.length).toBe(before)
  })
})
