import { formatPesos } from '@kennko/core'

/** Shown when the menu changed while taking payment. The sale waits until the cashier accepts the new total. */
export function PriceChanged({ from, to, onAccept }: { from: number; to: number; onAccept: () => void }) {
  return (
    <div className="note-amber price-changed" role="alert">
      <span>Menu price changed: was {formatPesos(from)}, now {formatPesos(to)}. Tell the customer before you continue.</span>
      <button type="button" className="btn btn-primary" onClick={onAccept}>Accept {formatPesos(to)}</button>
    </div>
  )
}
