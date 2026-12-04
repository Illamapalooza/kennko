'use server'

import { revalidatePath } from 'next/cache'
import type { CafeThemeId } from '@kennko/core'
import { staffFetch } from '@/lib/api/client'
import { requireStaff } from '@/lib/auth/session'

export type ShopStatusState = {
  isOpen: boolean
  closingTime: string | null
  cafeTheme?: CafeThemeId
  updatedAt: number
  openNow: boolean
}

export async function updateShopStatusAction(patch: {
  isOpen?: boolean
  closingTime?: string | null
  cafeTheme?: CafeThemeId
}): Promise<{ ok: true; status: ShopStatusState } | { ok: false; error: string }> {
  await requireStaff()
  const res = await staffFetch('/v1/shop', {
    method: 'PATCH',
    body: JSON.stringify(patch),
  })
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as { message?: string } | null
    return { ok: false, error: body?.message ?? 'Could not update shop settings.' }
  }
  const status = (await res.json()) as ShopStatusState
  revalidatePath('/admin')
  revalidatePath('/cafe')
  return { ok: true, status }
}
