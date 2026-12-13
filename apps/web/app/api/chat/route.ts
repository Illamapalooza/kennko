import { NextResponse } from 'next/server'
import { NotSignedInError, userFetch } from '@/lib/api/client'

export const dynamic = 'force-dynamic'

export async function GET(req: Request) {
  try {
    const url = new URL(req.url)
    const after = url.searchParams.get('after')
    const qs = after ? `?after=${encodeURIComponent(after)}` : ''
    const res = await userFetch(`/v1/me/chat${qs}`, { timeoutMs: 8000 })
    const body = await res.json().catch(() => ({}))
    return NextResponse.json(body, { status: res.status })
  } catch (err) {
    if (err instanceof NotSignedInError) {
      return NextResponse.json({ code: 'UNAUTHENTICATED', message: 'Sign in to chat with our baristas.' }, { status: 401 })
    }
    return NextResponse.json({ code: 'UNAVAILABLE', message: 'Chat is temporarily unavailable.' }, { status: 503 })
  }
}
