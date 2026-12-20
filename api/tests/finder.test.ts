import { describe, expect, it } from 'vitest'
import { parseAshby, parseGreenhouse, parseLever } from '../src/services/ats'
import { FetchError, assertPublic, htmlToMarkdown, parseJobPosting } from '../src/services/importer'
import { BRIGHTLINE_SAVED, client, json, useDatabase } from './helpers'

useDatabase()
const api = client()

const GREENHOUSE_PAGE = `<html><head><title>Job Application for Senior Designer</title>
<script type="application/ld+json">
{"@context":"https://schema.org","@type":"JobPosting","title":"Senior Designer",
 "hiringOrganization":{"@type":"Organization","name":"Acme"},"datePosted":"2026-12-01","employmentType":"FULL_TIME",
 "jobLocation":{"@type":"Place","address":{"addressLocality":"Austin","addressRegion":"TX"}},
 "baseSalary":{"@type":"MonetaryAmount","currency":"USD","value":{"@type":"QuantitativeValue","minValue":140000,"maxValue":165000,"unitText":"YEAR"}},
 "description":"&lt;h2&gt;About&lt;/h2&gt;&lt;p&gt;Design things.&lt;/p&gt;&lt;ul&gt;&lt;li&gt;Ship&lt;/li&gt;&lt;li&gt;Learn&lt;/li&gt;&lt;/ul&gt;"}
</script></head><body></body></html>`

const GRAPH_PAGE = `<script type='application/ld+json'>
{"@graph":[{"@type":"WebPage"},{"@type":["JobPosting"],"title":"Contract Researcher","hiringOrganization":"Beta",
 "jobLocationType":"TELECOMMUTE","employmentType":["CONTRACTOR"],"baseSalary":{"currency":"USD","value":{"value":80,"unitText":"HOUR"}}}]}
</script>`

const OG_PAGE = `<html><head><meta property="og:title" content="Staff Engineer &ndash; Gamma">
<meta property="og:site_name" content="Gamma"><meta name="description" content="Build it."></head></html>`

describe('link import parsing', () => {
  it('reads schema.org JobPosting JSON-LD', () => {
    const d = parseJobPosting(GREENHOUSE_PAGE, 'https://jobs.example/1')
    expect([d.title, d.company_name, d.location]).toEqual(['Senior Designer', 'Acme', 'Austin, TX'])
    expect([d.pay_min, d.pay_max, d.currency]).toEqual([140000, 165000, 'USD'])
    expect(d.employment_type).toBe('full_time')
    expect(d.description_md).toBe('## About\nDesign things.\n\n- Ship\n- Learn')
    expect(d.posted_at).toBe('2026-12-01T00:00:00.000Z')
  })

  it('handles @graph, remote and hourly pay', () => {
    const d = parseJobPosting(GRAPH_PAGE, 'https://jobs.example/2')
    expect([d.title, d.company_name, d.work_mode, d.location, d.employment_type]).toEqual([
      'Contract Researcher', 'Beta', 'remote', 'Remote', 'contract',
    ])
    expect(d.pay_min).toBe(80 * 2080)
  })

  it('falls back to OpenGraph', () => {
    const d = parseJobPosting(OG_PAGE, 'https://gamma.example/jobs/9')
    expect(d.company_name).toBe('Gamma')
    expect(d.description_md).toBe('Build it.')
    expect(d.title?.startsWith('Staff Engineer')).toBe(true)
  })

  it('collapses whitespace into paragraphs', () => {
    expect(htmlToMarkdown('<p>Hello   <b>world</b></p><p></p><p>Bye</p>')).toBe('Hello world\n\nBye')
  })

  it.each(['http://127.0.0.1/x', 'http://localhost/x', 'http://10.0.0.8/', 'http://[::1]/', 'file:///etc/passwd'])(
    'refuses private or odd targets: %s',
    async (url) => {
      await expect(assertPublic(url)).rejects.toBeInstanceOf(FetchError)
    },
  )

  it('import endpoint reports a private address clearly', async () => {
    const r = await api.post('/finder/import', { url: 'http://127.0.0.1/job' })
    expect(r.status).toBe(422)
    expect((await json(r)).detail).toBe('That link points to a private address')
  })
})

describe('job boards', () => {
  it('parses Greenhouse, Lever and Ashby', () => {
    const gh = parseGreenhouse({
      jobs: [{ id: 1, title: 'Designer', absolute_url: 'https://x/1', location: { name: 'Remote - US' }, updated_at: '2026-12-10T10:00:00-05:00' }],
    })
    expect([gh[0]!.external_id, gh[0]!.work_mode, gh[0]!.posted_at]).toEqual(['1', 'remote', '2026-12-10T15:00:00.000Z'])
    const lv = parseLever([
      { id: 'abc', text: 'Engineer', hostedUrl: 'https://y/abc', createdAt: 1765000000000, categories: { location: 'New York' }, workplaceType: 'hybrid', salaryRange: { min: 100, max: 200, currency: 'USD' } },
    ])
    expect([lv[0]!.work_mode, lv[0]!.pay_min, lv[0]!.pay_max]).toEqual(['hybrid', 100, 200])
    const ab = parseAshby({
      jobs: [
        { id: 'j1', title: 'PM', location: 'Berlin', isRemote: false, workplaceType: 'OnSite', jobUrl: 'https://z/j1', publishedAt: '2026-12-15T00:00:00Z' },
        { id: 'j2', title: 'Hidden', isListed: false },
      ],
    })
    expect(ab.map((x) => x.title)).toEqual(['PM'])
    expect(ab[0]!.work_mode).toBe('onsite')
  })

  it('refresh pulls new roles from a followed board', async () => {
    const fakeBoards: typeof fetch = async (input) => {
      expect(String(input)).toBe('https://boards-api.greenhouse.io/v1/boards/realco/jobs')
      return Response.json({ jobs: [{ id: 77, title: 'Founding Designer', absolute_url: 'https://x/77', location: { name: 'Remote' }, updated_at: new Date().toISOString() }] })
    }
    const withBoards = client({ fetch: fakeBoards })
    const co = await withBoards.post('/companies', { name: 'Real Co', ats_provider: 'greenhouse', ats_slug: 'realco', followed: true })
    expect(co.status).toBe(201)
    const first = await json(await withBoards.post('/finder/refresh'))
    expect(first).toEqual({ companies: 1, new_leads: 1, errors: [] })
    expect((await json(await withBoards.post('/finder/refresh'))).new_leads).toBe(0) // no duplicates
    const leads = await json(await withBoards.get('/finder/leads?q=founding'))
    expect(leads.leads[0].is_new).toBe(true)
    expect(leads.last_synced_at).not.toBeNull()
  })
})

describe('leads', () => {
  it('save and unsave', async () => {
    const data = await json(await api.get('/finder/leads?work_mode=remote'))
    expect(data.followed_companies).toBe(5)
    const lead = data.leads.find((x: any) => x.title === 'Senior Product Designer, Growth')
    expect(lead.is_new).toBe(true)
    const saved = await json(await api.post(`/finder/leads/${lead.id}/save`))
    expect([saved.stage, saved.source]).toEqual(['saved', 'finder'])
    expect((await json(await api.get('/pipeline'))).counts.saved).toBe(3)
    expect((await json(await api.post(`/finder/leads/${lead.id}/unsave`))).status).toBe('new')
    expect((await json(await api.get('/pipeline'))).counts.saved).toBe(2)
  })

  it('filters and dismiss', async () => {
    let data = await json(await api.get('/finder/leads?min_pay=200000'))
    expect(data.leads.map((x: any) => x.title)).toEqual(['Staff Product Designer', 'Staff Product Designer'])
    expect(data.leads.find((x: any) => x.application_id).application_id).toBe(BRIGHTLINE_SAVED)
    const other = data.leads.find((x: any) => !x.application_id)
    expect((await json(await api.post(`/finder/leads/${other.id}/dismiss`))).status).toBe('dismissed')
    data = await json(await api.get('/finder/leads?min_pay=200000'))
    expect(data.leads).toHaveLength(1)
  })

  it('validates job board names', async () => {
    const bad = await api.post('/companies', { name: 'Bad', ats_provider: 'lever', ats_slug: '../x' })
    expect(bad.status).toBe(422)
  })
})
