'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'
import { leaveWall } from '@/app/here/actions'

const timeFormat = new Intl.DateTimeFormat('en-PH', {
  timeZone: 'Asia/Manila',
  hour: 'numeric',
  minute: '2-digit',
})

export function WallVisitBanner({ catName, visitEndsAt }: { catName: string; visitEndsAt: string | null }) {
  const router = useRouter()
  const [removed, setRemoved] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [pending, start] = useTransition()

  if (!visitEndsAt || removed) return null
  const endsMs = Date.parse(visitEndsAt)
  if (!Number.isFinite(endsMs) || endsMs <= Date.now()) return null

  const until = timeFormat.format(new Date(endsMs))

  return (
    <div
      className="panel account-card"
      style={{
        marginBottom: 14,
        border: '2px solid #0055FF',
        background: '#f2f6ff',
        display: 'grid',
        gap: 10,
      }}
    >
      <div>
        <strong style={{ color: '#0055FF', fontSize: '0.95rem' }}>
          {catName} is on the Kennko Wall right now
        </strong>
        <p className="account-guest" style={{ margin: '4px 0 0' }}>
          Visiting until {until}.
        </p>
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        <Link className="btn btn-primary" href="/play" style={{ minHeight: 40, padding: '0 14px', fontSize: '0.88rem' }}>
          Open the Arcade
        </Link>
        <button
          type="button"
          className="btn btn-secondary"
          disabled={pending}
          onClick={() => {
            setError(null)
            start(async () => {
              const res = await leaveWall()
              if (!res.ok) {
                setError(res.message)
                return
              }
              setRemoved(true)
              router.refresh()
            })
          }}
          style={{
            minHeight: 40,
            padding: '0 14px',
            fontSize: '0.88rem',
            background: '#ffffff',
            color: '#b3261e',
            border: '1.5px solid #fca5a5',
          }}
        >
          {pending ? 'Removing…' : 'Remove from wall'}
        </button>
      </div>
      {error ? <p className="order-error" role="alert" style={{ margin: 0 }}>{error}</p> : null}
    </div>
  )
}
