import { Hono } from 'hono'
import { z } from 'zod'
import { requireDevice, requireStaff, requireUser, type AppEnv } from '../auth.js'
import type { AppDeps } from '../create-app.js'
import {
  getCustomerChat,
  getStaffThreadMessages,
  listStaffThreads,
  markCustomerRead,
  sendCustomerMessage,
  sendStaffMessage,
  setBarBusy,
  setThreadStatus,
} from '../chat/service.js'
import { invalid } from '../http.js'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const messageBodySchema = z.object({
  body: z.string().trim().min(1).max(500),
})
const staffMessageSchema = z.object({
  body: z.string().trim().min(1).max(500),
  senderName: z.string().trim().min(1).max(40).optional(),
})
const statusSchema = z.object({
  status: z.enum(['open', 'resolved']),
})
const busySchema = z.object({
  barBusy: z.boolean(),
})

const jsonBody = async (c: { req: { json(): Promise<unknown> } }) => c.req.json().catch(() => null)

function parseThreadId(raw: string): string {
  if (!UUID.test(raw)) throw invalid('Invalid thread ID')
  return raw
}

function parseStatusFilter(raw: string | undefined): 'open' | 'resolved' | 'all' {
  if (raw === 'resolved' || raw === 'all') return raw
  return 'open'
}

/** Customer routes mounted at `/v1/me/chat` — strictly authenticated users only. */
export function customerChatRoutes(deps: AppDeps): Hono<AppEnv> {
  const app = new Hono<AppEnv>()
  app.use('*', requireUser(deps))

  app.get('/', async (c) => {
    const userId = c.get('userId')!
    const after = c.req.query('after')
    const data = await getCustomerChat(deps.sql, userId, deps.now(), after)
    return c.json(data)
  })

  app.post('/messages', async (c) => {
    const userId = c.get('userId')!
    const parsed = messageBodySchema.safeParse(await jsonBody(c))
    if (!parsed.success) throw invalid('Message must be between 1 and 500 characters')
    const out = await sendCustomerMessage(deps.sql, deps.authAdmin, userId, parsed.data.body, deps.now())
    return c.json(out, 201)
  })

  app.post('/read', async (c) => {
    const userId = c.get('userId')!
    await markCustomerRead(deps.sql, userId, deps.now())
    return c.json({ ok: true })
  })

  return app
}

function mountStaffHandlers(app: Hono<AppEnv>, deps: AppDeps, mode: 'staff' | 'device') {
  app.get('/threads', async (c) => {
    const status = parseStatusFilter(c.req.query('status'))
    return c.json(await listStaffThreads(deps.sql, status, deps.now()))
  })

  app.get('/threads/:id/messages', async (c) => {
    const id = parseThreadId(c.req.param('id'))
    return c.json(await getStaffThreadMessages(deps.sql, id, deps.now()))
  })

  app.post('/threads/:id/messages', async (c) => {
    const id = parseThreadId(c.req.param('id'))
    const parsed = staffMessageSchema.safeParse(await jsonBody(c))
    if (!parsed.success) throw invalid('Message must be between 1 and 500 characters')
    const staffId = mode === 'staff' ? c.get('staff')?.id ?? null : null
    const out = await sendStaffMessage(
      deps.sql,
      id,
      { body: parsed.data.body, senderName: parsed.data.senderName, staffId },
      deps.now(),
    )
    return c.json(out, 201)
  })

  app.post('/threads/:id/status', async (c) => {
    const id = parseThreadId(c.req.param('id'))
    const parsed = statusSchema.safeParse(await jsonBody(c))
    if (!parsed.success) throw invalid('Status must be open or resolved')
    return c.json(await setThreadStatus(deps.sql, id, parsed.data.status, deps.now()))
  })

  app.post('/busy', async (c) => {
    const parsed = busySchema.safeParse(await jsonBody(c))
    if (!parsed.success) throw invalid('barBusy must be a boolean')
    return c.json(await setBarBusy(deps.sql, parsed.data.barBusy, deps.now()))
  })
}

/** Admin/staff routes mounted at `/v1/chat`. */
export function staffChatRoutes(deps: AppDeps): Hono<AppEnv> {
  const app = new Hono<AppEnv>()
  app.use('*', requireStaff(deps))
  mountStaffHandlers(app, deps, 'staff')
  return app
}

/** POS device routes mounted at `/v1/sync/chat`. */
export function syncChatRoutes(deps: AppDeps): Hono<AppEnv> {
  const app = new Hono<AppEnv>()
  app.use('*', requireDevice(deps))
  mountStaffHandlers(app, deps, 'device')
  return app
}
