/** The HTTPS executor speaks Neon's SQL-over-HTTP protocol (checked against a recorded exchange). */
import { describe, expect, it } from 'vitest'
import { httpDb, wrap } from '../src/db'

describe('httpDb', () => {
  it('posts to the api. host with the connection string and parses the JSON column', async () => {
    let seen: { url: string; headers: Headers; body: any } | null = null
    const fakeFetch: typeof fetch = async (url, init) => {
      seen = { url: String(url), headers: new Headers(init?.headers), body: JSON.parse(String(init?.body)) }
      return Response.json({ rows: [{ j: '[{"n":1,"d":"2026-12-21"}]' }] })
    }
    const conn = 'postgresql://u:p@ep-cool-1-pooler.c-18.us-east-1.aws.neon.tech/pivot?sslmode=require'
    const rows = await httpDb(conn, fakeFetch).q('select 1 as n, $1::date as d', ['2026-12-21'])
    expect(rows).toEqual([{ n: 1, d: '2026-12-21' }])
    expect(seen!.url).toBe('https://api.c-18.us-east-1.aws.neon.tech/sql')
    expect(seen!.headers.get('neon-connection-string')).toBe(conn)
    expect(seen!.body.query).toBe(wrap('select 1 as n, $1::date as d'))
    expect(seen!.body.params).toEqual(['2026-12-21'])
  })

  it('wraps writes so data-modifying statements stay at the top level', () => {
    expect(wrap('update x set a = 1 returning id')).toMatch(/^with t as \(update x/)
    expect(wrap('select 1')).toMatch(/^select coalesce\(json_agg\(t\)/)
  })

  it('surfaces SQL errors', async () => {
    const fakeFetch: typeof fetch = async () => Response.json({ message: 'relation "nope" does not exist' }, { status: 400 })
    await expect(httpDb('postgresql://u:p@ep-x.c-1.aws.neon.tech/db', fakeFetch).q('select * from nope')).rejects.toThrow('relation "nope"')
  })
})
