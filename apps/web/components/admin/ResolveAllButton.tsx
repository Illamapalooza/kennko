'use client'

import { useState, useTransition } from 'react'
import { resolveAllAttention } from '@/app/admin/attention/actions'

export function ResolveAllButton({ count }: { count: number }) {
  const [confirming, setConfirming] = useState(false)
  const [note, setNote] = useState('Reviewed and resolved')
  const [error, setError] = useState<string | null>(null)
  const [pending, start] = useTransition()

  if (count <= 0) return null

  const submit = () => {
    setError(null)
    start(async () => {
      const res = await resolveAllAttention(note)
      if (!res.ok) {
        setError(res.message)
        return
      }
      setConfirming(false)
    })
  }

  if (!confirming) {
    return (
      <div style={{ margin: '12px 0' }}>
        <button
          type="button"
          className="btn-secondary"
          onClick={() => setConfirming(true)}
        >
          Resolve all ({count})
        </button>
      </div>
    )
  }

  return (
    <div className="section-card" style={{ margin: '12px 0', display: 'grid', gap: 10 }}>
      <p style={{ margin: 0 }}>
        <strong>Resolve all {count} open {count === 1 ? 'record' : 'records'}?</strong>{' '}
        This marks all open till records and flagged orders as resolved. Open shifts and stamp checks stay untouched.
      </p>
      <label style={{ display: 'grid', gap: 4 }}>
        <span className="report-note">Note (recorded on till records)</span>
        <input
          type="text"
          value={note}
          maxLength={200}
          disabled={pending}
          onChange={(e) => setNote(e.target.value)}
        />
      </label>
      {error ? (
        <p className="admin-error" role="alert" style={{ margin: 0 }}>
          {error}
        </p>
      ) : null}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button type="button" className="btn-primary" disabled={pending} onClick={submit}>
          {pending ? 'Resolving…' : `Confirm resolve all (${count})`}
        </button>
        <button
          type="button"
          className="btn-secondary"
          disabled={pending}
          onClick={() => {
            setConfirming(false)
            setError(null)
          }}
        >
          Cancel
        </button>
      </div>
    </div>
  )
}
