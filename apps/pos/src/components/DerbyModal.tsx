import { useState } from 'react'
import { WALL_GAMES, wallGameTitle, type WallGameId } from '@kennko/core'
import { api } from '../api.ts'
import { Modal } from './Modal.tsx'

export function DerbyModal({ notify, onClose }: { notify: (msg: string) => void; onClose: () => void }) {
  const [game, setGame] = useState<WallGameId>('tanks')
  const [busy, setBusy] = useState(false)

  const currentLabel = wallGameTitle(game)

  async function send(action: 'open' | 'start' | 'cancel', msg: string) {
    setBusy(true)
    try {
      await api.derbyAction(action, game)
      notify(msg)
      if (action === 'cancel' || action === 'start') onClose()
    } catch {
      notify('Could not reach the Kennko Wall.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal title="Arcade" onClose={onClose}>
      <div className="stack">
        <p className="muted">Pick a game to open on the wall. It starts when the seats are full, or when you tap Start. Computer cats fill in if only one customer has joined.</p>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 8 }}>
          {WALL_GAMES.map((g) => (
            <button
              key={g.id}
              type="button"
              className={game === g.id ? 'btn btn-primary' : 'btn btn-quiet'}
              style={{ flexDirection: 'column', gap: 2, padding: '10px 8px', height: 'auto' }}
              onClick={() => setGame(g.id)}
            >
              <span>{g.title}</span>
            </button>
          ))}
        </div>
        <p className="muted" style={{ fontSize: 13, margin: 0 }}>
          <b>{currentLabel}:</b> {WALL_GAMES.find((g) => g.id === game)?.how}
        </p>
        <button
          type="button"
          className="btn btn-primary"
          disabled={busy}
          onClick={() => void send('open', `${currentLabel} lobby opened on wall — waiting for players!`)}
        >
          1. Open {currentLabel} Lobby
        </button>
        <button
          type="button"
          className="btn btn-primary"
          style={{ background: 'var(--amber)', color: 'var(--ink)' }}
          disabled={busy}
          onClick={() => void send('start', `${currentLabel} starting! 3… 2… 1… GO!`)}
        >
          2. Start Game Now!
        </button>
        <button
          type="button"
          className="btn btn-quiet"
          disabled={busy}
          onClick={() => void send('cancel', 'Arcade closed — back to cafe mode.')}
        >
          Close / Cancel Game
        </button>
      </div>
    </Modal>
  )
}
