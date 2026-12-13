import { NextResponse } from 'next/server'
import { NotSignedInError, userFetch } from '@/lib/api/client'

export const dynamic = 'force-dynamic'

export async function POST() {
  try {
    const res = await userFetch('/v1/me/chat/read', { method: 'POST', timeoutMs: 6000 })
    const body = await res.json().catch(() => ({ ok: res.ok }))
    return NextResponse.json(body, { status: res.status })
  } catch (err) {
    if (err instanceof NotSignedInError) {
      return NextResponse.json({ code: 'UNAUTHENTICATED', message: 'Sign in required.' }, { status: 401 })
    }
    return NextResponse.json({ ok: false }, { status: 503 })
  }
}
