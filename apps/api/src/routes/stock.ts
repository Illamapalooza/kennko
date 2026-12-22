import { Hono, type Context } from 'hono'
import { z } from 'zod'
import { requireDevice, requireStaff, type AppEnv } from '../auth.js'
import type { AppDeps } from '../create-app.js'
import { apiError, invalid } from '../http.js'
import { archiveIngredient, createIngredient, listStock, readSetup, recordTap, undoTap, updateIngredient } from '../stock/service.js'

/** Whole or half packs: nobody counts finer than that. */
const packs = z.number().min(0).max(1000).refine((n) => Number.isInteger(n * 2), 'Use whole or half packs.')
const somePacks = packs.refine((n) => n > 0, 'Must be at least half a pack.')
const ids = z.array(z.uuid()).max(500).refine((a) => new Set(a).size === a.length, 'The same choice is there twice.')

const tapSchema = z
  .object({
    eventId: z.uuid(),
    kind: z.enum(['bought', 'low', 'out', 'count']),
    packs: packs.nullish(),
    staffId: z.uuid().nullish(),
  })
  .refine((t) => (t.kind === 'bought' ? (t.packs ?? 0) > 0 : t.kind !== 'count' || t.packs != null), 'Say how many.')
const undoSchema = z.object({ eventId: z.uuid() })

const formSchema = z
  .object({
    name: z.string().trim().min(1, 'Give it a name.').max(40),
    unit: z.string().trim().min(1, 'Say what it is bought in, like "carton".').max(20),
    drinksPerPack: z.number().min(0.1).max(10_000).nullable(),
    usualPacks: somePacks,
    lowPacks: somePacks,
    onHandPacks: packs.nullable(),
    itemIds: ids,
    useOptionIds: ids,
    skipOptionIds: ids,
  })
  .refine((f) => !f.useOptionIds.some((id) => f.skipOptionIds.includes(id)), 'An add-on cannot both use it and replace it.')

const newItemSchema = z.object({
  name: z.string().trim().min(1, 'Give it a name.').max(40),
  unit: z.string().trim().toLowerCase().min(1, 'Say what it is bought in, like "carton".').max(20),
  packs,
  itemIds: ids,
  drinksPerPack: z.number().min(0.1).max(10_000),
})

const jsonBody = (c: Context<AppEnv>) => c.req.json().catch(() => null)
const firstIssue = (e: z.ZodError) => e.issues[0]?.message ?? 'Check the details.'

function idParam(c: Context<AppEnv>): string {
  const id = z.uuid().safeParse(c.req.param('id'))
  if (!id.success) throw apiError(404, 'NOT_FOUND', 'That is no longer on the stock list.')
  return id.data
}

/** Reading the list and tapping it: the same for a till and for staff on the website. */
function mountTaps(app: Hono<AppEnv>, deps: AppDeps, who: (c: Context<AppEnv>, staffId: string | null) => { staffId: string | null; deviceId: string | null }) {
  app.get('/', async (c) => {
    c.header('cache-control', 'no-store')
    return c.json({ ingredients: await listStock(deps.sql, deps.now()) })
  })

  app.post('/:id/taps', async (c) => {
    const id = idParam(c)
    const parsed = tapSchema.safeParse(await jsonBody(c))
    if (!parsed.success) return invalid(firstIssue(parsed.error))
    const { eventId, kind, packs: n, staffId } = parsed.data
    return c.json({ ingredient: await recordTap(deps.sql, id, { eventId, kind, packs: n ?? null }, who(c, staffId ?? null), deps.now()) })
  })

  app.post('/:id/undo', async (c) => {
    const id = idParam(c)
    const parsed = undoSchema.safeParse(await jsonBody(c))
    if (!parsed.success) return invalid(firstIssue(parsed.error))
    return c.json({ ingredient: await undoTap(deps.sql, id, parsed.data.eventId, deps.now()) })
  })
}

/** Website routes at `/v1/stock`: any staff see and tap the list; only the owner sets it up. */
export function stockRoutes(deps: AppDeps): Hono<AppEnv> {
  const app = new Hono<AppEnv>()
  const owner = requireStaff(deps, 'owner')
  app.use('*', requireStaff(deps))
  mountTaps(app, deps, (c) => ({ staffId: c.get('staff').id, deviceId: null }))

  app.get('/setup', owner, async (c) => {
    c.header('cache-control', 'no-store')
    return c.json(await readSetup(deps.sql, deps.now()))
  })

  app.post('/', owner, async (c) => {
    const parsed = formSchema.safeParse(await jsonBody(c))
    if (!parsed.success) return invalid(firstIssue(parsed.error))
    const { drinksPerPack, onHandPacks } = parsed.data
    if (onHandPacks === null) return invalid('Say how many are there now.')
    if (drinksPerPack === null) return invalid('Guess how many drinks one makes.')
    return c.json({ ingredient: await createIngredient(deps.sql, { ...parsed.data, drinksPerPack }, deps.now()) }, 201)
  })

  app.patch('/:id', owner, async (c) => {
    const id = idParam(c)
    const parsed = formSchema.safeParse(await jsonBody(c))
    if (!parsed.success) return invalid(firstIssue(parsed.error))
    return c.json({ ingredient: await updateIngredient(deps.sql, id, parsed.data, deps.now()) })
  })

  app.delete('/:id', owner, async (c) => {
    await archiveIngredient(deps.sql, idParam(c), deps.now())
    return c.json({ ok: true })
  })

  return app
}

/**
 * Till routes at `/v1/sync/stock`. The till says who is signed in on it. Anyone at the till can add something to the
 * list; changing or removing it stays with the owner on the website.
 */
export function syncStockRoutes(deps: AppDeps): Hono<AppEnv> {
  const app = new Hono<AppEnv>()
  app.use('*', requireDevice(deps))
  mountTaps(app, deps, (c, staffId) => ({ staffId, deviceId: c.get('device').id }))

  app.post('/', async (c) => {
    const parsed = newItemSchema.safeParse(await jsonBody(c))
    if (!parsed.success) return invalid(firstIssue(parsed.error))
    const { packs: there, ...item } = parsed.data
    const ingredient = await createIngredient(
      deps.sql,
      { ...item, usualPacks: there || 1, lowPacks: 1, onHandPacks: there, useOptionIds: [], skipOptionIds: [] },
      deps.now(),
    )
    return c.json({ ingredient }, 201)
  })
  return app
}
