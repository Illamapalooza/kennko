import { NextResponse } from 'next/server'
import { NotSignedInError, userFetch } from '@/lib/api/client'

export const dynamic = 'force-dynamic'

export async function POST(req: Request) {
  try {
    const payload = await req.json().catch(() => null)
    const res = await userFetch('/v1/me/chat/messages', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      timeoutMs: 10000,
    })
    const body = await res.json().catch(() => ({}))
    return NextResponse.json(body, { status: res.status })
  } catch (err) {
    if (err instanceof NotSignedInError) {
      return NextResponse.json({ code: 'UNAUTHENTICATED', message: 'Sign in to chat with our baristas.' }, { status: 401 })
    }
    return NextResponse.json({ code: 'UNAVAILABLE', message: 'Could not send message right now.' }, { status: 503 })
  }
}
