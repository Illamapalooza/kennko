'use server'

import { revalidatePath } from 'next/cache'
import type { CustomerVoucherView } from '@kennko/core'
import { requireManager, requireOwner, requireStaff } from '@/lib/auth/session'
import { callApiWithCode } from '@/lib/api/call'
import { staffFetch } from '@/lib/api/client'

type Result = { ok: true } | { ok: false; message: string }

export type VoucherForm = {
  name: string
  description: string
  discountKind: 'amount' | 'percent'
  /** Pesos string when kind is 'amount' (e.g. "20"), or percent integer string when 'percent' (e.g. "10"). */
  discountInput: string
  pointsCost: string
  minOrderPesos: string
  isActive: boolean
}

const whole = (s: string, min: number, max: number): number | null => {
  const t = s.trim()
  if (!/^\d+$/.test(t)) return null
  const n = Number(t)
  return n >= min && n <= max ? n : null
}

function parseVoucherForm(form: VoucherForm):
  | { ok: true; body: { name: string; description: string; discountKind: 'amount' | 'percent'; discountValue: number; pointsCost: number; minOrderCentavos: number; isActive: boolean } }
  | { ok: false; message: string } {
  const name = form.name.trim()
  if (!name || name.length > 60) return { ok: false, message: 'Enter a voucher name (1–60 characters).' }
  const description = form.description.trim()
  if (description.length > 200) return { ok: false, message: 'Description must be 200 characters or fewer.' }
  const pointsCost = whole(form.pointsCost, 1, 100_000)
  if (pointsCost === null) return { ok: false, message: 'Order points cost must be a whole number (1–100,000).' }
  const minPesos = form.minOrderPesos.trim() === '' ? 0 : whole(form.minOrderPesos, 0, 100_000)
  if (minPesos === null) return { ok: false, message: 'Minimum order must be a whole peso amount.' }

  let discountValue: number | null
  if (form.discountKind === 'percent') {
    discountValue = whole(form.discountInput, 1, 100)
    if (discountValue === null) return { ok: false, message: 'Percent discount must be 1 to 100.' }
  } else {
    const pesos = whole(form.discountInput, 1, 100_000)
    if (pesos === null) return { ok: false, message: 'Discount amount must be a whole peso amount (₱1+).' }
    discountValue = pesos * 100
  }

  return {
    ok: true,
    body: {
      name,
      description,
      discountKind: form.discountKind,
      discountValue,
      pointsCost,
      minOrderCentavos: minPesos * 100,
      isActive: form.isActive,
    },
  }
}

export async function createVoucherAction(form: VoucherForm): Promise<Result> {
  await requireOwner()
  const parsed = parseVoucherForm(form)
  if (!parsed.ok) return parsed
  const out = await callApiWithCode('/v1/vouchers', 'POST', parsed.body, { forbidden: 'Only the owner can create vouchers.' })
  if (!out.ok) return { ok: false, message: out.message }
  revalidatePath('/admin/vouchers')
  revalidatePath('/admin/customers', 'layout')
  revalidatePath('/account')
  revalidatePath('/order')
  return { ok: true }
}

export async function saveVoucherAction(id: string, form: VoucherForm): Promise<Result> {
  await requireOwner()
  const parsed = parseVoucherForm(form)
  if (!parsed.ok) return parsed
  const out = await callApiWithCode(
    `/v1/vouchers/${encodeURIComponent(id)}`,
    'PATCH',
    parsed.body,
    { forbidden: 'Only the owner can edit vouchers.' },
  )
  if (!out.ok) return { ok: false, message: out.message }
  revalidatePath('/admin/vouchers')
  revalidatePath('/admin/customers', 'layout')
  revalidatePath('/account')
  revalidatePath('/order')
  return { ok: true }
}

export async function lookupVoucherAction(
  code: string,
): Promise<{ ok: true; voucher: CustomerVoucherView } | { ok: false; message: string }> {
  await requireStaff()
  const clean = code.trim().toUpperCase()
  if (!clean) return { ok: false, message: 'Enter a voucher code like KV-7F3K9Q.' }
  try {
    const res = await staffFetch(`/v1/vouchers/code/${encodeURIComponent(clean)}`)
    if (!res.ok) {
      const b = (await res.json().catch(() => null)) as { message?: string } | null
      return { ok: false, message: b?.message ?? 'No voucher found with that code.' }
    }
    const data = (await res.json()) as { voucher: CustomerVoucherView }
    return { ok: true, voucher: data.voucher }
  } catch {
    return { ok: false, message: 'Could not look up that voucher. Try again.' }
  }
}

export async function applyVoucherAction(id: string, note?: string): Promise<Result> {
  await requireStaff()
  const out = await callApiWithCode(
    `/v1/vouchers/redeemed/${encodeURIComponent(id)}/use`,
    'POST',
    note?.trim() ? { note: note.trim() } : {},
  )
  if (!out.ok) return { ok: false, message: out.message }
  revalidatePath('/admin/vouchers')
  revalidatePath('/admin/customers', 'layout')
  revalidatePath('/account')
  revalidatePath('/order')
  return { ok: true }
}

export async function deleteVoucherAction(id: string): Promise<Result> {
  await requireOwner()
  const out = await callApiWithCode(
    `/v1/vouchers/${encodeURIComponent(id)}`,
    'DELETE',
    undefined,
    { forbidden: 'Only the owner can delete vouchers.' },
  )
  if (!out.ok) return { ok: false, message: out.message }
  revalidatePath('/admin/vouchers')
  revalidatePath('/admin/customers', 'layout')
  revalidatePath('/account')
  revalidatePath('/order')
  return { ok: true }
}

export async function disableCustomerVoucherAction(id: string, note?: string): Promise<Result> {
  await requireManager()
  const out = await callApiWithCode(
    `/v1/vouchers/redeemed/${encodeURIComponent(id)}/void`,
    'POST',
    note?.trim() ? { note: note.trim() } : {},
    { forbidden: 'Only managers or owners can disable customer vouchers.' },
  )
  if (!out.ok) return { ok: false, message: out.message }
  revalidatePath('/admin/vouchers')
  revalidatePath('/admin/customers', 'layout')
  revalidatePath('/account')
  revalidatePath('/order')
  return { ok: true }
}

export async function restoreCustomerVoucherAction(id: string): Promise<Result> {
  await requireManager()
  const out = await callApiWithCode(
    `/v1/vouchers/redeemed/${encodeURIComponent(id)}/restore`,
    'POST',
    {},
    { forbidden: 'Only managers or owners can restore customer vouchers.' },
  )
  if (!out.ok) return { ok: false, message: out.message }
  revalidatePath('/admin/vouchers')
  revalidatePath('/admin/customers', 'layout')
  revalidatePath('/account')
  revalidatePath('/order')
  return { ok: true }
}

export async function deleteCustomerVoucherAction(id: string): Promise<Result> {
  await requireOwner()
  const out = await callApiWithCode(
    `/v1/vouchers/redeemed/${encodeURIComponent(id)}`,
    'DELETE',
    undefined,
    { forbidden: 'Only the owner can delete customer vouchers.' },
  )
  if (!out.ok) return { ok: false, message: out.message }
  revalidatePath('/admin/vouchers')
  revalidatePath('/admin/customers', 'layout')
  revalidatePath('/account')
  revalidatePath('/order')
  return { ok: true }
}
