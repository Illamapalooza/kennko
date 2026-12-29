import { useEffect, useState } from 'react'
import { planOrderVoucher, sizeTag, upsizableLines, type Menu, type Order, type PaymentMethod, type TillVoucher } from '@kennko/core'
import { api } from '../api.ts'
import { voucherLabel, voucherOutcome } from '../loyaltyText.ts'
import { Modal } from './Modal.tsx'

type Props = {
  menu: Menu
  title: string
  order: Pick<Order, 'lines' | 'discountCentavos' | 'totalCentavos' | 'customerCode'>
  /** How the order was paid, or null when it is not paid yet. */
  paid: PaymentMethod | null
  /** The vouchers of the customer on the order, with a note when they could not be read. */
  load: () => Promise<{ vouchers: TillVoucher[]; note: string | null }>
  /** Throw to show a message and stay open. */
  onApply: (voucher: TillVoucher, lineIndex: number | null) => Promise<void>
  onClose: () => void
}

/** Puts a voucher on an order that is already rung up: the customer's own, or one typed by its code. */
export function VoucherModal({ menu, title, order, paid, load, onApply, onClose }: Props) {
  const [vouchers, setVouchers] = useState<TillVoucher[] | null>(null)
  const [note, setNote] = useState('')
  const [picked, setPicked] = useState<TillVoucher | null>(null)
  const [line, setLine] = useState<number | null>(null)
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    let gone = false
    load()
      .then((found) => { if (!gone) { setVouchers(found.vouchers); setNote(found.note ?? ''); if (found.vouchers.length === 1) setPicked(found.vouchers[0]!) } })
      .catch((err: unknown) => { if (!gone) { setVouchers([]); setNote(err instanceof Error ? err.message : 'Could not read the vouchers.') } })
    return () => { gone = true }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const pick = (voucher: TillVoucher) => { setPicked(voucher); setLine(null); setError('') }

  const find = async () => {
    setBusy(true)
    setError('')
    try {
      const { voucher } = await api.lookupVoucher(code.trim().toUpperCase())
      setVouchers((list) => [...(list ?? []).filter((v) => v.id !== voucher.id), voucher])
      setCode('')
      pick(voucher)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not verify that voucher.')
    } finally { setBusy(false) }
  }

  const choices = picked?.discountKind === 'free_upsize' ? upsizableLines(menu, order.lines) : []
  const result = picked ? planOrderVoucher(menu, order, picked, line) : null
  const choosing = choices.length > 1

  const apply = async () => {
    if (!picked || !result?.ok || busy) return
    setBusy(true)
    setError('')
    try { await onApply(picked, line) } catch (err) { setError(err instanceof Error ? err.message : 'The voucher was not applied.'); setBusy(false) }
  }

  return (
    <Modal title={title} onClose={() => { if (!busy) onClose() }}>
      <div className="stack">
        {vouchers === null ? <p className="muted" role="status">Looking for vouchers…</p> : null}
        {vouchers?.length === 0 ? (
          <p className="muted" role="status">
            {note || (order.customerCode ? 'This card has no voucher to use. The 5th stamp gives a free upsize.' : 'No Kennko card on this order. Type the code on the voucher.')}
          </p>
        ) : note ? <p className="muted" role="status">{note}</p> : null}
        {(vouchers ?? []).map((v) => (
          <button type="button" key={v.id} className={`btn btn-block btn-outline${picked?.id === v.id ? ' on' : ''}`} aria-pressed={picked?.id === v.id} disabled={busy} onClick={() => pick(v)}>
            {voucherLabel(v)}
          </button>
        ))}
        {choosing ? (
          <div className="walking-cats" role="group" aria-label="Drink to upsize">
            <small className="muted">Which drink?</small>
            <div className="walking-cat-chips">
              {choices.map((i) => (
                <button type="button" key={i} className={`chip${line === i ? ' on' : ''}`} aria-pressed={line === i} disabled={busy} onClick={() => { setLine(i); setError('') }}>
                  {order.lines[i]!.name} {sizeTag(order.lines[i]!.size)}
                </button>
              ))}
            </div>
          </div>
        ) : null}
        {result?.ok ? <p className="voucher-outcome" role="status"><b>{voucherOutcome(result.plan, paid)}</b></p>
          : result && !(choosing && line === null) ? <p className="error" role="alert">{result.message}</p> : null}
        <div className="voucher-code">
          <input
            className="input"
            aria-label="Voucher code"
            placeholder="Or type a code: KV-XXXXXX"
            maxLength={9}
            value={code}
            onChange={(e) => { setCode(e.target.value.toUpperCase()); setError('') }}
          />
          <button type="button" className="btn btn-quiet" disabled={busy || !code.trim()} onClick={find}>Find</button>
        </div>
        {error ? <p className="error" role="alert">{error}</p> : null}
        <div className="foot-row">
          <button type="button" className="btn btn-quiet" disabled={busy} onClick={onClose}>Cancel</button>
          <button type="button" className="btn btn-primary grow" disabled={busy || !result?.ok} onClick={apply}>{busy ? 'One moment…' : 'Apply voucher'}</button>
        </div>
      </div>
    </Modal>
  )
}

/** The voucher window for a sale that is already paid, wherever it is opened from. */
export function OrderVoucherModal({ menu, order, onDone, onClose }: { menu: Menu; order: Order; onDone: (saved: Order) => void; onClose: () => void }) {
  return (
    <VoucherModal
      menu={menu}
      title={`Voucher for #${order.number}`}
      order={order}
      paid={order.paymentMethod}
      load={() => api.orderVouchers(order.id)}
      onApply={async (voucher, lineIndex) => onDone(await api.applyOrderVoucher(order.id, voucher, lineIndex))}
      onClose={onClose}
    />
  )
}
