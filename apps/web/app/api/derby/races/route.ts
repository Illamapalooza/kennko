import { NextResponse } from 'next/server'
import { userFetch } from '@/lib/api/client'

export async function POST(request: Request) {
  let body: unknown
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ code: 'MALFORMED', message: 'Invalid JSON' }, { status: 400 })
  }
  try {
    const res = await userFetch('/v1/derby/races/player', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    })
    const data = await res.json().catch(() => null)
    return NextResponse.json(data ?? { ok: res.ok }, { status: res.status })
  } catch {
    return NextResponse.json({ code: 'UNAVAILABLE', message: 'Could not reach API' }, { status: 503 })
  }
}
