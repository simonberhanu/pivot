import { describe, expect, it } from 'vitest'
import { addDays, dueLabel, formatPay, initials, monoDate, monoDateTime, relativeDay, zoned, zonedToIso } from '@/lib/format'

describe('dates', () => {
  it('formats mono dates without time-zone drift', () => {
    expect(monoDate('2026-12-21')).toBe('MON DEC 21')
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
  })

  it('labels due dates relative to today', () => {
    expect(relativeDay('2026-12-19', '2026-12-19')).toBe('TODAY')
    expect(relativeDay('2026-12-20', '2026-12-19')).toBe('TOMORROW')
    expect(dueLabel('2026-12-19', '16:00:00', '2026-12-19')).toBe('TODAY 16:00')
    expect(dueLabel('2026-12-23', null, '2026-12-19')).toBe('WED DEC 23')
    expect(dueLabel(null, null, '2026-12-19')).toBe('NO DATE')
  })

  it('shows instants in the profile time zone', () => {
    expect(zoned('2026-12-21T19:00:00Z', 'America/New_York')).toEqual({ date: '2026-12-21', time: '14:00' })
    expect(monoDateTime('2026-12-21T19:00:00Z', 'America/New_York')).toBe('MON DEC 21 · 14:00')
  })

  it('turns wall-clock input into the right instant, DST included', () => {
    expect(zonedToIso('2026-12-28', '11:00', 'America/New_York')).toBe('2026-12-28T16:00:00.000Z')
    expect(zonedToIso('2026-07-01', '11:00', 'America/New_York')).toBe('2026-07-01T15:00:00.000Z')
    expect(zonedToIso('2026-03-29', '09:30', 'Europe/Berlin')).toBe('2026-03-29T07:30:00.000Z')
  })
})

describe('money and names', () => {
  it('formats pay', () => {
    expect(formatPay(145000, 145000)).toBe('$145,000')
    expect(formatPay(160000, 185000)).toBe('$160K–$185K')
    expect(formatPay(null, 120000, 'EUR')).toBe('€120,000')
    expect(formatPay(null, null)).toBe('')
  })

  it('makes initials', () => {
    expect(initials('Priya Raman')).toBe('PR')
    expect(initials('halcyon labs inc')).toBe('HL')
  })
})
