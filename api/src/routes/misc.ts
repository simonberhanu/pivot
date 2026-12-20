/** Profile, the home-screen aggregate, contacts and global search. */
import { Hono } from 'hono'
import type { Contact, Profile, SearchResult } from '../contract'
import { type AppEnv, type Deps, requireUser } from '../deps'
import { ApiError, notFound } from '../errors'
import { cardsWhere, getProfile } from '../services/common'
import { validZone } from '../services/dates'
import { buildPipeline } from '../services/pipeline'
import { CONTACT_COLUMNS } from '../services/sql'
import { ContactCreate, ContactUpdate, ProfileUpdate, WORK_MODES, body, isUuid, oneOf } from '../validate'
import { setClause } from './applications'

const CONTACT_FROM = 'from contacts ct left join companies cc on cc.id = ct.company_id'

export function miscRoutes(deps: Deps) {
  const r = new Hono<AppEnv>()
  const { db } = deps
  r.use('*', requireUser(deps))

  r.get('/me', async (c) => c.json(await getProfile(db, c.get('user').id)))

  r.patch('/me', async (c) => {
    const uid = c.get('user').id
    const b = await body(c, ProfileUpdate)
    if (b.timezone !== undefined && validZone(b.timezone) !== b.timezone) throw new ApiError(422, 'Unknown time zone')
    const set = setClause(b, ['display_name', 'headline', 'timezone', 'theme', 'follow_up_days'], 2)
    if (set.sql) await db.q(`update profiles set ${set.sql}, updated_at = now() where id = $1 returning id`, [uid, ...set.values])
    return c.json<Profile>(await getProfile(db, uid))
  })

  r.get('/pipeline', async (c) => {
    const mode = oneOf(c.req.query('work_mode'), WORK_MODES, 'work_mode')
    return c.json(await buildPipeline(db, await getProfile(db, c.get('user').id), mode))
  })

  // ---------- contacts ----------

  const contact = async (uid: string, id: string | undefined) => {
    if (!isUuid(id)) throw notFound('Contact')
    const [ct] = await db.q<Contact>(`select ${CONTACT_COLUMNS} ${CONTACT_FROM} where ct.id = $1 and ct.user_id = $2`, [id, uid])
    if (!ct) throw notFound('Contact')
    return ct
  }

  r.get('/contacts', async (c) => {
    const uid = c.get('user').id
    const q = c.req.query('q')?.trim().slice(0, 100)
    const params: unknown[] = [uid]
    let where = 'ct.user_id = $1'
    if (q) {
      params.push(`%${q}%`)
      where += ' and (ct.name ilike $2 or ct.email ilike $2)'
    }
    return c.json(await db.q<Contact>(`select ${CONTACT_COLUMNS} ${CONTACT_FROM} where ${where} order by ct.name`, params))
  })

  r.post('/contacts', async (c) => {
    const uid = c.get('user').id
    const b = await body(c, ContactCreate)
    if (b.company_id) {
      const [co] = await db.q('select id from companies where id = $1 and user_id = $2', [b.company_id, uid])
      if (!co) throw notFound('Company')
    }
    const [row] = await db.q<{ id: string }>(
      `insert into contacts (user_id, company_id, name, title, email, phone, linkedin_url, notes, last_contacted_on)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9) returning id`,
      [uid, b.company_id ?? null, b.name, b.title ?? null, b.email ?? null, b.phone ?? null, b.linkedin_url ?? null,
        b.notes ?? null, b.last_contacted_on ?? null],
    )
    return c.json(await contact(uid, row!.id), 201)
  })

  r.patch('/contacts/:id', async (c) => {
    const uid = c.get('user').id
    const ct = await contact(uid, c.req.param('id'))
    const fields = ['name', 'title', 'email', 'phone', 'linkedin_url', 'notes', 'last_contacted_on']
    const set = setClause(await body(c, ContactUpdate), fields, 2)
    if (set.sql) await db.q(`update contacts set ${set.sql} where id = $1 returning id`, [ct.id, ...set.values])
    return c.json(await contact(uid, ct.id))
  })

  r.delete('/contacts/:id', async (c) => {
    const ct = await contact(c.get('user').id, c.req.param('id'))
    await db.q('delete from contacts where id = $1 returning id', [ct.id])
    return c.body(null, 204)
  })

  // ---------- search ----------

  r.get('/search', async (c) => {
    const uid = c.get('user').id
    const q = (c.req.query('q') ?? '').trim()
    if (!q || q.length > 100) throw new ApiError(422, 'q: 1–100 characters')
    const like = `%${q}%`
    const applications = await cardsWhere(
      db,
      `a.user_id = $1 and a.archived_at is null and (a.title ilike $2 or c.name ilike $2 or a.location ilike $2)`,
      [uid, like],
      'order by a.stage_changed_at desc limit 20',
    )
    const contacts = await db.q<Contact>(
      `select ${CONTACT_COLUMNS} ${CONTACT_FROM} where ct.user_id = $1 and (ct.name ilike $2 or ct.title ilike $2) limit 10`,
      [uid, like],
    )
    return c.json<SearchResult>({ applications, contacts })
  })

  return r
}
