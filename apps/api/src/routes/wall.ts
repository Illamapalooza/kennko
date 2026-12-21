import { Hono } from 'hono'
import type { AppDeps } from '../create-app.js'
import { optionalUser, type AppEnv } from '../auth.js'
import { readPublicWall } from '../wall/read.js'

export function wallRoutes(deps: AppDeps): Hono<AppEnv> {
  const app = new Hono<AppEnv>()

  app.get('/', optionalUser(deps), async (c) => {
    const viewerUserId = c.get('userId')
    const snap = await readPublicWall(deps.sql, deps.now(), viewerUserId)
    c.header('Cache-Control', viewerUserId ? 'private, no-store' : 'public, max-age=5')
    return c.json(snap)
  })

  return app
}
