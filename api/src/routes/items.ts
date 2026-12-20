/** Notes and interviews addressed by their own id (create lives under /applications/:id). */
import { Hono } from 'hono'
import type { Interview, Note } from '../contract'
import { type AppEnv, type Deps, requireUser } from '../deps'
import { notFound } from '../errors'
import { InterviewUpdate, NoteUpdate, body, isUuid } from '../validate'
import { setClause } from './applications'

const OWNED = (table: string) =>
  `select x.id from ${table} x join applications a on a.id = x.application_id where x.id = $1 and a.user_id = $2`

export function itemRoutes(deps: Deps) {
  const r = new Hono<AppEnv>()
  const { db } = deps
  r.use('*', requireUser(deps))

  const owned = async (table: 'notes' | 'interviews', id: string | undefined, uid: string, what: string) => {
    if (!isUuid(id)) throw notFound(what)
    const [row] = await db.q(OWNED(table), [id, uid])
    if (!row) throw notFound(what)
    return id
  }

  r.patch('/notes/:id', async (c) => {
    const nid = await owned('notes', c.req.param('id'), c.get('user').id, 'Note')
    const set = setClause(await body(c, NoteUpdate), ['body_md', 'pinned'], 2)
    const [note] = await db.q<Note>(
      `update notes set ${set.sql ? set.sql + ', ' : ''}updated_at = now() where id = $1
       returning id, body_md, pinned, created_at, updated_at`,
      [nid, ...set.values],
    )
    return c.json(note)
  })

  r.delete('/notes/:id', async (c) => {
    const nid = await owned('notes', c.req.param('id'), c.get('user').id, 'Note')
    await db.q('delete from notes where id = $1 returning id', [nid])
    return c.body(null, 204)
  })

  r.patch('/interviews/:id', async (c) => {
    const iid = await owned('interviews', c.req.param('id'), c.get('user').id, 'Interview')
    const fields = ['round', 'title', 'kind', 'starts_at', 'duration_min', 'location', 'status', 'notes']
    const set = setClause(await body(c, InterviewUpdate), fields, 2)
    const cols = 'id, round, title, kind, starts_at, duration_min, location, status, notes'
    const [iv] = set.sql
      ? await db.q<Interview>(`update interviews set ${set.sql} where id = $1 returning ${cols}`, [iid, ...set.values])
      : await db.q<Interview>(`select ${cols} from interviews where id = $1`, [iid])
    return c.json(iv)
  })

  r.delete('/interviews/:id', async (c) => {
    const iid = await owned('interviews', c.req.param('id'), c.get('user').id, 'Interview')
    await db.q('delete from interviews where id = $1 returning id', [iid])
    return c.body(null, 204)
  })

  return r
}
