import { describe, expect, it } from 'vitest'
import { hintFromSlug, isLinkedIn, linkedInJobId, parseLinkedInTitle } from '../src/services/linkedin'
import { client, json, useDatabase } from './helpers'

useDatabase()

const JOB = 'https://www.linkedin.com/jobs/view/4300000001/'
const PAGE = `<html><head>
<title>Acme Robotics hiring Senior Designer in Residence in Austin, Texas, United States | LinkedIn</title>
<meta property="og:title" content="Acme Robotics hiring Senior Designer in Residence in Austin, Texas, United States | LinkedIn">
<meta property="og:site_name" content="LinkedIn"><meta property="og:description" content="Posted 3 days ago. Teaser…"></head>
<body><div class="show-more-less-html__markup show-more-less-html__markup--clamp-after-5"><p>Design robots.</p><ul><li>Ship</li></ul></div></body></html>`

/** A stand-in for LinkedIn that records what was requested. */
function linkedIn(routes: Record<string, () => Response>) {
  const asked: { url: string; ua: string | null }[] = []
  const impl: typeof fetch = async (input, init) => {
    asked.push({ url: String(input), ua: new Headers(init?.headers).get('user-agent') })
    return routes[String(input)]?.() ?? new Response('', { status: 404 })
  }
  return { asked, api: client({ fetch: impl, resolve: async () => ['93.184.216.34'] }) }
}
const html = (body: string) => () => new Response(body, { headers: { 'content-type': 'text/html' } })
const redirect = (to: string) => () => new Response(null, { status: 302, headers: { location: to } })

describe('LinkedIn links', () => {
  it('finds the job id in every kind of link', () => {
    for (const u of [
      'https://www.linkedin.com/jobs/view/4300000001/?refId=x&trackingId=y',
      'https://www.linkedin.com/jobs/view/senior-designer-at-acme-4300000001',
      'https://www.linkedin.com/jobs/collections/recommended/?currentJobId=4300000001',
      'https://uk.linkedin.com/jobs/search/?keywords=x&currentJobId=4300000001',
      'https://www.linkedin.com/comm/jobs/view/4300000001/',
    ]) expect(linkedInJobId(u), u).toBe('4300000001')
    expect(linkedInJobId('https://www.linkedin.com/company/acme/')).toBeNull()
  })

  it('only treats real LinkedIn hosts as LinkedIn', () => {
    expect(isLinkedIn('https://lnkd.in/abc')).toBe(true)
    expect(isLinkedIn('https://linkedin.com.evil.example/jobs/view/4300000001')).toBe(false)
    expect(isLinkedIn('https://notlinkedin.com/jobs/view/4300000001')).toBe(false)
  })

  it('reads titles and slugs', () => {
    expect(parseLinkedInTitle('Hopper hiring Senior Product Designer, Growth (Remote) in United States | LinkedIn')).toEqual({
      company_name: 'Hopper', title: 'Senior Product Designer, Growth (Remote)', location: 'United States',
    })
    expect(parseLinkedInTitle('LinkedIn Login, Sign in | LinkedIn')).toBeNull()
    expect(hintFromSlug('https://www.linkedin.com/jobs/view/design-engineer-at-applied-engineering-inc-3098252109')).toEqual({
      title: 'Design Engineer', company_name: 'Applied Engineering Inc',
    })
  })
})

describe('importing from LinkedIn', () => {
  it('saves the role from one honest request to the clean job link', async () => {
    const { api, asked } = linkedIn({ [JOB]: html(PAGE) })
    const url = 'https://www.linkedin.com/jobs/collections/recommended/?currentJobId=4300000001&trk=abc'
    const r = await json(await api.post('/finder/import', { url }))
    expect(r.needs_details).toBeNull()
    expect([r.application.title, r.application.company.name, r.application.location, r.application.source]).toEqual([
      'Senior Designer in Residence', 'Acme Robotics', 'Austin, Texas, United States', 'linkedin',
    ])
    expect(r.draft.description_md).toBe('Design robots.\n\n- Ship')
    expect(asked.map((a) => a.url)).toEqual([JOB])
    expect(asked[0]!.ua).toContain('PivotJobImporter')

    const again = await json(await api.post('/finder/import', { url: JOB }))
    expect(again.application.id).toBe(r.application.id) // no duplicate
  })

  it.each([
    ['a login wall', redirect('https://www.linkedin.com/uas/login?session_redirect=x')],
    ['a block', () => new Response('', { status: 999 })],
    ['an expired job', () => new Response('', { status: 404 })],
    ['an expired job sent to search', redirect('https://www.linkedin.com/jobs/designer-jobs?trk=expired_jd_redirect')],
  ])('%s asks for the details instead of saving junk', async (_name, answer) => {
    const { api, asked } = linkedIn({
      [JOB]: answer,
      'https://www.linkedin.com/uas/login?session_redirect=x': html('<title>LinkedIn Login, Sign in | LinkedIn</title>'),
      'https://www.linkedin.com/jobs/designer-jobs?trk=expired_jd_redirect': html('<title>24,000+ Designer jobs</title>'),
    })
    const r = await json(await api.post('/finder/import', { url: 'https://www.linkedin.com/jobs/view/senior-designer-at-acme-4300000001' }))
    expect(asked[0]!.url).toBe(JOB)
    expect(r.application).toBeNull()
    expect(r.needs_details).toMatch(/LinkedIn/)
    expect([r.draft.title, r.draft.company_name, r.draft.job_url]).toEqual(['Senior Designer', 'Acme', JOB])
    expect((await json(await api.get('/pipeline'))).counts.saved).toBe(2)
  })

  it('says so when a LinkedIn link is not a job', async () => {
    const { api, asked } = linkedIn({})
    const r = await api.post('/finder/import', { url: 'https://www.linkedin.com/in/someone/' })
    expect(r.status).toBe(422)
    expect((await json(r)).detail).toMatch(/isn't a job/)
    expect(asked).toEqual([])
  })

  it('other sites that bounce to a sign-in page are refused too', async () => {
    const { api } = linkedIn({
      'https://example.com/job/1': redirect('https://example.com/login'),
      'https://example.com/login': html('<title>Log in</title>'),
    })
    const r = await api.post('/finder/import', { url: 'https://example.com/job/1' })
    expect(r.status).toBe(422)
    expect((await json(r)).detail).toMatch(/needs a sign-in/)
  })
})
