import { describe, expect, it } from 'vitest'
import { parseJobText } from '@/lib/jobText'

const SIGNED_IN = `0 notifications total
Skip to main content
Home
Acme Robotics logo
Acme Robotics
Share
Show more options
Senior Product Designer
Austin, TX · Reposted 2 weeks ago · Over 100 applicants
Promoted by hirer · Responses managed off LinkedIn
$150K/yr - $180.5K/yr
Remote
Full-time
Apply
Save
About the job
About the company

We build robots.

• Design things
•  Ship them
… more
Set alert for similar jobs
About the company
Acme Robotics
12,345 followers
Junk`

describe('parseJobText', () => {
  it('reads a copied job page', () => {
    expect(parseJobText(SIGNED_IN)).toEqual({
      title: 'Senior Product Designer', company_name: 'Acme Robotics', location: 'Austin, TX', work_mode: 'remote',
      employment_type: 'full_time', pay_min: 150000, pay_max: 180500,
      description_md: 'About the company\n\nWe build robots.\n\n- Design things\n- Ship them',
    })
  })

  it('reads the signed-out layout', () => {
    const r = parseJobText('Join now\nSenior Designer\nAcme\nLondon, England (Hybrid)\n3 days ago\nBe among the first 25 applicants\nAbout the job\nDo it.')
    expect([r.title, r.company_name, r.location, r.work_mode, r.description_md]).toEqual(['Senior Designer', 'Acme', 'London, England', 'hybrid', 'Do it.'])
  })

  it('keeps a pasted description as the description and guesses nothing else', () => {
    const r = parseJobText('We are hiring.\n\nPay: $140,000 - $170,000 a year. Some remote work.')
    expect(r).toEqual({
      title: null, company_name: null, location: null, work_mode: null, employment_type: null,
      pay_min: 140000, pay_max: 170000, description_md: 'We are hiring.\n\nPay: $140,000 - $170,000 a year. Some remote work.',
    })
  })

  it('ignores hourly pay', () => {
    expect(parseJobText('Rate: $50/hr - $70/hr').pay_min).toBeNull()
  })
})
