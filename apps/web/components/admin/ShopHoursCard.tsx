'use client'

import Link from 'next/link'
import { useState, useTransition } from 'react'
import { CAFE_THEMES, parseCafeTheme, type CafeThemeId } from '@kennko/core'
import { updateShopStatusAction, type ShopStatusState } from '@/app/admin/shop-actions'

export function ShopHoursCard({ initial }: { initial: ShopStatusState }) {
  const [status, setStatus] = useState(initial)
  const [closingDraft, setClosingDraft] = useState(initial.closingTime ?? '23:00')
  const [error, setError] = useState('')
  const [pending, startTransition] = useTransition()
  const activeTheme = parseCafeTheme(status.cafeTheme)

  const apply = (patch: { isOpen?: boolean; closingTime?: string | null; cafeTheme?: CafeThemeId }) => {
    setError('')
    startTransition(async () => {
      const res = await updateShopStatusAction(patch)
      if (!res.ok) {
        setError(res.error)
        return
      }
      setStatus(res.status)
      setClosingDraft(res.status.closingTime ?? '')
    })
  }

  return (
    <section className="admin-card" style={{ marginBottom: 20 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
        <div>
          <h2 style={{ margin: '0 0 4px' }}>Shop status &amp; closing time</h2>
          <p className="report-note" style={{ margin: 0 }}>
            Opens 10:00 AM weekdays · 3:00 PM weekends. Auto-closes at your closing time unless opened manually.
          </p>
        </div>
        <span className={`pill${status.openNow ? ' pill-open' : ''}`}>
          {status.openNow ? 'Kennko Open' : 'Kennko Closed'}
        </span>
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center', marginTop: 14 }}>
        <button
          type="button"
          className={`btn ${status.openNow ? 'btn-danger' : 'btn-primary'}`}
          disabled={pending}
          onClick={() => apply({ isOpen: !status.openNow })}
        >
          {status.openNow ? 'Close Kennko' : 'Open Kennko'}
        </button>

        <label htmlFor="admin-closing-time" style={{ fontWeight: 700, fontSize: '0.9rem', marginLeft: 4 }}>
          Closing time
        </label>
        <input
          id="admin-closing-time"
          type="time"
          className="admin-input"
          value={closingDraft}
          onChange={(e) => setClosingDraft(e.target.value)}
          style={{ width: 'auto', minWidth: 132 }}
        />
        <button
          type="button"
          className="btn btn-secondary"
          disabled={pending || !closingDraft}
          onClick={() => apply({ closingTime: closingDraft })}
        >
          Save closing time
        </button>
        {status.closingTime ? (
          <button
            type="button"
            className="btn btn-secondary"
            disabled={pending}
            onClick={() => apply({ closingTime: null })}
          >
            No auto-close
          </button>
        ) : null}
      </div>

      <div style={{ marginTop: 18, paddingTop: 14, borderTop: '1px solid rgba(13, 27, 61, 0.12)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginBottom: 10 }}>
          <div>
            <h3 style={{ margin: '0 0 2px', fontSize: '1rem' }}>Wall &amp; Live Cafe theme</h3>
            <p className="report-note" style={{ margin: 0 }}>
              Switches the projector wall and online /cafe look for seasonal or trending events.
            </p>
          </div>
          <Link href={`/cafe?theme=${activeTheme}`} className="btn btn-secondary" target="_blank">
            Open Live Cafe
          </Link>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 10 }}>
          {CAFE_THEMES.map((t) => {
            const selected = activeTheme === t.id
            return (
              <div
                key={t.id}
                style={{
                  border: selected ? '2px solid #0055ff' : '1.5px solid rgba(13, 27, 61, 0.18)',
                  borderRadius: 12,
                  padding: '10px 12px',
                  background: selected ? '#f2f7ff' : '#fff',
                  display: 'grid',
                  gap: 8,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                  <strong style={{ fontSize: '0.95rem' }}>{t.name}</strong>
                  <span style={{ display: 'inline-flex', gap: 4 }} aria-hidden="true">
                    {t.swatches.map((hex) => (
                      <span
                        key={hex}
                        style={{
                          width: 12,
                          height: 12,
                          borderRadius: 999,
                          background: hex,
                          border: '1px solid rgba(13, 27, 61, 0.3)',
                        }}
                      />
                    ))}
                  </span>
                </div>
                <p className="report-note" style={{ margin: 0, fontSize: '0.82rem' }}>{t.tagline}</p>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className={`btn ${selected ? 'btn-primary' : 'btn-secondary'}`}
                    disabled={pending || selected}
                    onClick={() => apply({ cafeTheme: t.id })}
                    style={{ padding: '6px 12px', fontSize: '0.84rem' }}
                  >
                    {selected ? 'Active' : 'Activate'}
                  </button>
                  <Link
                    href={`/cafe?theme=${t.id}`}
                    target="_blank"
                    style={{ fontSize: '0.82rem', fontWeight: 700, color: '#0055ff', textDecoration: 'none' }}
                  >
                    Preview
                  </Link>
                </div>
              </div>
            )
          })}
        </div>
      </div>
      {error ? <p className="admin-error" role="alert" style={{ marginTop: 8 }}>{error}</p> : null}
    </section>
  )
}
