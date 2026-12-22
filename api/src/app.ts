import { Hono } from 'hono'
import { cors } from 'hono/cors'
import type { Deps } from './deps'
import { ApiError } from './errors'
import { applicationRoutes } from './routes/applications'
import { authRoutes } from './routes/auth'
import { finderRoutes } from './routes/finder'
import { itemRoutes } from './routes/items'
import { jobRoutes } from './routes/jobs'
import { miscRoutes } from './routes/misc'
import { taskRoutes } from './routes/tasks'

export function createApp(deps: Deps) {
  const app = new Hono()

  app.use(
    '*',
    cors({
      origin: (origin) => (deps.settings.corsOrigins.includes(origin) ? origin : null),
      allowMethods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowHeaders: ['authorization', 'content-type'],
      maxAge: 86400,
    }),
  )

  app.get('/api/health', async (c) => {
    const [row] = await deps.db.q<{ db: string }>('select current_database() as db')
    return c.json({ ok: true, db: row?.db })
  })

  app.route('/api/auth', authRoutes(deps))
  app.route('/api/applications', applicationRoutes(deps))
  app.route('/api', itemRoutes(deps))
  app.route('/api', taskRoutes(deps))
  app.route('/api', finderRoutes(deps))
  app.route('/api', jobRoutes(deps))
  app.route('/api', miscRoutes(deps))

  app.notFound((c) => c.json({ detail: 'Not found' }, 404))
  app.onError((err, c) => {
    if (err instanceof ApiError) return c.json({ detail: err.message }, err.status)
    console.error(err)
    return c.json({ detail: 'Something went wrong on the server' }, 500)
  })
  return app
}
