import { NextResponse } from 'next/server'
import { NotSignedInError, staffFetch } from '@/lib/api/client'

export const dynamic = 'force-dynamic'

export async function GET(req: Request) {
  try {
    const url = new URL(req.url)
    const status = url.searchParams.get('status') || 'open'
    const res = await staffFetch(`/v1/chat/threads?status=${encodeURIComponent(status)}`, { timeoutMs: 8000 })
    const body = await res.json().catch(() => ({}))
    return NextResponse.json(body, { status: res.status })
  } catch (err) {
    if (err instanceof NotSignedInError) return NextResponse.json({ code: 'UNAUTHENTICATED' }, { status: 401 })
    return NextResponse.json({ code: 'UNAVAILABLE' }, { status: 503 })
  }
}
