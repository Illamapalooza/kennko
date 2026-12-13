import { NextResponse } from 'next/server'
import { NotSignedInError, staffFetch } from '@/lib/api/client'

export const dynamic = 'force-dynamic'

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await ctx.params
    const res = await staffFetch(`/v1/chat/threads/${encodeURIComponent(id)}/messages`, { timeoutMs: 8000 })
    const body = await res.json().catch(() => ({}))
    return NextResponse.json(body, { status: res.status })
  } catch (err) {
    if (err instanceof NotSignedInError) return NextResponse.json({ code: 'UNAUTHENTICATED' }, { status: 401 })
    return NextResponse.json({ code: 'UNAVAILABLE' }, { status: 503 })
  }
}

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await ctx.params
    const payload = await req.json().catch(() => null)
    const res = await staffFetch(`/v1/chat/threads/${encodeURIComponent(id)}/messages`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      timeoutMs: 10000,
    })
    const body = await res.json().catch(() => ({}))
    return NextResponse.json(body, { status: res.status })
  } catch (err) {
    if (err instanceof NotSignedInError) return NextResponse.json({ code: 'UNAUTHENTICATED' }, { status: 401 })
    return NextResponse.json({ code: 'UNAVAILABLE' }, { status: 503 })
  }
}
