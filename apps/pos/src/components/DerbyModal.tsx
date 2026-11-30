import { useState } from 'react'
import { api } from '../api.ts'
import { Modal } from './Modal.tsx'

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
    <Modal title="Cat Derby" onClose={onClose}>
      <div className="stack">
        <p className="muted">
          Open the lobby on the projector wall so checked-in customers can join from their phones. The race auto-starts
          at 6/6 players, or whenever you tap <b>Start Race Now</b>.
        </p>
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
          style={{ background: 'var(--amber)', color: 'var(--ink)' }}
          disabled={busy}
          onClick={() => void send('start', 'Cat Derby race starting! 3… 2… 1… GO!')}
        >
          2. Start Race Now!
        </button>
        <button
          type="button"
          className="btn btn-quiet"
          disabled={busy}
          onClick={() => void send('cancel', 'Cat Derby closed — back to cafe mode.')}
        >
          Close / Cancel Derby
        </button>
      </div>
    </Modal>
  )
}
