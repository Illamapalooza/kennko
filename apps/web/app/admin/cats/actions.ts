'use server'

import { revalidatePath } from 'next/cache'
import { requireStaff } from '@/lib/auth/session'
import { callApi } from '@/lib/api/call'

type Result = { ok: true; removed: number } | { ok: false; message: string }

async function end(path: string): Promise<Result> {
  await requireStaff()
  const out = await callApi(path, 'DELETE', undefined, { forbidden: 'Only Kennko staff can do that.' })
  if (!out.ok) return out
  revalidatePath('/admin/cats')
  const removed = (out.body as { removed?: unknown } | null)?.removed
  return { ok: true, removed: typeof removed === 'number' ? removed : removed === true ? 1 : 0 }
}

/** Any staff: take one cat out of the cafe. Its owner can scan the wall to come back. */
export async function takeCatOut(key: string): Promise<Result> {
  return end(`/v1/checkin/visitors/${encodeURIComponent(key)}`)
}

/** Any staff: clean a cat whose owner ordered at the counter without their card. */
export async function cleanCat(key: string): Promise<Result> {
  await requireStaff()
  const out = await callApi(`/v1/checkin/visitors/${encodeURIComponent(key)}/clean`, 'POST', undefined, { forbidden: 'Only Kennko staff can do that.' })
  if (!out.ok) return out
  revalidatePath('/admin/cats')
  if ((out.body as { cleaned?: unknown } | null)?.cleaned !== true) return { ok: false, message: 'That cat has gone home. Refresh the page.' }
  return { ok: true, removed: 0 }
}

/** Any staff: take every cat out, for closing time. */
export async function takeAllCatsOut(): Promise<Result> {
  return end('/v1/checkin/visitors')
}
