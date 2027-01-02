import { useState } from 'react'
import { PAYMENT_LABELS, formatPesos, quickCash, type Menu, type Order, type PaymentMethod } from '@kennko/core'
import { customerLine, maskCode, stampButtonLabel, voucherNews } from '../loyaltyText.ts'
import { PinPrompt } from '../components/PinPrompt.tsx'
import { api, driftedTotal, type Bootstrap } from '../api.ts'
import { playCatSound } from '../chime.ts'
import type { Cart, CartCustomer } from '../App.tsx'
import { Keypad } from '../components/Keypad.tsx'
import { Modal } from '../components/Modal.tsx'
import { PriceChanged } from '../components/PriceChanged.tsx'
import { Receipt } from '../components/Receipt.tsx'
import { OrderVoucherModal } from '../components/VoucherModal.tsx'
import { CatToon } from '@kennko/cats'

type Props = {
  boot: Bootstrap
  menu: Menu
  cart: Cart
  totalCentavos: number
  /** The sale is saved; the cart can be cleared. The dialog stays up to show the number and change. */
  onPaid: () => void
  onClose: () => void
  notify: (message: string) => void
}

export function Pay({ boot, menu, cart, totalCentavos: liveTotal, onPaid, onClose, notify }: Props) {
  const [method, setMethod] = useState<PaymentMethod>('cash')
  const [entry, setEntry] = useState('') // pesos as typed, e.g. "200" or "150.5"
  const [ref, setRef] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [order, setOrder] = useState<Order | null>(null)
  const [showReceipt, setShowReceipt] = useState(false)
  const [askPin, setAskPin] = useState(false)
  const [stamping, setStamping] = useState(false)
  const [addingVoucher, setAddingVoucher] = useState(false)
  // The cart is cleared once the sale is saved; the done screen still needs to know the card's state.
  const [card, setCard] = useState<CartCustomer | null>(null)
  // The total the cashier has agreed to. A menu update while this is open asks again instead of changing it quietly.
  const [agreed, setAgreed] = useState(liveTotal)
  const [refusedAt, setRefusedAt] = useState<number | null>(null)
  const totalCentavos = refusedAt ?? liveTotal
  const changed = totalCentavos !== agreed
  const freeIndex = cart.lines.findIndex((l) => l.reward)

  const tendered = entry === '' ? null : Math.round(Number(entry) * 100)
  const enough = method !== 'cash' || (tendered !== null && tendered >= totalCentavos)
  const change = tendered !== null && tendered >= totalCentavos ? tendered - totalCentavos : null

  const press = (key: string) => {
    setError('')
    setEntry((prev) => {
      if (key === '.') return prev.includes('.') ? prev : `${prev || '0'}.`
      const next = prev === '0' ? key : prev + key
      const [whole, cents = ''] = next.split('.')
      return whole.length > 6 || cents.length > 2 ? prev : next
    })
  }

  const save = async (managerPin?: string) => {
    const sale = {
      lines: cart.lines.map(({ key: _key, ...line }) => line),
      type: cart.type,
      customerName: cart.customerName,
      discount: cart.discount,
      payment: method === 'cash' ? { method, tenderedCentavos: tendered } : { method, ref },
      // A free drink is claimed online with a manager's PIN; a plain card is just linked to the sale.
      ...(freeIndex >= 0 && cart.customer ? { reward: { lineIndex: freeIndex, code: cart.customer.code }, managerPin } : {}),
      ...(freeIndex < 0 && cart.customer ? { customerCode: cart.customer.code } : {}),
      ...(cart.catLook ? { catLook: cart.catLook } : {}),
      ...(cart.visitorKey ? { visitorKey: cart.visitorKey } : {}),
      ...(cart.type === 'dine_in' && cart.tableNumber ? { tableNumber: cart.tableNumber } : {}),
      expectedTotalCentavos: agreed,
      // Belongs to the cart, so closing and reopening this window after a lost answer still saves one sale.
      checkoutKey: cart.checkoutKey,
      ...(cart.voucher ? { voucherId: cart.voucher.id } : {}),
    }
    const saved = await api.createOrder(sale)
    setCard(cart.customer)
    setOrder(saved)
    playCatSound('join')
    onPaid()
  }

  /** True when the sale was refused for a price change, which the screen then asks about. */
  const askedAgain = (err: unknown): boolean => {
    const next = driftedTotal(err)
    if (next === null) return false
    setRefusedAt(next)
    setAskPin(false)
    return true
  }

  const confirm = async () => {
    if (!enough || busy || changed) return
    if (freeIndex >= 0) return setAskPin(true)
    setBusy(true)
    setError('')
    try {
      await save()
    } catch (err) {
      if (!askedAgain(err)) setError(err instanceof Error ? err.message : 'The sale was not saved. Try again.')
    } finally {
      setBusy(false)
    }
  }

  const stamp = async () => {
    if (!order || stamping) return
    setStamping(true)
    try {
      const stamped = await api.stampOrder(order.id)
      setOrder(stamped)
      if (stamped.status !== 'voided') {
        api.orderVouchers(stamped.id).then(({ vouchers }) => { const news = voucherNews(vouchers); if (news) notify(news) }).catch(() => { /* the Voucher button still works */ })
      }
    } catch (err) { notify(err instanceof Error ? err.message : 'The stamp was not saved.') } finally { setStamping(false) }
  }

  if (order) {
    return (
      <Modal title={showReceipt ? `Receipt #${order.number}` : 'Paid'} onClose={onClose}>
        {showReceipt ? (
          <>
            <Receipt order={order} shop={boot.shop} />
            <div className="foot-row no-print">
              <button type="button" className="btn btn-outline grow" onClick={() => window.print()}>Print</button>
              <button type="button" className="btn btn-primary grow" onClick={onClose}>New order</button>
            </div>
          </>
        ) : (
          <div className="paid">
            <CatToon coat="tuxedo" pose="wave" className="paid-cat" />
            <p className="paid-label">Order number</p>
            <p className="paid-number">#{order.number}</p>
            {order.customerName ? <p className="paid-name">{order.customerName}</p> : null}
            {order.changeCentavos !== null ? (
              <div className={`paid-change${order.changeCentavos > 0 ? ' due' : ''}`}>
                <span>Change</span>
                <b>{formatPesos(order.changeCentavos)}</b>
              </div>
            ) : (
              <div className="paid-change"><span>{PAYMENT_LABELS[order.paymentMethod]}</span><b>{formatPesos(order.totalCentavos)}</b></div>
            )}
            {order.customerCode ? (
              <div className="paid-card">
                <span>Card {maskCode(order.customerCode)}</span>
                {card?.info?.stampMode === 'paper' ? <b>{customerLine(card.info)}</b> : stampButtonLabel(order) === 'Stamp card' ? (
                  <button type="button" className="btn btn-amber" disabled={stamping} onClick={stamp}>{stamping ? 'Stamping…' : 'Stamp card'}</button>
                ) : stampButtonLabel(order) === 'Stamped' ? <b className="stamped">Stamped</b> : order.freeDrink ? <b>Free drink used</b> : null}
                {order.status !== 'voided' ? <button type="button" className="btn btn-quiet" disabled={stamping} onClick={() => setAddingVoucher(true)}>Voucher</button> : null}
              </div>
            ) : null}
            {order.discountCentavos > 0 && order.discountLabel ? <p className="muted">{order.discountLabel}: −{formatPesos(order.discountCentavos)}</p> : null}
            <div className="foot-row">
              <button type="button" className="btn btn-outline grow" onClick={() => setShowReceipt(true)}>Receipt</button>
              <button type="button" className="btn btn-primary grow" onClick={onClose} autoFocus>New order</button>
            </div>
          </div>
        )}
        {addingVoucher ? (
          <OrderVoucherModal
            menu={menu}
            order={order}
            onDone={(saved, recordOnly) => {
              setOrder(saved)
              setAddingVoucher(false)
              notify(recordOnly ? 'Voucher marked used (total unchanged).' : 'Voucher applied.')
            }}
            onClose={() => setAddingVoucher(false)}
          />
        ) : null}
      </Modal>
    )
  }

  return (
    <Modal title="Payment" onClose={() => { if (!busy) onClose() }} size="wide">
      <div className="pay">
        <div className="pay-left">
          <p className="pay-label">Total due</p>
          <p className="pay-total">{formatPesos(totalCentavos)}</p>
          {changed ? <PriceChanged from={agreed} to={totalCentavos} onAccept={() => { setAgreed(totalCentavos); setEntry('') }} /> : null}
          <div className="segmented" role="group" aria-label="Payment method">
            {(Object.keys(PAYMENT_LABELS) as PaymentMethod[]).map((m) => (
              <button type="button" key={m} className={method === m ? 'on' : ''} aria-pressed={method === m} onClick={() => { setMethod(m); setError('') }}>
                {PAYMENT_LABELS[m]}
              </button>
            ))}
          </div>
          {method === 'cash' ? (
            <>
              <div className="pay-readout">
                <div><span>Cash received</span><b>{tendered === null ? '—' : formatPesos(tendered)}</b></div>
                <div className={change !== null && change > 0 ? 'due' : ''}><span>Change</span><b>{change === null ? '—' : formatPesos(change)}</b></div>
              </div>
              <div className="quick">
                {quickCash(totalCentavos).map((amount, i) => (
                  <button type="button" key={amount} className="chip" onClick={() => { setEntry(String(amount / 100)); setError('') }}>
                    {i === 0 ? 'Exact' : formatPesos(amount)}
                  </button>
                ))}
              </div>
            </>
          ) : (
            <div className="field">
              <h3><label htmlFor="payment-ref">{method === 'bank' ? 'Bank QR / transfer reference (optional)' : 'GCash reference (optional)'}</label></h3>
              <input id="payment-ref" className="input" inputMode="text" maxLength={40} placeholder="Last digits of the reference number" value={ref} onChange={(e) => setRef(e.target.value)} />
              <p className="muted">
                {method === 'bank'
                  ? "Check the customer's bank transfer confirmation before you confirm."
                  : "Check the customer's GCash confirmation before you confirm."}
              </p>
            </div>
          )}
          {freeIndex >= 0 ? <p className="muted">Free drink: needs the internet and a manager PIN.</p> : null}
          <p className="error" role="alert">{error}</p>
        </div>
        <div className="pay-right">
          {method === 'cash' ? <Keypad extra="." onKey={press} onBackspace={() => setEntry((p) => p.slice(0, -1))} /> : null}
          <button type="button" className="btn btn-primary btn-big btn-block" disabled={!enough || busy || changed} onClick={confirm}>
            {busy ? 'Saving…' : changed ? 'Accept new total' : method === 'cash' && !enough ? 'Enter cash received' : 'Confirm payment'}
          </button>
        </div>
      </div>
      {askPin ? (
        <PinPrompt
          title="Manager PIN"
          hint="A manager approves the free drink. It needs the internet."
          onClose={() => setAskPin(false)}
          onSubmit={async (pin) => {
            try { await save(pin); setAskPin(false) } catch (err) { if (!askedAgain(err)) throw err }
          }}
        />
      ) : null}
    </Modal>
  )
}
