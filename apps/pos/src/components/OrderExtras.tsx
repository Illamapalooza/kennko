import { useEffect, useState } from 'react'
import { PAYMENT_LABELS, type PaymentMethod } from '@kennko/core'

const METHODS = Object.keys(PAYMENT_LABELS) as PaymentMethod[]

/** Inline manual note editor for any order (counter or online), regardless of status. */
export function OrderNoteEditor({
  note,
  busy,
  onSave,
}: {
  note: string
  busy: boolean
  onSave: (next: string) => void | Promise<void>
}) {
  const [draft, setDraft] = useState(note)
  useEffect(() => { setDraft(note) }, [note])
  const dirty = draft.trim() !== note.trim()

  return (
    <div className="field no-print">
      <h3><label htmlFor="order-manual-note">Order note</label></h3>
      <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
        <input
          id="order-manual-note"
          className="input grow"
          maxLength={500}
          placeholder="Add a note for this order…"
          value={draft}
          disabled={busy}
          onChange={(e) => setDraft(e.target.value)}
        />
        <button
          type="button"
          className="btn btn-outline"
          disabled={busy || !dirty}
          onClick={() => onSave(draft.trim())}
        >
          Save note
        </button>
      </div>
    </div>
  )
}

/** Inline payment method switcher for any order (counter or online), regardless of status. */
export function PaymentMethodEditor({
  method,
  paymentRef,
  busy,
  onSave,
}: {
  method: PaymentMethod
  paymentRef?: string | null
  busy: boolean
  onSave: (nextMethod: PaymentMethod, nextRef: string | null) => void | Promise<void>
}) {
  const [picked, setPicked] = useState<PaymentMethod>(method)
  const [refDraft, setRefDraft] = useState(paymentRef ?? '')
  useEffect(() => {
    setPicked(method)
    setRefDraft(paymentRef ?? '')
  }, [method, paymentRef])

  const normalizedRef = picked === 'cash' ? null : (refDraft.trim() || null)
  const dirty = picked !== method || (picked !== 'cash' && normalizedRef !== (paymentRef ?? null))

  return (
    <div className="field no-print">
      <h3>Payment method</h3>
      <div className="segmented" role="group" aria-label="Change payment method">
        {METHODS.map((m) => (
          <button
            type="button"
            key={m}
            className={picked === m ? 'on' : ''}
            aria-pressed={picked === m}
            disabled={busy}
            onClick={() => setPicked(m)}
          >
            {PAYMENT_LABELS[m]}
          </button>
        ))}
      </div>
      {picked !== 'cash' ? (
        <input
          className="input"
          style={{ marginTop: '8px' }}
          maxLength={40}
          placeholder={picked === 'bank' ? 'Bank QR / transfer reference (optional)' : 'GCash reference (optional)'}
          value={refDraft}
          disabled={busy}
          onChange={(e) => setRefDraft(e.target.value)}
        />
      ) : null}
      {dirty ? (
        <button
          type="button"
          className="btn btn-outline"
          style={{ marginTop: '8px' }}
          disabled={busy}
          onClick={() => onSave(picked, normalizedRef)}
        >
          Update payment to {PAYMENT_LABELS[picked]}
        </button>
      ) : null}
    </div>
  )
}
