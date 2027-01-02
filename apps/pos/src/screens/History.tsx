import { useCallback, useEffect, useState } from 'react'
import { PAYMENT_LABELS, STATUS_LABELS, formatPesos, iceSummary, type Menu, type OnlineQueueOrder, type Order, type PaymentMethod, type PrepStatus } from '@kennko/core'
import { api, type Bootstrap, type Live } from '../api.ts'
import { AddCustomer } from '../components/AddCustomer.tsx'
import { maskCode, stampButtonLabel, voucherNews } from '../loyaltyText.ts'
import { Modal } from '../components/Modal.tsx'
import { OrderNoteEditor, PaymentMethodEditor } from '../components/OrderExtras.tsx'
import { PinPrompt } from '../components/PinPrompt.tsx'
import { QtyBadge } from '../components/QtyBadge.tsx'
import { Receipt } from '../components/Receipt.tsx'
import { OrderVoucherModal } from '../components/VoucherModal.tsx'

const firstName = (name: string) => name.trim().split(/\s+/)[0]
const time = (ms: number) => new Date(ms).toLocaleTimeString('en-PH', { timeZone: 'Asia/Manila', hour: 'numeric', minute: '2-digit' })

const ONLINE_STATUS_LABELS: Record<PrepStatus, string> = {
  placed: 'Placed',
  preparing: 'Preparing',
  ready: 'Ready',
  out_for_delivery: 'Out for delivery',
  completed: 'Completed',
  cancelled: 'Cancelled',
}

const ONLINE_PILL_CLASS: Record<PrepStatus, string> = {
  placed: 'pill-queued',
  preparing: 'pill-preparing',
  ready: 'pill-serving',
  out_for_delivery: 'pill-serving',
  completed: 'pill-done',
  cancelled: 'pill-voided',
}

type HistoryEntry =
  | { kind: 'counter'; at: number; order: Order }
  | { kind: 'online'; at: number; order: OnlineQueueOrder }

/** Every counter and online order of a day, newest first. Tap one for details, receipt, or void. */
export function History({ boot, menu, live, notify }: { boot: Bootstrap; menu: Menu; live: Live; notify: (message: string) => void }) {
  const [day, setDay] = useState(live.day)
  const [orders, setOrders] = useState<Order[] | null>(null)
  const [onlineOrders, setOnlineOrders] = useState<OnlineQueueOrder[]>([])
  const [open, setOpen] = useState<Order | null>(null)
  const [openOnline, setOpenOnline] = useState<OnlineQueueOrder | null>(null)
  const [voiding, setVoiding] = useState(false)
  const [reason, setReason] = useState('')
  const [askPin, setAskPin] = useState(false)
  const [voidingOnline, setVoidingOnline] = useState(false)
  const [onlineReason, setOnlineReason] = useState('')
  const [askOnlinePin, setAskOnlinePin] = useState(false)
  const [addingCustomer, setAddingCustomer] = useState(false)
  const [addingVoucher, setAddingVoucher] = useState(false)
  const [working, setWorking] = useState(false)

  const load = useCallback(() => {
    Promise.all([
      api.orders(day),
      api.onlineOrders(day).catch(() => [] as OnlineQueueOrder[]),
    ])
      .then(([counter, online]) => {
        setOrders(counter)
        setOnlineOrders(online)
      })
      .catch((err) => notify(err.message))
  }, [day, notify])
  useEffect(load, [load, live.version])

  const closeOrder = () => { setOpen(null); setVoiding(false); setReason(''); setAskPin(false) }
  const closeOnline = () => { setOpenOnline(null); setVoidingOnline(false); setOnlineReason(''); setAskOnlinePin(false) }
  // Cards can change only while the sale's till is still open.
  const editable = (o: Order) => o.status !== 'voided' && live.shift?.id === o.shiftId
  const change = async (work: () => Promise<Order>) => {
    if (working) return
    setWorking(true)
    try { setOpen(await work()); load() } catch (err) { notify(err instanceof Error ? err.message : 'That did not work.') } finally { setWorking(false) }
  }
  const sold = (orders ?? []).filter((o) => o.status !== 'voided')
  const onlineSold = onlineOrders.filter(
    (o) => o.prepStatus !== 'cancelled' && (o.paymentStatus !== 'unpaid' || o.prepStatus === 'completed'),
  )
  const counterSalesCentavos = sold.reduce((sum, o) => sum + o.totalCentavos, 0)
  const onlineSalesCentavos = onlineSold.reduce(
    (sum, o) => sum + (typeof o.totalCentavos === 'number' && Number.isFinite(o.totalCentavos) ? o.totalCentavos : 0),
    0,
  )
  const totalOrdersCount = sold.length + onlineSold.length
  const totalSalesCentavos = counterSalesCentavos + onlineSalesCentavos

  const entries: HistoryEntry[] = [
    ...(orders ?? []).map((order): HistoryEntry => ({ kind: 'counter', at: order.createdAt, order })),
    ...onlineOrders.map((order): HistoryEntry => ({ kind: 'online', at: Date.parse(order.createdAt) || 0, order })),
  ].sort((a, b) => b.at - a.at)

  return (
    <div className="page">
      <header className="page-head">
        <h1>History</h1>
        <input type="date" className="input input-date" value={day} max={live.day} aria-label="Day" onChange={(e) => e.target.value && setDay(e.target.value)} />
        <button type="button" className="btn btn-outline" onClick={() => api.exportCsv(day).catch((err) => notify(err.message))}>Export CSV</button>
      </header>
      <p className="muted">
        {totalOrdersCount} order{totalOrdersCount === 1 ? '' : 's'} · <b>{formatPesos(totalSalesCentavos)}</b> total sales
        {onlineSold.length > 0
          ? ` (Counter: ${sold.length} · ${formatPesos(counterSalesCentavos)} · Online: ${onlineSold.length} · ${formatPesos(onlineSalesCentavos)})`
          : ''}
      </p>

      {orders === null ? <p className="empty">Loading…</p> : entries.length === 0 ? <p className="empty">No orders on this day.</p> : (
        <ul className="rows">
          {entries.map((entry) =>
            entry.kind === 'counter' ? (
              <li key={`c-${entry.order.id}`}>
                <button type="button" className={`row${entry.order.status === 'voided' ? ' row-void' : ''}`} onClick={() => setOpen(entry.order)}>
                  <b className="row-number">#{entry.order.number}</b>
                  <span className="row-main">
                    <span className="row-items">
                      {entry.order.lines.map((l, i) => (
                        <span className="row-item" key={i}>
                          <QtyBadge quantity={l.quantity} compact />
                          <span>{l.name}</span>
                        </span>
                      ))}
                    </span>
                    <small>{time(entry.order.createdAt)}{entry.order.customerName ? ` · ${entry.order.customerName}` : ''} · {PAYMENT_LABELS[entry.order.paymentMethod]}{entry.order.note ? ` · “${entry.order.note}”` : ''}{entry.order.status === 'voided' && entry.order.voidedByName ? ` · Voided by ${firstName(entry.order.voidedByName)}` : ''}</small>
                  </span>
                  <span className={`pill pill-${entry.order.status}`}>{STATUS_LABELS[entry.order.status]}</span>
                  <b className="row-total">{formatPesos(entry.order.totalCentavos)}</b>
                </button>
              </li>
            ) : (
              <li key={`w-${entry.order.id}`}>
                <button type="button" className={`row${entry.order.prepStatus === 'cancelled' ? ' row-void' : ''}`} onClick={() => setOpenOnline(entry.order)}>
                  <b className="row-number">W{entry.order.ticketNumber}</b>
                  <span className="row-main">
                    <span className="row-items">
                      {entry.order.lines.map((l, i) => (
                        <span className="row-item" key={i}>
                          <QtyBadge quantity={l.quantity} compact />
                          <span>{l.name}</span>
                        </span>
                      ))}
                    </span>
                    <small>{time(entry.at)}{entry.order.customerName ? ` · ${entry.order.customerName}` : ''} · Online ({entry.order.fulfilment === 'delivery' ? 'Delivery' : 'Pickup'}) · {PAYMENT_LABELS[entry.order.paymentMethod ?? 'gcash']}{entry.order.paymentStatus === 'unpaid' ? ' (Unpaid)' : ''}{entry.order.staffNote ? ` · “${entry.order.staffNote}”` : ''}</small>
                  </span>
                  <span className={`pill ${ONLINE_PILL_CLASS[entry.order.prepStatus]}`}>{ONLINE_STATUS_LABELS[entry.order.prepStatus]}</span>
                  <b className="row-total">{typeof entry.order.totalCentavos === 'number' ? formatPesos(entry.order.totalCentavos) : 'Online'}</b>
                </button>
              </li>
            ),
          )}
        </ul>
      )}

      {openOnline && !askOnlinePin ? (
        <Modal title={`Online Order W${openOnline.ticketNumber}`} onClose={closeOnline}>
          <div className="stack">
            <p className="muted">
              {openOnline.customerName} · {openOnline.fulfilment === 'delivery' ? 'Delivery' : 'Pickup'} · {ONLINE_STATUS_LABELS[openOnline.prepStatus]} · {PAYMENT_LABELS[openOnline.paymentMethod ?? 'gcash']}
              {openOnline.paymentStatus === 'unpaid' ? ' (Cash on pickup)' : ''}
              {typeof openOnline.totalCentavos === 'number' ? <> · <b>{formatPesos(openOnline.totalCentavos)}</b></> : null}
            </p>
            <ul className="rows">
              {openOnline.lines.map((l, i) => {
                const ice = iceSummary(l.iceLevel, l.iceServe)
                return (
                  <li key={`${l.name}-${i}`} className="row" style={{ cursor: 'default' }}>
                    <span className="row-main">
                      <span><QtyBadge quantity={l.quantity} /><b>{l.name}</b> ({l.size})</span>
                      {l.options.length > 0 ? <small>{l.options.join(', ')}</small> : null}
                      {ice ? <small>{ice}</small> : null}
                      {l.note ? <small>“{l.note}”</small> : null}
                    </span>
                  </li>
                )
              })}
            </ul>
            {openOnline.delivery ? (
              <p className="muted">
                <b>Delivery:</b> {openOnline.delivery.address}, {openOnline.delivery.barangay} · {openOnline.delivery.phone}
              </p>
            ) : null}
            {openOnline.customerNote ? (
              <p className="muted"><b>Customer note:</b> {openOnline.customerNote}</p>
            ) : null}

            {!voidingOnline ? (
              <>
                <OrderNoteEditor
                  note={openOnline.staffNote ?? ''}
                  busy={working}
                  onSave={async (note) => {
                    setWorking(true)
                    try {
                      const updated = await api.setOnlineNote(openOnline.id, note)
                      setOpenOnline(updated)
                      load()
                      notify(note ? `Note saved on W${openOnline.ticketNumber}.` : `Note cleared on W${openOnline.ticketNumber}.`)
                    } catch (err) {
                      notify(err instanceof Error ? err.message : 'Could not save note.')
                    } finally {
                      setWorking(false)
                    }
                  }}
                />
                <PaymentMethodEditor
                  method={(openOnline.paymentMethod ?? 'gcash') as PaymentMethod}
                  busy={working}
                  onSave={async (method, ref) => {
                    setWorking(true)
                    try {
                      const updated = await api.setOnlinePaymentMethod(openOnline.id, method, ref)
                      setOpenOnline(updated)
                      load()
                      notify(`Order W${openOnline.ticketNumber} payment set to ${PAYMENT_LABELS[method]}.`)
                    } catch (err) {
                      notify(err instanceof Error ? err.message : 'Could not change payment method.')
                    } finally {
                      setWorking(false)
                    }
                  }}
                />
              </>
            ) : null}

            {voidingOnline ? (
              <div className="field no-print">
                <h3><label htmlFor="online-void-reason">Why is it being voided?</label></h3>
                <input id="online-void-reason" className="input" value={onlineReason} maxLength={120} placeholder="Wrong drink, customer cancelled…" autoFocus onChange={(e) => setOnlineReason(e.target.value)} />
                <div className="foot-row">
                  <button type="button" className="btn btn-quiet grow" onClick={() => setVoidingOnline(false)}>Keep the order</button>
                  <button
                    type="button"
                    className="btn btn-danger grow"
                    disabled={!onlineReason.trim() || working}
                    onClick={async () => {
                      if (boot.pinMode === 'off') {
                        setWorking(true)
                        try {
                          await api.voidOnline(openOnline.id, onlineReason.trim(), '')
                          notify(`Online order W${openOnline.ticketNumber} was voided.`)
                          closeOnline()
                          load()
                        } catch (err) {
                          notify(err instanceof Error ? err.message : 'Could not void order.')
                        } finally {
                          setWorking(false)
                        }
                      } else {
                        setAskOnlinePin(true)
                      }
                    }}
                  >
                    Void order
                  </button>
                </div>
              </div>
            ) : (
              <div className="foot-row no-print">
                {openOnline.card === 'stamp' ? (
                  <button
                    type="button"
                    className="btn btn-amber"
                    disabled={working}
                    onClick={async () => {
                      setWorking(true)
                      try {
                        const updated = await api.stampOnline(openOnline.id)
                        setOpenOnline(updated)
                        load()
                        notify(`Stamped card for W${openOnline.ticketNumber}.`)
                      } catch (err) {
                        notify(err instanceof Error ? err.message : 'Could not stamp card.')
                      } finally {
                        setWorking(false)
                      }
                    }}
                  >
                    Stamp card
                  </button>
                ) : openOnline.card === 'stamped' ? (
                  <span className="pill pill-done">Stamped</span>
                ) : null}
                {openOnline.prepStatus !== 'cancelled' ? (
                  <button type="button" className="btn btn-ghost-danger" onClick={() => setVoidingOnline(true)}>Void</button>
                ) : null}
                <button type="button" className="btn btn-primary grow" onClick={closeOnline}>Close</button>
              </div>
            )}
          </div>
        </Modal>
      ) : null}
      {openOnline && askOnlinePin ? (
        <PinPrompt
          title="Manager PIN"
          hint={`Voiding online order W${openOnline.ticketNumber}${typeof openOnline.totalCentavos === 'number' ? ` (${formatPesos(openOnline.totalCentavos)})` : ''} cancels it and notifies the customer.`}
          onClose={() => setAskOnlinePin(false)}
          onSubmit={async (pin) => {
            await api.voidOnline(openOnline.id, onlineReason.trim(), pin)
            notify(`Online order W${openOnline.ticketNumber} was voided.`)
            closeOnline()
            load()
          }}
        />
      ) : null}

      {open && !askPin ? (
        <Modal title={`Order #${open.number}`} onClose={closeOrder}>
          {open.status === 'voided' && open.voidedByName ? <p className="muted no-print">Voided by {firstName(open.voidedByName)}</p> : null}
          <Receipt order={open} shop={boot.shop} />
          {!voiding ? (
            <div className="stack no-print" style={{ marginTop: '12px' }}>
              <OrderNoteEditor
                note={open.note ?? ''}
                busy={working}
                onSave={(note) => change(async () => {
                  const updated = await api.setOrderNote(open.id, note)
                  notify(note ? `Note saved on #${open.number}.` : `Note cleared on #${open.number}.`)
                  return updated
                })}
              />
              <PaymentMethodEditor
                method={open.paymentMethod}
                paymentRef={open.paymentRef}
                busy={working}
                onSave={(method, ref) => change(async () => {
                  const updated = await api.setOrderPaymentMethod(open.id, method, ref)
                  notify(`Order #${open.number} payment set to ${PAYMENT_LABELS[method]}.`)
                  return updated
                })}
              />
            </div>
          ) : null}
          {voiding ? (
            <div className="field no-print">
              <h3><label htmlFor="void-reason">Why is it being voided?</label></h3>
              <input id="void-reason" className="input" value={reason} maxLength={120} placeholder="Wrong drink, customer left…" autoFocus onChange={(e) => setReason(e.target.value)} />
              <div className="foot-row">
                <button type="button" className="btn btn-quiet grow" onClick={() => setVoiding(false)}>Keep the order</button>
                <button type="button" className="btn btn-danger grow" disabled={!reason.trim()} onClick={() => setAskPin(true)}>Void order</button>
              </div>
            </div>
          ) : (
            <div className="foot-row no-print">
              {open.customerCode ? (
                <>
                  <span className="pill pill-card">Card {maskCode(open.customerCode)}</span>
                  <button
                    type="button"
                    className="btn btn-amber"
                    disabled={working}
                    onClick={async () => {
                      setWorking(true)
                      try {
                        const res = await api.awardCustomerBonus(open.customerCode!, 'social_share')
                        notify(res.alreadyAwarded ? 'Story/post bonus already awarded today.' : `+${res.awarded} pts awarded for Kennko story/post!`)
                      } catch (err) {
                        notify(err instanceof Error ? err.message : 'Could not award story bonus.')
                      } finally {
                        setWorking(false)
                      }
                    }}
                  >
                    +1 pt Story
                  </button>
                </>
              ) : null}
              {editable(open) && !open.customerCode ? <button type="button" className="btn btn-quiet" onClick={() => setAddingCustomer(true)}>Add customer</button> : null}
              {editable(open) && open.customerCode && !open.freeDrink ? <button type="button" className="btn btn-quiet" disabled={working} onClick={() => change(() => api.unlinkCustomer(open.id))}>Remove customer</button> : null}
              {editable(open) && stampButtonLabel(open) === 'Stamp card' ? <button type="button" className="btn btn-amber" disabled={working} onClick={() => change(async () => {
                const stamped = await api.stampOrder(open.id)
                if (stamped.status !== 'voided') {
                  api.orderVouchers(stamped.id).then(({ vouchers }) => { const news = voucherNews(vouchers); if (news) notify(news) }).catch(() => { /* the Voucher button still works */ })
                }
                return stamped
              })}>Stamp card</button> : null}
              {open.status !== 'voided' ? <button type="button" className="btn btn-quiet" disabled={working} onClick={() => setAddingVoucher(true)}>Voucher</button> : null}
              {stampButtonLabel(open) === 'Stamped' ? <span className="pill pill-done">Stamped</span> : null}
              {open.status === 'done' && open.type === 'dine_in' ? (
                <button
                  type="button"
                  className="btn btn-quiet"
                  disabled={working}
                  onClick={() => change(async () => {
                    const updated = await api.removeFromWall(open.id)
                    notify(`Removed order #${open.number} cat from the cafe wall.`)
                    return updated
                  })}
                >
                  Remove cat from cafe
                </button>
              ) : null}
              {open.status !== 'voided' ? <button type="button" className="btn btn-ghost-danger" onClick={() => setVoiding(true)}>Void</button> : null}
              <button type="button" className="btn btn-outline grow" onClick={() => window.print()}>Print</button>
              <button type="button" className="btn btn-primary grow" onClick={closeOrder}>Close</button>
            </div>
          )}
        </Modal>
      ) : null}
      {open && addingCustomer ? (
        <AddCustomer
          onClose={() => setAddingCustomer(false)}
          onConfirm={async (found) => { const saved = await api.linkCustomer(open.id, found.code); setOpen(saved); setAddingCustomer(false); load() }}
        />
      ) : null}
      {open && addingVoucher ? (
        <OrderVoucherModal
          menu={menu}
          order={open}
          openShift={editable(open)}
          onDone={(saved, recordOnly) => {
            setOpen(saved)
            setAddingVoucher(false)
            notify(recordOnly ? `Voucher marked used on #${saved.number} (total unchanged).` : `Voucher applied to #${saved.number}.`)
            load()
          }}
          onClose={() => setAddingVoucher(false)}
        />
      ) : null}
      {open && askPin ? (
        <PinPrompt
          title="Manager PIN"
          hint={`Voiding order #${open.number} takes ${formatPesos(open.totalCentavos)} out of sales.`}
          onClose={() => setAskPin(false)}
          onSubmit={async (pin) => {
            await api.voidOrder(open.id, reason, pin)
            notify(`Order #${open.number} was voided.`)
            closeOrder()
            load()
          }}
        />
      ) : null}
    </div>
  )
}
