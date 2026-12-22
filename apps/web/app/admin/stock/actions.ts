'use server'

import { revalidatePath } from 'next/cache'
import type { StockEventKind } from '@kennko/core'
import { requireOwner, requireStaff } from '@/lib/auth/session'
import { callApiWithCode } from '@/lib/api/call'
import { parseStockForm, type StockFormFields } from './form'

type Result = { ok: true } | { ok: false; message: string; code?: string | null }

async function send(path: string, method: 'POST' | 'PATCH' | 'DELETE', body?: unknown): Promise<Result> {
  const out = await callApiWithCode(path, method, body, {
    forbidden: 'Only the owner can change the stock setup.',
    notFound: 'That is no longer on the stock list. Refresh the page.',
  })
  // Also after a failure: it may have been saved, and the page should show what is true.
  revalidatePath('/admin/stock')
  if (!out.ok) return { ok: false, message: out.message, code: out.code }
  return { ok: true }
}

const at = (id: string) => `/v1/stock/${encodeURIComponent(id)}`

/** `eventId` is made by the page, so the same tap sent again after a lost answer counts once. */
export async function tapStock(id: string, eventId: string, kind: StockEventKind, packs: number | null): Promise<Result> {
  await requireStaff()
  return send(`${at(id)}/taps`, 'POST', { eventId, kind, packs })
}

export async function undoStock(id: string, eventId: string): Promise<Result> {
  await requireStaff()
  return send(`${at(id)}/undo`, 'POST', { eventId })
}

export async function saveIngredient(id: string | null, form: StockFormFields): Promise<Result> {
  await requireOwner()
  const parsed = parseStockForm(form, id === null)
  if (!parsed.ok) return parsed
  return id === null ? send('/v1/stock', 'POST', parsed.body) : send(at(id), 'PATCH', parsed.body)
}

export async function removeIngredient(id: string): Promise<Result> {
  await requireOwner()
  return send(at(id), 'DELETE')
}
