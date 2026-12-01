import { useState } from 'react'
import { api } from '../api.ts'
import { Modal } from './Modal.tsx'

type ArcadeGame = 'derby' | 'catch' | 'pour'

const GAMES: { id: ArcadeGame; label: string; desc: string }[] = [
  { id: 'derby', label: 'Cat Derby', desc: 'Tap fast + Espresso Boost sprint' },
  { id: 'catch', label: 'Bean Catch', desc: 'Run left/right catching coffee treats' },
  { id: 'pour', label: 'Perfect Pour', desc: 'Hold & release to pour 5 Kennko drinks' },
]

export function DerbyModal({ notify, onClose }: { notify: (msg: string) => void; onClose: () => void }) {
  const [game, setGame] = useState<ArcadeGame>('derby')
  const [busy, setBusy] = useState(false)

  const currentLabel = GAMES.find((g) => g.id === game)?.label ?? 'Cat Derby'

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
    <Modal title="Kennko Wall Arcade" onClose={onClose}>
      <div className="stack">
        <p className="muted">Pick a minigame to open on the projector wall. Waits for players until 6/6 or until you tap Start.</p>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 }}>
          {GAMES.map((g) => (
            <button
              key={g.id}
              type="button"
              className={game === g.id ? 'btn btn-primary' : 'btn btn-quiet'}
              style={{ flexDirection: 'column', gap: 2, padding: '10px 8px', height: 'auto' }}
              onClick={() => setGame(g.id)}
            >
              <span>{g.label}</span>
            </button>
          ))}
        </div>
        <p className="muted" style={{ fontSize: 13, margin: 0 }}>
          <b>{currentLabel}:</b> {GAMES.find((g) => g.id === game)?.desc}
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
