'use server'

import { headers } from 'next/headers'
import { redirect } from 'next/navigation'
import { revalidatePath } from 'next/cache'
import { getServerClient } from '@/lib/supabase/server'
import { validateCredentials } from './validate'

export type LoginState = { error: string | null }
export type ResetState = { error: string | null; sent: boolean }

export async function signIn(
  _prevState: LoginState,
  formData: FormData,
): Promise<LoginState> {
  const email = String(formData.get('email') ?? '').trim()
  const password = String(formData.get('password') ?? '')

  const invalid = validateCredentials(email, password)
  if (invalid) return { error: invalid }

  const db = await getServerClient()
  const { error } = await db.auth.signInWithPassword({ email, password })

  // Deliberately vague: a distinct "no such account" message would let anyone
  // enumerate which addresses are staff.
  if (error) return { error: 'Those details did not match. Try again.' }

  redirect('/admin')
}

export async function requestPasswordLink(
  _prevState: ResetState,
  formData: FormData,
): Promise<ResetState> {
  const email = String(formData.get('email') ?? '').trim()
  if (!email || !email.includes('@')) {
    return { error: 'Enter a valid email address.', sent: false }
  }

  const h = await headers()
  const host = h.get('x-forwarded-host') ?? h.get('host')
  const proto = h.get('x-forwarded-proto') ?? 'https'
  const origin = host ? `${proto}://${host}` : (process.env.NEXT_PUBLIC_SITE_URL ?? 'https://kennko.vercel.app').replace(/\/+$/, '')

  const db = await getServerClient()
  await db.auth.resetPasswordForEmail(email, {
    redirectTo: `${origin}/auth/callback?next=/admin/password`,
  })

  // Always report success to avoid leaking which addresses are registered staff.
  return { error: null, sent: true }
}

export async function signOut() {
  const db = await getServerClient()
  await db.auth.signOut()
  revalidatePath('/admin', 'layout')
  redirect('/admin/login')
}
