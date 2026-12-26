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

/** Any staff: take every cat out, for closing time. */
export async function takeAllCatsOut(): Promise<Result> {
  return end('/v1/checkin/visitors')
}
