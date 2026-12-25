import { useEffect, useState } from 'react'
import type { WallVisitor } from '@kennko/core'
import { api } from '../api.ts'
import { Modal } from './Modal.tsx'

type CheckinQr = { url: string; modules: string[] }

function QrMatrix({ modules }: { modules: string[] }) {
  const n = modules.length
  if (n === 0) return null
  const quiet = 3
  const size = n + quiet * 2
  const rects: React.JSX.Element[] = []
  for (let r = 0; r < n; r++) {
    const row = modules[r]
    for (let c = 0; c < row.length; c++) {
      if (row[c] === '1') {
        rects.push(<rect key={`${r}-${c}`} x={c + quiet} y={r + quiet} width={1} height={1} fill="#0a0a0a" />)
      }
    }
  }
  return (
    <svg
      viewBox={`0 0 ${size} ${size}`}
      width={280}
      height={280}
      shapeRendering="crispEdges"
      role="img"
      aria-label="Walk your cat in QR code"
      style={{
        display: 'block',
        background: '#ffffff',
        borderRadius: 16,
        border: '2px solid #0f172a',
        boxShadow: '0 6px 20px rgba(0, 85, 255, 0.12)',
      }}
    >
      <rect x={0} y={0} width={size} height={size} fill="#ffffff" />
      {rects}
    </svg>
  )
}

export function WalkCatModal({ onClose }: { onClose: () => void }) {
  const [qr, setQr] = useState<CheckinQr | null>(null)
  const [visitors, setVisitors] = useState<WallVisitor[]>([])
  const [removing, setRemoving] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [clearing, setClearing] = useState<'no' | 'ask' | 'busy'>('no')
  const [notice, setNotice] = useState('')

  useEffect(() => {
    let alive = true
    const load = async () => {
      try {
        const [res, list] = await Promise.all([
          api.checkinQr(),
          api.visitors().catch(() => [] as WallVisitor[]),
        ])
        if (!alive) return
        setQr(res.checkin)
        setVisitors(list)
        setError(res.checkin ? '' : 'Check-in QR is not ready yet. Make sure this till is connected to Kennko and tap Menu → Check now.')
      } catch (err) {
        if (!alive) return
        setError(err instanceof Error ? err.message : 'Could not load check-in QR.')
      } finally {
        if (alive) setLoading(false)
      }
    }
    void load()
    return () => {
      alive = false
    }
  }, [])

  const removeCat = async (key: string) => {
    setRemoving(key)
    setError('')
    setNotice('')
    try {
      await api.removeVisitor(key)
      setVisitors((prev) => prev.filter((v) => v.key !== key))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not remove cat from wall.')
    } finally {
      setRemoving(null)
    }
  }

  const clearCats = async () => {
    setClearing('busy')
    setError('')
    try {
      const { removed } = await api.clearVisitors()
      setVisitors([])
      setNotice(removed === 0 ? 'No cats were in.' : removed === 1 ? '1 cat went home.' : `${removed} cats went home.`)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not take the cats out.')
    } finally {
      setClearing('no')
    }
  }

  return (
    <Modal title="Walk your cat in" onClose={onClose}>
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 14, textAlign: 'center', padding: '4px 0' }}>
        <p style={{ margin: 0, fontWeight: 700, fontSize: 16, color: '#0055FF' }}>
          Scan to walk your cat into Kennko &amp; earn +15 arcade pts!
        </p>
        {loading ? (
          <p className="muted" style={{ margin: '24px 0' }}>Loading QR code…</p>
        ) : qr ? (
          <>
            <QrMatrix modules={qr.modules} />
            <p className="muted" style={{ margin: 0, fontSize: 13 }}>
              {qr.url.replace(/^https?:\/\//, '')}
            </p>
          </>
        ) : (
          <p className="note-amber" role="status" style={{ margin: '12px 0' }}>{error}</p>
        )}

        <div style={{ width: '100%', borderTop: '1px solid #e2e8f0', paddingTop: 12, textAlign: 'left' }}>
          <div style={{ fontWeight: 800, fontSize: 13, textTransform: 'uppercase', letterSpacing: '0.04em', color: '#475569', marginBottom: 8 }}>
            Walked-in cats on the wall ({visitors.length})
          </div>
          {visitors.length === 0 ? (
            <p className="muted" style={{ margin: 0, fontSize: 13 }}>No walked-in cats on the wall right now.</p>
          ) : (
            <div style={{ display: 'grid', gap: 6, maxHeight: 180, overflowY: 'auto' }}>
              {visitors.map((v) => (
                <div
                  key={v.key}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 8,
                    padding: '6px 10px',
                    borderRadius: 10,
                    background: '#f8fafc',
                    border: '1px solid #cbd5e1',
                  }}
                >
                  <span style={{ fontWeight: 700, fontSize: 14 }}>{v.name}</span>
                  <button
                    type="button"
                    className="btn btn-sm"
                    disabled={removing === v.key}
                    onClick={() => void removeCat(v.key)}
                    style={{ background: '#fee2e2', color: '#991b1b', borderColor: '#fca5a5', minHeight: 34, padding: '4px 10px' }}
                  >
                    {removing === v.key ? 'Removing…' : 'Remove'}
                  </button>
                </div>
              ))}
            </div>
          )}
          {qr && error ? <p className="note-amber" role="alert" style={{ margin: '10px 0 0' }}>{error}</p> : null}
          {notice ? <p role="status" style={{ margin: '10px 0 0', fontWeight: 700 }}>{notice}</p> : null}
          {clearing === 'no' ? (
            <button
              type="button"
              className="btn"
              onClick={() => { setNotice(''); setError(''); setClearing('ask') }}
              style={{ width: '100%', marginTop: 10 }}
            >
              Take all cats out
            </button>
          ) : (
            <div role="group" aria-label="Take all cats out" style={{ marginTop: 10, display: 'grid', gap: 8 }}>
              <p style={{ margin: 0, fontWeight: 700 }}>Take every cat out? Customers can scan to come back in.</p>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                <button type="button" className="btn" disabled={clearing === 'busy'} onClick={() => setClearing('no')}>Keep them</button>
                <button
                  type="button"
                  className="btn"
                  disabled={clearing === 'busy'}
                  onClick={() => void clearCats()}
                  style={{ background: '#fee2e2', color: '#991b1b', borderColor: '#fca5a5' }}
                >
                  {clearing === 'busy' ? 'Taking them out…' : 'Take all out'}
                </button>
              </div>
            </div>
          )}
        </div>

        <button type="button" className="btn btn-primary" onClick={onClose} style={{ minWidth: 140 }}>
          Done
        </button>
      </div>
    </Modal>
  )
}
