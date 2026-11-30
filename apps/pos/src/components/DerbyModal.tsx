import { useState } from 'react'
import { api } from '../api.ts'

export function DerbyModal({ notify, onClose }: { notify: (msg: string) => void; onClose: () => void }) {
  const [busy, setBusy] = useState(false)

  async function send(action: 'open' | 'start' | 'cancel', msg: string) {
    setBusy(true)
    try {
      await api.derbyAction(action)
      notify(msg)
      if (action === 'cancel' || action === 'start') onClose()
    } catch {
      notify('Could not reach the Kennko Wall.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Cat Derby Controls" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 420 }}>
        <div className="modal-head">
          <h2>Cat Derby</h2>
          <button type="button" className="btn btn-ghost" onClick={onClose}>Close</button>
        </div>
        <p style={{ margin: '0 0 16px', fontSize: 14, opacity: 0.85 }}>
          Open the lobby on the projector wall so checked-in customers can join from their phones. The race auto-starts at 6/6 players, or whenever you tap <strong>Start Race Now</strong>.
        </p>
        <div style={{ display: 'grid', gap: 10 }}>
          <button
            type="button"
            className="btn btn-primary"
            disabled={busy}
            onClick={() => void send('open', 'Cat Derby lobby opened on wall — waiting for racers!')}
          >
            1. Open Lobby on Wall
          </button>
          <button
            type="button"
            className="btn btn-primary"
            style={{ background: '#ffb830', color: '#0d1b3d' }}
            disabled={busy}
            onClick={() => void send('start', 'Cat Derby race starting! 3… 2… 1… GO!')}
          >
            2. Start Race Now!
          </button>
          <button
            type="button"
            className="btn btn-ghost"
            disabled={busy}
            onClick={() => void send('cancel', 'Cat Derby closed — back to cafe mode.')}
          >
            Close / Cancel Derby
          </button>
        </div>
      </div>
    </div>
  )
}
