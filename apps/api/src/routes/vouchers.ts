import { Hono } from 'hono'
import { z } from 'zod'
import { requireDevice, requireStaff, type AppEnv } from '../auth.js'
import type { AppDeps } from '../create-app.js'
import { apiError, invalid } from '../http.js'
import {
  activeVouchers,
  allVouchers,
  applyCustomerVoucher,
  createVoucher,
  deleteCustomerVoucher,
  deleteVoucher,
  disableCustomerVoucher,
  lookupVoucherByCode,
  patchVoucher,
  recentRedeemedVouchers,
  restoreCustomerVoucher,
} from '../loyalty/vouchers.js'
import { repackCards } from '../loyalty/cards.js'
import { lockCustomer } from '../loyalty/customers.js'
import { hit } from '../rate-limit.js'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const createSchema = z
  .object({
    name: z.string().trim().min(1).max(60),
    description: z.string().trim().max(200).optional().default(''),
    discountKind: z.enum(['amount', 'percent']),
    discountValue: z.number().int().min(1),
    pointsCost: z.number().int().min(1).max(100_000),
    minOrderCentavos: z.number().int().min(0).max(10_000_000).optional().default(0),
    isActive: z.boolean().optional(),
    sortOrder: z.number().int().min(0).max(10_000).optional(),
  })
  .refine(
    (v) => (v.discountKind === 'percent' ? v.discountValue <= 100 : v.discountValue <= 10_000_000),
    'Percent discounts must be 1–100%.',
  )

const patchSchema = z
  .object({
    name: z.string().trim().min(1).max(60).optional(),
    description: z.string().trim().max(200).optional(),
    discountKind: z.enum(['amount', 'percent']).optional(),
    discountValue: z.number().int().min(1).optional(),
    pointsCost: z.number().int().min(1).max(100_000).optional(),
    minOrderCentavos: z.number().int().min(0).max(10_000_000).optional(),
    isActive: z.boolean().optional(),
    sortOrder: z.number().int().min(0).max(10_000).optional(),
  })
  .refine((b) => Object.values(b).some((v) => v !== undefined), 'Send at least one field to update.')

const useSchema = z.object({
  note: z.string().trim().max(200).optional(),
})

export function voucherRoutes(deps: AppDeps): Hono<AppEnv> {
  const app = new Hono<AppEnv>()

  app.get('/', async (c) => {
    c.header('cache-control', 'no-store')
    return c.json({ vouchers: await activeVouchers(deps.sql) })
  })

  app.get('/all', requireStaff(deps), async (c) => {
    const [vouchers, redeemed] = await Promise.all([
      allVouchers(deps.sql),
      recentRedeemedVouchers(deps.sql),
    ])
    c.header('cache-control', 'no-store')
    return c.json({ vouchers, redeemed })
  })

  app.post('/', requireStaff(deps, 'owner'), async (c) => {
    const parsed = createSchema.safeParse(await c.req.json().catch(() => null))
    if (!parsed.success) return invalid(parsed.error.issues[0]?.message ?? 'Invalid voucher fields.')
    const voucher = await createVoucher(deps.sql, parsed.data, deps.now())
    c.header('cache-control', 'no-store')
    return c.json({ voucher }, 201)
  })

  app.patch('/:id', requireStaff(deps, 'owner'), async (c) => {
    const id = c.req.param('id')
    if (!UUID.test(id)) throw apiError(404, 'NOT_FOUND', 'Voucher not found.')
    const parsed = patchSchema.safeParse(await c.req.json().catch(() => null))
    if (!parsed.success) return invalid(parsed.error.issues[0]?.message ?? 'Invalid voucher update.')
    const out = await patchVoucher(deps.sql, id, parsed.data, deps.now())
    if ('ok' in out) throw apiError(out.status, out.code, out.message)
    c.header('cache-control', 'no-store')
    return c.json({ voucher: out })
  })

  app.delete('/:id', requireStaff(deps, 'owner'), async (c) => {
    const id = c.req.param('id')
    if (!UUID.test(id)) throw apiError(404, 'NOT_FOUND', 'Voucher not found.')
    const out = await deleteVoucher(deps.sql, id)
    if (!out.ok) throw apiError(out.status, out.code, out.message)
    c.header('cache-control', 'no-store')
    return c.json({ ok: true })
  })

  app.get('/code/:code', requireStaff(deps), async (c) => {
    const found = await lookupVoucherByCode(deps.sql, c.req.param('code'))
    if (!found) throw apiError(404, 'NOT_FOUND', 'No voucher with that code.')
    c.header('cache-control', 'no-store')
    return c.json({ voucher: found })
  })

  app.post('/redeemed/:id/use', requireStaff(deps), async (c) => {
    const id = c.req.param('id')
    if (!UUID.test(id)) throw apiError(404, 'NOT_FOUND', 'Voucher not found.')
    const parsed = useSchema.safeParse(await c.req.json().catch(() => ({})))
    const note = parsed.success ? (parsed.data.note ?? null) : null
    const out = await applyCustomerVoucher(deps.sql, id, c.get('staff').id, note, deps.now())
    if ('ok' in out) throw apiError(out.status, out.code, out.message)
    c.header('cache-control', 'no-store')
    return c.json({ voucher: out })
  })

  app.post('/redeemed/:id/void', requireStaff(deps, 'manager'), async (c) => {
    const id = c.req.param('id')
    if (!UUID.test(id)) throw apiError(404, 'NOT_FOUND', 'Voucher not found.')
    const parsed = useSchema.safeParse(await c.req.json().catch(() => ({})))
    const note = parsed.success ? (parsed.data.note ?? null) : null
    const out = await disableCustomerVoucher(deps.sql, id, c.get('staff').id, note, deps.now())
    if ('ok' in out) throw apiError(out.status, out.code, out.message)
    c.header('cache-control', 'no-store')
    return c.json({ voucher: out })
  })

  app.post('/redeemed/:id/restore', requireStaff(deps, 'manager'), async (c) => {
    const id = c.req.param('id')
    if (!UUID.test(id)) throw apiError(404, 'NOT_FOUND', 'Voucher not found.')
    const now = deps.now()
    const out = await restoreCustomerVoucher(deps.sql, id)
    if (!out.ok) throw apiError(out.status, out.code, out.message)
    if (out.unclaimedCardCustomerId) {
      await deps.sql.begin(async (tx) => {
        if (await lockCustomer(tx, out.unclaimedCardCustomerId!)) {
          await repackCards(tx, out.unclaimedCardCustomerId!, now)
        }
      })
    }
    c.header('cache-control', 'no-store')
    return c.json({ voucher: out.voucher })
  })

  app.delete('/redeemed/:id', requireStaff(deps, 'owner'), async (c) => {
    const id = c.req.param('id')
    if (!UUID.test(id)) throw apiError(404, 'NOT_FOUND', 'Voucher not found.')
    const out = await deleteCustomerVoucher(deps.sql, id)
    if (!out.ok) throw apiError(out.status, out.code, out.message)
    c.header('cache-control', 'no-store')
    return c.json({ ok: true })
  })

  // Public / checkout voucher code check (returns minimal TillVoucher fields, rate-limited).
  app.get('/validate/:code', async (c) => {
    const ip = c.req.header('x-forwarded-for')?.split(',')[0]?.trim() || 'anon'
    if (!(await hit(deps.sql, `vcheck:${ip}`, 30, deps.now()))) {
      throw apiError(429, 'RATE_LIMITED', 'Too many voucher checks. Please wait a minute.')
    }
    const found = await lookupVoucherByCode(deps.sql, c.req.param('code'))
    if (!found) throw apiError(404, 'NOT_FOUND', 'No voucher with that code.')
    if (found.status === 'used') throw apiError(409, 'ALREADY_USED', 'This voucher has already been used.')
    if (found.status === 'voided') throw apiError(409, 'VOIDED', 'This voucher is no longer valid.')
    c.header('cache-control', 'no-store')
    return c.json({
      voucher: {
        id: found.id,
        code: found.code,
        name: found.name,
        discountKind: found.discountKind,
        discountValue: found.discountValue,
        minOrderCentavos: found.minOrderCentavos,
        ...(found.stampMilestone ? { stampMilestone: found.stampMilestone } : {}),
      },
    })
  })

  // POS device routes: look up a voucher code and mark it used when a counter order is charged.
  app.get('/pos/code/:code', requireDevice(deps), async (c) => {
    const found = await lookupVoucherByCode(deps.sql, c.req.param('code'))
    if (!found) throw apiError(404, 'NOT_FOUND', 'No voucher with that code.')
    if (found.status === 'used') throw apiError(409, 'ALREADY_USED', 'This voucher has already been used.')
    if (found.status === 'voided') throw apiError(409, 'VOIDED', 'This voucher was voided.')
    c.header('cache-control', 'no-store')
    return c.json({
      voucher: {
        id: found.id,
        code: found.code,
        name: found.name,
        discountKind: found.discountKind,
        discountValue: found.discountValue,
        minOrderCentavos: found.minOrderCentavos,
        ...(found.stampMilestone ? { stampMilestone: found.stampMilestone } : {}),
      },
    })
  })

  app.post('/pos/:id/use', requireDevice(deps), async (c) => {
    const id = c.req.param('id')
    if (!UUID.test(id)) throw apiError(404, 'NOT_FOUND', 'Voucher not found.')
    const raw = (await c.req.json().catch(() => ({}))) as { staffId?: unknown; note?: unknown; useKey?: unknown } | null
    const staffId = typeof raw?.staffId === 'string' && UUID.test(raw.staffId) ? raw.staffId : null
    const note = typeof raw?.note === 'string' && raw.note.trim() ? raw.note.trim().slice(0, 200) : 'Applied on POS'
    const useKey = typeof raw?.useKey === 'string' && UUID.test(raw.useKey) ? raw.useKey : null
    const out = await applyCustomerVoucher(deps.sql, id, staffId, note, deps.now(), null, useKey)
    if ('ok' in out) throw apiError(out.status, out.code, out.message)
    c.header('cache-control', 'no-store')
    return c.json({ voucher: out })
  })

  return app
}
