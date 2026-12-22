import { describe, expect, it } from 'vitest'
import { firstLink, linkedInSearchUrl } from '@/lib/linkedin'

describe('linkedin helpers', () => {
  it('pulls the link out of shared text', () => {
    expect(firstLink('Check out this job at Acme: https://www.linkedin.com/jobs/view/4300000001.')).toBe(
      'https://www.linkedin.com/jobs/view/4300000001',
    )
    expect(firstLink('no link here')).toBeNull()
  })

  it('carries search and filters to LinkedIn', () => {
    expect(linkedInSearchUrl({ q: ' product designer ', workMode: 'remote', postedWithinDays: 7 })).toBe(
      'https://www.linkedin.com/jobs/search/?keywords=product+designer&f_WT=2&f_TPR=r604800',
    )
    expect(linkedInSearchUrl({ q: '', workMode: null, postedWithinDays: null })).toBe('https://www.linkedin.com/jobs/search/')
  })
})
