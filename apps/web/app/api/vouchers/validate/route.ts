import { NextResponse } from 'next/server'
import { publicFetch } from '@/lib/api/client'

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url)
  const raw = (searchParams.get('code') ?? '').trim().toUpperCase()
  if (!/^KV-[A-Z0-9]{6}$/.test(raw)) {
    return NextResponse.json({ message: 'Enter a valid voucher code like KV-XXXXXX.' }, { status: 400 })
  }
  try {
    const res = await publicFetch(`/v1/vouchers/validate/${encodeURIComponent(raw)}`)
    const data = await res.json().catch(() => ({}))
    return NextResponse.json(data, { status: res.status })
  } catch {
    return NextResponse.json({ message: 'Could not verify voucher right now.' }, { status: 503 })
  }
}
