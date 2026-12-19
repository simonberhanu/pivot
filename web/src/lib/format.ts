/** Dates (mono metadata style, in the user's time zone) and money. */

const DAY_MS = 86_400_000

function parseDate(d: string): Date {
  // "2026-12-21" → local-midnight-free UTC date so weekday math never shifts.
  const [y, m, day] = d.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, day))
}

export function addDays(d: string, n: number): string {
  return new Date(parseDate(d).getTime() + n * DAY_MS).toISOString().slice(0, 10)
}

export function daysBetween(from: string, to: string): number {
  return Math.round((parseDate(to).getTime() - parseDate(from).getTime()) / DAY_MS)
}

const dateFmt = new Intl.DateTimeFormat('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' })

/** "2026-12-21" → "MON DEC 21" */
export function monoDate(d: string): string {
  const parts = Object.fromEntries(dateFmt.formatToParts(parseDate(d)).map((p) => [p.type, p.value]))
  return `${parts.weekday} ${parts.month} ${parts.day}`.toUpperCase()
}

/** "2026-12-21" → "DEC 21" */
export function monoShortDate(d: string): string {
  return monoDate(d).slice(4)
}

/** "14:00:00" → "14:00" */
export function hhmm(t: string | null | undefined): string {
  return t ? t.slice(0, 5) : ''
}

/** A due date relative to today: TODAY, TOMORROW, YESTERDAY or MON DEC 21. */
export function relativeDay(d: string, today: string): string {
  const diff = daysBetween(today, d)
  if (diff === 0) return 'TODAY'
  if (diff === 1) return 'TOMORROW'
  if (diff === -1) return 'YESTERDAY'
  return monoDate(d)
}

export function dueLabel(d: string | null | undefined, time: string | null | undefined, today: string): string {
  if (!d) return 'NO DATE'
  return [relativeDay(d, today), hhmm(time)].filter(Boolean).join(' ')
}

/** ISO instant → { date: "2026-12-21", time: "14:00" } in a time zone. */
export function zoned(iso: string, timeZone: string): { date: string; time: string } {
  const f = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  })
  const p = Object.fromEntries(f.formatToParts(new Date(iso)).map((x) => [x.type, x.value]))
  return { date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}` }
}

export function monoDateTime(iso: string, timeZone: string): string {
  const z = zoned(iso, timeZone)
  return `${monoDate(z.date)} · ${z.time}`
}

/** "2026-12-21T19:00:00Z" → "DEC 12" in the zone */
export function monoShortInstant(iso: string, timeZone: string): string {
  return monoShortDate(zoned(iso, timeZone).date)
}

function compact(n: number): string {
  if (n >= 1000 && n % 1000 === 0) return `${n / 1000}K`
  if (n >= 1000) return `${Math.round(n / 100) / 10}K`
  return String(n)
}

const SYMBOL: Record<string, string> = { USD: '$', EUR: '€', GBP: '£', CAD: 'CA$', AUD: 'A$' }

/** 145000 → "$145,000"; 160000–185000 → "$160K–$185K" */
export function formatPay(min: number | null | undefined, max: number | null | undefined, currency = 'USD'): string {
  const sym = SYMBOL[currency] ?? `${currency} `
  if (min == null && max == null) return ''
  if (min != null && max != null && min !== max) return `${sym}${compact(min)}–${sym}${compact(max)}`
  const v = (min ?? max) as number
  return `${sym}${v.toLocaleString('en-US')}`
}

export function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join('')
}

/** Wall-clock date + time in `timeZone` → ISO instant (e.g. 2026-12-28 11:00 New York → 16:00Z). */
export function zonedToIso(date: string, time: string, timeZone: string): string {
  const [y, mo, d] = date.split('-').map(Number)
  const [h, mi] = time.split(':').map(Number)
  const wall = Date.UTC(y, mo - 1, d, h, mi)
  const offsetAt = (instant: number) => {
    const z = zoned(new Date(instant).toISOString(), timeZone)
    const [zy, zm, zd] = z.date.split('-').map(Number)
    const [zh, zmin] = z.time.split(':').map(Number)
    return Date.UTC(zy, zm - 1, zd, zh, zmin) - instant
  }
  let instant = wall - offsetAt(wall)
  instant = wall - offsetAt(instant) // second pass settles DST edges
  return new Date(instant).toISOString()
}
