import { useEffect, useState } from 'react'
import { ORDER_TYPE_LABELS, PAYMENT_LABELS, formatPesos, iceLabel, quickCash, sameLook, sizeTag, type Menu, type OnlineQueueLine, type OnlineQueueOrder, type Order, type OrderStatus, type PaymentMethod, type PendingPaymentOrder, type WallVisitor } from '@kennko/core'
import { api, driftedTotal, type Bootstrap, type Live, type StandbyOrder } from '../api.ts'
import { AddCustomer } from '../components/AddCustomer.tsx'
import { Modal } from '../components/Modal.tsx'
import { OrderNoteEditor, PaymentMethodEditor } from '../components/OrderExtras.tsx'
import { PinPrompt } from '../components/PinPrompt.tsx'
import { PriceChanged } from '../components/PriceChanged.tsx'
import { QtyBadge } from '../components/QtyBadge.tsx'
import { OrderVoucherModal, VoucherModal } from '../components/VoucherModal.tsx'
import { boardStampLabel, canTakeVoucher, maskCode, onlineCardLabel, voucherNews } from '../loyaltyText.ts'
import { deliveryText, onlineAction, onlineColumn, onlineStage, onlineWhen } from '../onlineText.ts'
import { playCatSound, type PosSound } from '../chime.ts'

const COUNTER_ADVANCE_SOUND: Partial<Record<OrderStatus, PosSound>> = {
  queued: 'preparing',
  preparing: 'serving',
  serving: 'done',
}

function onlineAdvanceSound(prepStatus: OnlineQueueOrder['prepStatus']): PosSound | null {
  if (prepStatus === 'placed') return 'preparing'
  if (prepStatus === 'preparing') return 'serving'
  if (prepStatus === 'ready' || prepStatus === 'out_for_delivery') return 'done'
  return null
}

const COLUMNS: { status: OrderStatus; title: string; action: string }[] = [
  { status: 'queued', title: 'Queued', action: 'Start' },
  { status: 'preparing', title: 'Preparing', action: 'Ready' },
  { status: 'serving', title: 'Serving', action: 'Done' },
]

const VOID_REASONS = ['Wrong drink', 'Customer left', 'Duplicate order']

const TABLE_LABELS: Record<number, string> = {
  1: 'In 1',
  2: 'In 2',
  3: 'In 3',
  4: 'Out 1',
  5: 'Out 2',
  6: 'Out 3',
  7: 'Out 4',
}

const tableLabel = (tableNumber?: number | null) =>
  (tableNumber && TABLE_LABELS[tableNumber]) || 'Seated'

const waited = (createdAt: number, now: number) => {
  const minutes = Math.max(0, Math.floor((now - createdAt) / 60000))
  return minutes < 1 ? 'just now' : `${minutes} min`
}

const clockTime = (ms: number) =>
  new Date(ms).toLocaleTimeString('en-PH', { hour: 'numeric', minute: '2-digit' })

type Card = { kind: 'c'; at: number; order: Order } | { kind: 'w'; at: number; order: OnlineQueueOrder }
type SelectedOrder = { kind: 'c'; id: number } | { kind: 'w'; id: string }

const onlineLineExtras = (line: OnlineQueueLine) =>
  [...line.options, iceLabel(line.iceLevel, line.iceServe), line.note].filter(Boolean).join(', ')

const shouldIgnoreCardClick = (target: EventTarget | null) =>
  target instanceof Element && Boolean(target.closest('button, a, input, select, textarea'))

/** The barista's queue. One big button per card moves it along; tap a card for details, cat assignment, or voiding. */
export function Orders({
  boot,
  menu,
  live,
  online = true,
  notify,
  onAddStandbyItems,
}: {
  boot: Bootstrap
  menu: Menu
  live: Live
  online?: boolean
  notify: (message: string) => void
  onAddStandbyItems?: (item: StandbyOrder) => void
}) {
  const [now, setNow] = useState(Date.now())
  const [busy, setBusy] = useState<string | null>(null)
  const [selected, setSelected] = useState<SelectedOrder | null>(null)
  const [voidStep, setVoidStep] = useState<'none' | 'reason' | 'confirm' | 'pin'>('none')
  const [voidReason, setVoidReason] = useState('')
  const [visitors, setVisitors] = useState<WallVisitor[]>([])
  const [payingStandby, setPayingStandby] = useState<StandbyOrder | null>(null)
  const [standbyMethod, setStandbyMethod] = useState<PaymentMethod>('cash')
  const [standbyTendered, setStandbyTendered] = useState('')
  const [standbyRef, setStandbyRef] = useState('')
  // What the till says is due now; it differs from the parked total when prices changed since.
  const [standbyDue, setStandbyDue] = useState(0)
  const [standbyAgreed, setStandbyAgreed] = useState(0)
  /** The order whose card is being scanned so it can be stamped. */
  const [carding, setCarding] = useState<number | null>(null)
  const [vouchering, setVouchering] = useState<number | null>(null)
  const [voucheringStandby, setVoucheringStandby] = useState<number | null>(null)
  const [confirmCancelStandby, setConfirmCancelStandby] = useState<number | null>(null)

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 20000)
    return () => clearInterval(timer)
  }, [])

  useEffect(() => {
    let gone = false
    api.visitors().then((v) => { if (!gone) setVisitors(v) }).catch(() => { /* ignore */ })
    return () => { gone = true }
  }, [live.sync.lastSyncAt, live.version])

  const act = async (id: string, work: () => Promise<unknown>) => {
    if (busy !== null) return
    setBusy(id)
    try { await work() } catch (err) { notify(err instanceof Error ? err.message : 'That did not work.') } finally { setBusy(null) }
  }

  /** Tells staff when the card they just stamped has something to use, the 4th/9th stamp's voucher above all. */
  const afterStamp = (order: Order) => {
    if (order.status === 'voided') return
    api.orderVouchers(order.id).then(({ vouchers }) => { const news = voucherNews(vouchers); if (news) notify(news) }).catch(() => { /* the Voucher button still works */ })
  }

  /** Stamps the order's card. With no card on it yet, the scanner opens first. */
  const stamp = (order: Order) => {
    if (!order.customerCode) return setCarding(order.id)
    void act(`c:${order.id}`, async () => afterStamp(await api.stampOrder(order.id)))
  }

  const closeDetail = () => {
    setSelected(null)
    setVoidStep('none')
    setVoidReason('')
  }

  const selectedCounter = selected?.kind === 'c' ? live.active.find((o) => o.id === selected.id) ?? null : null
  const cardingOrder = live.active.find((o) => o.id === carding) ?? null
  const voucheringOrder = live.active.find((o) => o.id === vouchering) ?? null
  const selectedOnline = selected?.kind === 'w' ? (live.online ?? []).find((o) => o.id === selected.id) ?? null : null
  const pending = live.pendingPayments ?? []
  const seated = live.seated ?? []
  const standby = live.standby ?? []
  const standbyForVoucher = standby.find((s) => s.id === voucheringStandby) ?? null

  const openStandbyPay = (item: StandbyOrder) => {
    setPayingStandby(item)
    setStandbyDue(item.totalCentavos)
    setStandbyAgreed(item.totalCentavos)
    setStandbyMethod('cash')
    setStandbyTendered(String(item.totalCentavos / 100))
    setStandbyRef('')
  }

  return (
    <div className="orders-view">
      {standby.length > 0 ? (
        <section className="seated-bar" aria-label="Standby unpaid orders" style={{ borderColor: '#f59e0b', background: '#fffbeb' }}>
          <div className="seated-head">
            <b>Standby (Unpaid · POS only)</b>
            <span className="pill pill-amber">{standby.length}</span>
          </div>
          <div className="seated-list" style={{ alignItems: 'stretch' }}>
            {standby.map((item) => {
              const key = `sb:${item.id}`
              const label = item.customerName || ORDER_TYPE_LABELS[item.type]
              return (
                <div className="seated-chip" key={key} style={{ flexWrap: 'wrap', gap: 8, padding: '8px 10px' }}>
                  <span className={`pill ${item.served ? 'pill-open' : 'pill-amber'}`}>
                    {item.served ? 'Served · Unpaid' : 'Standby'}
                  </span>
                  {item.tableNumber ? <span className="pill">{tableLabel(item.tableNumber)}</span> : null}
                  <b>{label}</b>
                  <span className="row-items" style={{ fontSize: '0.88rem', fontWeight: 700 }}>
                    {item.lines.map((l, i) => (
                      <span className="row-item" key={i}>
                        <QtyBadge quantity={l.quantity} compact />
                        <span>{l.name}{sizeTag(l.size) ? ` (${sizeTag(l.size)})` : ''}</span>
                      </span>
                    ))}
                  </span>
                  <b>{formatPesos(item.totalCentavos)}</b>
                  <small className="muted">{waited(item.createdAt, now)}</small>
                  {onAddStandbyItems ? (
                    <button
                      type="button"
                      className="btn btn-quiet"
                      disabled={busy === key}
                      onClick={() => onAddStandbyItems(item)}
                    >
                      + Add items
                    </button>
                  ) : null}
                  <button
                    type="button"
                    className="btn btn-quiet"
                    disabled={busy === key}
                    onClick={() => act(key, async () => {
                      await api.setStandbyServed(item.id, !item.served)
                      notify(item.served ? 'Marked standby not yet served.' : 'Marked standby served (waiting for payment).')
                    })}
                  >
                    {item.served ? 'Served ✓' : 'Mark served'}
                  </button>
                  {item.voucherId ? (
                    <button
                      type="button"
                      className="btn btn-quiet"
                      disabled={busy === key}
                      onClick={() => act(key, async () => {
                        const next = await api.setStandbyVoucher(item.id, null)
                        notify(`Voucher taken off. The total is ${formatPesos(next.totalCentavos)}.`)
                      })}
                    >
                      Remove voucher
                    </button>
                  ) : item.discountCentavos === 0 ? (
                    <button type="button" className="btn btn-quiet" disabled={busy === key} onClick={() => setVoucheringStandby(item.id)}>
                      Voucher
                    </button>
                  ) : null}
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={busy === key}
                    onClick={() => openStandbyPay(item)}
                  >
                    Pay {formatPesos(item.totalCentavos)}
                  </button>
                  {confirmCancelStandby === item.id ? (
                    <>
                      <button
                        type="button"
                        className="btn btn-danger"
                        disabled={busy === key}
                        onClick={() => act(key, async () => {
                          await api.cancelStandby(item.id)
                          setConfirmCancelStandby(null)
                          notify('Standby order removed.')
                        })}
                      >
                        Confirm remove
                      </button>
                      <button type="button" className="btn btn-quiet" onClick={() => setConfirmCancelStandby(null)}>
                        Keep
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      className="btn btn-quiet"
                      disabled={busy === key}
                      onClick={() => setConfirmCancelStandby(item.id)}
                    >
                      Remove
                    </button>
                  )}
                </div>
              )
            })}
          </div>
        </section>
      ) : null}
      {payingStandby ? (
        <Modal
          title={`Collect payment · ${payingStandby.customerName || ORDER_TYPE_LABELS[payingStandby.type]}`}
          onClose={() => setPayingStandby(null)}
        >
          <div style={{ display: 'grid', gap: 12 }}>
            <div className="sum-row sum-total">
              <span>Total due</span>
              <b>{formatPesos(standbyDue)}</b>
            </div>
            {standbyDue !== standbyAgreed ? (
              <PriceChanged from={standbyAgreed} to={standbyDue} onAccept={() => setStandbyAgreed(standbyDue)} />
            ) : null}
            <p className="muted" style={{ margin: 0 }}>
              {payingStandby.lines.map((l) => `${l.quantity}× ${l.name}`).join(', ')}
              {payingStandby.served ? ' · Already served (will mark Done once paid).' : ''}
            </p>
            <div className="segmented" role="group" aria-label="Payment method">
              {(Object.keys(PAYMENT_LABELS) as PaymentMethod[]).map((m) => (
                <button
                  type="button"
                  key={m}
                  className={standbyMethod === m ? 'on' : ''}
                  aria-pressed={standbyMethod === m}
                  onClick={() => setStandbyMethod(m)}
                >
                  {PAYMENT_LABELS[m]}
                </button>
              ))}
            </div>
            {standbyMethod === 'cash' ? (
              <div style={{ display: 'grid', gap: 8 }}>
                <label style={{ fontWeight: 700 }}>
                  Cash received (₱)
                  <input
                    type="number"
                    inputMode="decimal"
                    className="input"
                    value={standbyTendered}
                    onChange={(e) => setStandbyTendered(e.target.value)}
                    style={{ marginTop: 4, width: '100%' }}
                  />
                </label>
                <div className="row-actions" style={{ flexWrap: 'wrap' }}>
                  {quickCash(standbyDue).map((c) => (
                    <button
                      type="button"
                      key={c}
                      className="btn btn-quiet"
                      onClick={() => setStandbyTendered(String(c / 100))}
                    >
                      {formatPesos(c)}
                    </button>
                  ))}
                </div>
                {(() => {
                  const tCent = Math.round(Number(standbyTendered || '0') * 100)
                  if (tCent >= standbyDue) {
                    return (
                      <div className="sum-row">
                        <span>Change</span>
                        <b>{formatPesos(tCent - standbyDue)}</b>
                      </div>
                    )
                  }
                  return null
                })()}
              </div>
            ) : (
              <label style={{ fontWeight: 700 }}>
                Reference number (optional)
                <input
                  type="text"
                  className="input"
                  value={standbyRef}
                  placeholder="Last 4 digits or ref"
                  onChange={(e) => setStandbyRef(e.target.value)}
                  style={{ marginTop: 4, width: '100%' }}
                />
              </label>
            )}
            <div className="row-actions">
              <button type="button" className="btn btn-quiet" onClick={() => setPayingStandby(null)}>
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-primary grow"
                disabled={
                  standbyDue !== standbyAgreed ||
                  busy === `sb-pay:${payingStandby.id}` ||
                  (standbyMethod === 'cash' && Math.round(Number(standbyTendered || '0') * 100) < standbyDue)
                }
                onClick={() => {
                  const target = payingStandby
                  const tCent = Math.round(Number(standbyTendered || '0') * 100)
                  void act(`sb-pay:${target.id}`, async () => {
                    let paid: Order
                    try {
                      paid = await api.payStandby(
                        target.id,
                        standbyMethod === 'cash'
                          ? { method: 'cash', tenderedCentavos: tCent }
                          : { method: standbyMethod, ref: standbyRef.trim() || undefined },
                        standbyDue,
                      )
                    } catch (err) {
                      const next = driftedTotal(err)
                      if (next === null) throw err
                      setStandbyDue(next)
                      // The cash typed was for the old total; ask again, so the change shown is real.
                      setStandbyTendered('')
                      return
                    }
                    playCatSound('join')
                    setPayingStandby(null)
                    const changeText = standbyMethod === 'cash' && paid.changeCentavos ? ` · Change ${formatPesos(paid.changeCentavos)}` : ''
                    notify(`Order #${paid.number} paid (${PAYMENT_LABELS[standbyMethod]})${changeText}.`)
                  })
                }}
              >
                Confirm {PAYMENT_LABELS[standbyMethod]} · {formatPesos(standbyDue)}
              </button>
            </div>
          </div>
        </Modal>
      ) : null}
      {seated.length > 0 ? (
        <section className="seated-bar" aria-label="Seated at tables">
          <div className="seated-head">
            <b>Seated at tables</b>
            <span className="pill">{seated.length}</span>
          </div>
          <div className="seated-list">
            {seated.map((order) => {
              const key = `s:${order.id}`
              const where = tableLabel(order.tableNumber)
              return (
                <div className="seated-chip" key={key}>
                  <span className="pill pill-amber">{where}</span>
                  <b>#{order.number}</b>
                  {order.customerName ? <span className="seated-name">{order.customerName}</span> : null}
                  <small className="muted">{waited(order.updatedAt, now)}</small>
                  <button
                    type="button"
                    className="btn btn-quiet seated-remove"
                    disabled={busy === key}
                    onClick={() => act(key, async () => {
                      await api.removeFromWall(order.id)
                      notify(`Removed #${order.number} from ${where}.`)
                    })}
                  >
                    Remove cat
                  </button>
                </div>
              )
            })}
          </div>
        </section>
      ) : null}
      <div className={`board${pending.length > 0 ? ' board-has-pending' : ''}`}>
      {pending.length > 0 ? (
        <section className="column column-pending" aria-label="Pending payment">
          <h2>To confirm <b>{pending.length}</b></h2>
          {!online ? <p className="empty">Connect to the internet to confirm GCash payments.</p> : null}
          {pending.map((p) => (
            <PendingPaymentTicket
              key={`p:${p.paymentId}`}
              order={p}
              now={now}
              online={online}
              busy={busy === `p:${p.paymentId}`}
              onVerify={() => act(`p:${p.paymentId}`, () => api.decideOnlinePayment(p.paymentId, 'verify'))}
              onReject={() => act(`p:${p.paymentId}`, () => api.decideOnlinePayment(p.paymentId, 'reject'))}
            />
          ))}
        </section>
      ) : null}
      {COLUMNS.map((column) => {
        const cards: Card[] = [
          ...live.active.filter((o) => o.status === column.status).map((order): Card => ({ kind: 'c', at: order.createdAt, order })),
          ...(live.online ?? []).filter((o) => onlineColumn(o.prepStatus) === column.status).map((order): Card => ({ kind: 'w', at: Date.parse(order.createdAt) || 0, order })),
        ].sort((a, b) => a.at - b.at)
        return (
          <section className={`column column-${column.status}`} key={column.status} aria-label={column.title}>
            <h2>{column.title} <b>{cards.length}</b></h2>
            {cards.length === 0 ? <p className="empty">Nothing here.</p> : null}
            {cards.map((card) => {
              if (card.kind === 'w') {
                return (
                  <OnlineTicket
                    key={`w:${card.order.id}`}
                    order={card.order}
                    now={now}
                    busy={busy === `w:${card.order.id}`}
                    onOpen={() => { setSelected({ kind: 'w', id: card.order.id }); setVoidStep('none') }}
                    onAdvance={() => act(`w:${card.order.id}`, async () => {
                      await api.advanceOnline(card.order.id, card.order.prepStatus)
                      const sound = onlineAdvanceSound(card.order.prepStatus)
                      if (sound) playCatSound(sound)
                    })}
                    onStamp={() => act(`w:${card.order.id}`, () => api.stampOnline(card.order.id))}
                  />
                )
              }
              const order = card.order
              const key = `c:${order.id}`
              return (
                <article
                  className="ticket ticket-clickable"
                  key={key}
                  onClick={(e) => { if (!shouldIgnoreCardClick(e.target)) { setSelected({ kind: 'c', id: order.id }); setVoidStep('none') } }}
                >
                  <header>
                    <b className="ticket-number">#{order.number}</b>
                    <span className="ticket-who">{order.customerName || ORDER_TYPE_LABELS[order.type]}</span>
                    {order.customerCode ? <span className="pill pill-card">{maskCode(order.customerCode)}</span> : null}
                    {order.type === 'dine_in' && order.tableNumber ? <span className="pill pill-amber">{tableLabel(order.tableNumber)}</span> : null}
                    <span className={`pill${order.type === 'takeout' ? ' pill-amber' : ''}`}>{ORDER_TYPE_LABELS[order.type]}</span>
                  </header>
                  <ul>
                    {order.lines.map((line, i) => {
                      const extras = [...line.modifiers.map((m) => m.name), iceLabel(line.iceLevel, line.iceServe), line.note].filter(Boolean).join(', ')
                      return (
                        <li key={i}>
                          <QtyBadge quantity={line.quantity} />{line.name}{sizeTag(line.size) ? <> <i>{sizeTag(line.size)}</i></> : null}
                          {extras ? <small>{extras}</small> : null}
                        </li>
                      )
                    })}
                  </ul>
                  {order.note ? <p className="online-note"><i>{order.note}</i></p> : null}
                  <footer>
                    <span className="ticket-meta">
                      <b className="ticket-total">{formatPesos(order.totalCentavos)}</b>
                      <span className="muted">· {waited(order.createdAt, now)}</span>
                    </span>
                    {boardStampLabel(order) === 'Stamp card' ? (
                      <button type="button" className="btn btn-amber" disabled={busy === key} onClick={() => stamp(order)}>Stamp card</button>
                    ) : boardStampLabel(order) === 'Stamped' ? <span className="pill pill-done">Stamped</span> : null}
                    {order.customerCode && order.status !== 'voided' ? (
                      <button type="button" className="btn btn-quiet" disabled={busy === key} onClick={() => setVouchering(order.id)}>Voucher</button>
                    ) : null}
                    {column.status !== 'queued' ? (
                      <button type="button" className="btn btn-quiet" disabled={busy === key} onClick={() => act(key, () => api.undo(order.id))}>Back</button>
                    ) : null}
                    <button
                      type="button"
                      className="btn btn-primary"
                      disabled={busy === key}
                      onClick={() => act(key, async () => {
                        await api.advance(order.id)
                        const sound = COUNTER_ADVANCE_SOUND[column.status]
                        if (sound) playCatSound(sound)
                      })}
                    >
                      {column.action}
                    </button>
                  </footer>
                </article>
              )
            })}
          </section>
        )
      })}

      {selectedCounter ? (
        <CounterOrderModal
          order={selectedCounter}
          visitors={visitors}
          busy={busy === `c:${selectedCounter.id}`}
          voidStep={voidStep}
          voidReason={voidReason}
          onVoidReasonChange={setVoidReason}
          onStartVoid={() => setVoidStep('reason')}
          onConfirmVoidStep={() => setVoidStep('confirm')}
          onCancelVoid={() => { setVoidStep('none'); setVoidReason('') }}
          onProceedVoidPin={() => {
            if (boot.pinMode === 'off') {
              void act(`c:${selectedCounter.id}`, async () => {
                await api.voidOrder(selectedCounter.id, voidReason.trim(), '')
                notify(`Order #${selectedCounter.number} was voided.`)
                closeDetail()
              })
            } else {
              setVoidStep('pin')
            }
          }}
          onAssignCat={(visitor) => act(`c:${selectedCounter.id}`, () => api.assignOrderCat(selectedCounter.id, visitor?.look ?? null, visitor?.name, visitor?.key ?? null))}
          onSetTable={(tableNumber) => act(`c:${selectedCounter.id}`, () => api.setOrderTable(selectedCounter.id, tableNumber))}
          onSaveNote={(note) => act(`c:${selectedCounter.id}`, async () => {
            await api.setOrderNote(selectedCounter.id, note)
            notify(note ? `Note saved on #${selectedCounter.number}.` : `Note cleared on #${selectedCounter.number}.`)
          })}
          onChangePayment={(method, ref) => act(`c:${selectedCounter.id}`, async () => {
            await api.setOrderPaymentMethod(selectedCounter.id, method, ref)
            notify(`Order #${selectedCounter.number} payment set to ${PAYMENT_LABELS[method]}.`)
          })}
          onStamp={() => stamp(selectedCounter)}
          onVoucher={() => setVouchering(selectedCounter.id)}
          onAwardStory={selectedCounter.customerCode ? () => act(`c:${selectedCounter.id}`, async () => {
            const res = await api.awardCustomerBonus(selectedCounter.customerCode!, 'social_share')
            notify(res.alreadyAwarded ? 'Story/post bonus already awarded today.' : `+${res.awarded} pts awarded for Kennko story/post!`)
          }) : undefined}
          onClose={closeDetail}
        />
      ) : null}

      {selectedOnline ? (
        <OnlineOrderModal
          order={selectedOnline}
          now={now}
          busy={busy === `w:${selectedOnline.id}`}
          voidStep={voidStep}
          voidReason={voidReason}
          onVoidReasonChange={setVoidReason}
          onStartVoid={() => setVoidStep('reason')}
          onConfirmVoidStep={() => setVoidStep('confirm')}
          onCancelVoid={() => { setVoidStep('none'); setVoidReason('') }}
          onProceedVoidPin={() => {
            if (boot.pinMode === 'off') {
              void act(`w:${selectedOnline.id}`, async () => {
                await api.voidOnline(selectedOnline.id, voidReason.trim(), '')
                notify(`Online order W${selectedOnline.ticketNumber} was voided.`)
                closeDetail()
              })
            } else {
              setVoidStep('pin')
            }
          }}
          onSaveNote={(note) => act(`w:${selectedOnline.id}`, async () => {
            await api.setOnlineNote(selectedOnline.id, note)
            notify(note ? `Note saved on W${selectedOnline.ticketNumber}.` : `Note cleared on W${selectedOnline.ticketNumber}.`)
          })}
          onChangePayment={(method, ref) => act(`w:${selectedOnline.id}`, async () => {
            await api.setOnlinePaymentMethod(selectedOnline.id, method, ref)
            notify(`Order W${selectedOnline.ticketNumber} payment set to ${PAYMENT_LABELS[method]}.`)
          })}
          onClose={closeDetail}
        />
      ) : null}

      {cardingOrder ? (
        <AddCustomer
          onClose={() => setCarding(null)}
          onConfirm={async (found) => {
            const linked = await api.linkCustomer(cardingOrder.id, found.code)
            setCarding(null)
            // The card is on the order now; a stamp that is refused (a paper card) says why and leaves it there.
            try { afterStamp(await api.stampOrder(linked.id)) } catch (err) { notify(err instanceof Error ? err.message : 'The stamp was not saved.') }
          }}
        />
      ) : null}
      {voucheringOrder ? (
        <OrderVoucherModal
          key={voucheringOrder.id}
          menu={menu}
          order={voucheringOrder}
          openShift={live.shift?.id === voucheringOrder.shiftId}
          onDone={(saved, recordOnly) => {
            setVouchering(null)
            notify(recordOnly ? `Voucher marked used on #${saved.number} (total unchanged).` : `Voucher applied to #${saved.number}.`)
          }}
          onClose={() => setVouchering(null)}
        />
      ) : null}
      {standbyForVoucher ? (
        <VoucherModal
          key={`sb:${standbyForVoucher.id}`}
          menu={menu}
          title={`Voucher for ${standbyForVoucher.customerName || ORDER_TYPE_LABELS[standbyForVoucher.type]}`}
          order={standbyForVoucher}
          paid={null}
          load={async () => {
            if (!standbyForVoucher.customerCode) return { vouchers: [], note: null }
            const { customer } = await api.customer(standbyForVoucher.customerCode)
            return customer ? { vouchers: customer.vouchers ?? [], note: null } : { vouchers: [], note: 'Vouchers need the internet. Try again when online.' }
          }}
          onApply={async (voucher, lineIndex) => {
            await api.setStandbyVoucher(standbyForVoucher.id, voucher, lineIndex)
            setVoucheringStandby(null)
            notify('Voucher added. It is used up when the order is paid.')
          }}
          onClose={() => setVoucheringStandby(null)}
        />
      ) : null}

      {selectedCounter && voidStep === 'pin' ? (
        <PinPrompt
          title="Manager PIN to void"
          hint={`Voiding order #${selectedCounter.number} (${formatPesos(selectedCounter.totalCentavos)}) takes it off the wall and out of sales.`}
          onClose={() => setVoidStep('confirm')}
          onSubmit={async (pin: string) => {
            await api.voidOrder(selectedCounter.id, voidReason.trim(), pin)
            notify(`Order #${selectedCounter.number} was voided.`)
            closeDetail()
          }}
        />
      ) : null}

      {selectedOnline && voidStep === 'pin' ? (
        <PinPrompt
          title="Manager PIN to void"
          hint={`Voiding online order W${selectedOnline.ticketNumber}${typeof selectedOnline.totalCentavos === 'number' ? ` (${formatPesos(selectedOnline.totalCentavos)})` : ''} cancels it and notifies the customer.`}
          onClose={() => setVoidStep('confirm')}
          onSubmit={async (pin: string) => {
            await api.voidOnline(selectedOnline.id, voidReason.trim(), pin)
            notify(`Online order W${selectedOnline.ticketNumber} was voided.`)
            closeDetail()
          }}
        />
      ) : null}
      </div>
    </div>
  )
}

function CounterOrderModal({
  order,
  visitors,
  busy,
  voidStep,
  voidReason,
  onVoidReasonChange,
  onStartVoid,
  onConfirmVoidStep,
  onCancelVoid,
  onProceedVoidPin,
  onAssignCat,
  onSetTable,
  onSaveNote,
  onChangePayment,
  onAwardStory,
  onStamp,
  onVoucher,
  onClose,
}: {
  order: Order
  visitors: WallVisitor[]
  busy: boolean
  voidStep: 'none' | 'reason' | 'confirm' | 'pin'
  voidReason: string
  onVoidReasonChange: (v: string) => void
  onStartVoid: () => void
  onConfirmVoidStep: () => void
  onCancelVoid: () => void
  onProceedVoidPin: () => void
  /** The walking cat to tie the order to, or null to take the cat away. */
  onAssignCat: (visitor: WallVisitor | null) => void
  onSetTable: (tableNumber: number | null) => void
  onSaveNote: (note: string) => void
  onChangePayment: (method: PaymentMethod, ref: string | null) => void
  onAwardStory?: () => void
  onStamp: () => void
  onVoucher: () => void
  onClose: () => void
}) {
  // The order's cat is a walking cat by its visit key; an order from before the key existed falls back to the look.
  const isCurrent = (v: WallVisitor) => (order.visitorKey ? order.visitorKey === v.key : sameLook(order.catLook, v.look))
  return (
    <Modal title={`Order #${order.number}`} onClose={onClose}>
      <div className="stack">
        <p className="muted">
          {clockTime(order.createdAt)} · {order.customerName || ORDER_TYPE_LABELS[order.type]} · {ORDER_TYPE_LABELS[order.type]} · {PAYMENT_LABELS[order.paymentMethod]} · <b>{formatPesos(order.totalCentavos)}</b>
        </p>
        {order.customerCode ? (
          <p className="muted" style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            <span>Kennko card: <b>{maskCode(order.customerCode)}</b></span>
            {onAwardStory && voidStep === 'none' ? (
              <button type="button" className="pill pill-amber" disabled={busy} onClick={onAwardStory}>
                +1 pt Story
              </button>
            ) : null}
          </p>
        ) : null}
        {voidStep === 'none' && (boardStampLabel(order) || order.status !== 'voided') ? (
          <div className="row-actions">
            {boardStampLabel(order) === 'Stamp card' ? (
              <button type="button" className="btn btn-amber" disabled={busy} onClick={onStamp}>Stamp card</button>
            ) : boardStampLabel(order) === 'Stamped' ? <span className="pill pill-done">Stamped</span> : null}
            {order.status !== 'voided' ? (
              <button type="button" className="btn btn-quiet" disabled={busy} onClick={onVoucher}>
                {canTakeVoucher(order) ? 'Apply voucher' : 'Voucher'}
              </button>
            ) : null}
          </div>
        ) : null}
        {order.discountCentavos > 0 ? <p className="muted">{order.discountLabel ?? 'Discount'}: −{formatPesos(order.discountCentavos)}</p> : null}
        <ul className="detail-lines">
          {order.lines.map((line, i) => {
            const extras = [...line.modifiers.map((m) => m.name), iceLabel(line.iceLevel, line.iceServe), line.note].filter(Boolean).join(', ')
            return (
              <li key={i}>
                <QtyBadge quantity={line.quantity} />{line.name}{sizeTag(line.size) ? <> <i>{sizeTag(line.size)}</i></> : null}
                {extras ? <small> · {extras}</small> : null}
              </li>
            )
          })}
        </ul>

        {order.type === 'dine_in' && voidStep === 'none' ? (
          <div className="walking-cats">
            <small className="muted">Table</small>
            <div className="walking-cat-chips">
              {[
                { n: null, label: 'Any' },
                { n: 1, label: 'In 1' },
                { n: 2, label: 'In 2' },
                { n: 3, label: 'In 3' },
                { n: 4, label: 'Out 1' },
                { n: 5, label: 'Out 2' },
                { n: 6, label: 'Out 3' },
                { n: 7, label: 'Out 4' },
              ].map(({ n, label }) => {
                const active = (order.tableNumber ?? null) === n
                return (
                  <button
                    type="button"
                    key={label}
                    className={`pill${active ? ' pill-amber' : ''}`}
                    disabled={busy}
                    aria-pressed={active}
                    onClick={() => onSetTable(n)}
                  >
                    {label}
                  </button>
                )
              })}
            </div>
          </div>
        ) : null}

        {visitors.length > 0 && voidStep === 'none' ? (
          <div className="walking-cats">
            <small className="muted">Assign walking cat</small>
            <div className="walking-cat-chips">
              {visitors.map((v) => {
                const active = isCurrent(v)
                return (
                  <button
                    type="button"
                    key={v.key}
                    className={`pill${active ? ' pill-amber' : ''}`}
                    disabled={busy}
                    aria-pressed={active}
                    onClick={() => onAssignCat(active ? null : v)}
                  >
                    {v.name}
                  </button>
                )
              })}
            </div>
          </div>
        ) : null}

        {voidStep === 'none' ? (
          <>
            <OrderNoteEditor note={order.note ?? ''} busy={busy} onSave={onSaveNote} />
            <PaymentMethodEditor method={order.paymentMethod} paymentRef={order.paymentRef} busy={busy} onSave={onChangePayment} />
          </>
        ) : null}

        {voidStep === 'reason' ? (
          <div className="stack">
            <h3><label htmlFor="orders-void-reason">Why is it being voided?</label></h3>
            <div className="walking-cat-chips">
              {VOID_REASONS.map((r) => (
                <button type="button" key={r} className={`pill${voidReason === r ? ' pill-amber' : ''}`} onClick={() => onVoidReasonChange(r)}>
                  {r}
                </button>
              ))}
            </div>
            <input
              id="orders-void-reason"
              className="input"
              value={voidReason}
              maxLength={120}
              placeholder="Reason for voiding…"
              autoFocus
              onChange={(e) => onVoidReasonChange(e.target.value)}
            />
            <div className="row-actions">
              <button type="button" className="btn btn-quiet grow" onClick={onCancelVoid}>Keep order</button>
              <button type="button" className="btn btn-danger grow" disabled={!voidReason.trim()} onClick={onConfirmVoidStep}>Continue</button>
            </div>
          </div>
        ) : voidStep === 'confirm' ? (
          <div className="stack">
            <p className="error" role="alert">
              Void order #{order.number} ({formatPesos(order.totalCentavos)})? Reason: “{voidReason.trim()}”. This takes it off the wall and out of sales.
            </p>
            <div className="row-actions">
              <button type="button" className="btn btn-quiet grow" onClick={onCancelVoid}>Keep order</button>
              <button type="button" className="btn btn-danger grow" disabled={busy} onClick={onProceedVoidPin}>Confirm void</button>
            </div>
          </div>
        ) : voidStep === 'none' ? (
          <div className="row-actions">
            <button type="button" className="btn btn-ghost-danger" onClick={onStartVoid}>Void order</button>
            <button type="button" className="btn btn-primary grow" onClick={onClose}>Close</button>
          </div>
        ) : null}
      </div>
    </Modal>
  )
}

function OnlineOrderModal({
  order,
  now,
  busy,
  voidStep,
  voidReason,
  onVoidReasonChange,
  onStartVoid,
  onConfirmVoidStep,
  onCancelVoid,
  onProceedVoidPin,
  onSaveNote,
  onChangePayment,
  onClose,
}: {
  order: OnlineQueueOrder
  now: number
  busy: boolean
  voidStep: 'none' | 'reason' | 'confirm' | 'pin'
  voidReason: string
  onVoidReasonChange: (v: string) => void
  onStartVoid: () => void
  onConfirmVoidStep: () => void
  onCancelVoid: () => void
  onProceedVoidPin: () => void
  onSaveNote: (note: string) => void
  onChangePayment: (method: PaymentMethod, ref: string | null) => void
  onClose: () => void
}) {
  const where = deliveryText(order)
  const payMethod: PaymentMethod = order.paymentMethod ?? 'gcash'
  return (
    <Modal title={`Order W${order.ticketNumber}`} onClose={onClose}>
      <div className="stack">
        <p className="muted">
          {order.customerName} · {onlineWhen(order, now)} · {onlineStage(order.prepStatus, order.fulfilment) || order.prepStatus}
          {' · '}{PAYMENT_LABELS[payMethod]}
          {order.paymentStatus === 'unpaid' ? ' (Cash on pickup)' : ''}
          {typeof order.totalCentavos === 'number' ? <> · <b>{formatPesos(order.totalCentavos)}</b></> : null}
        </p>
        <ul className="detail-lines">
          {order.lines.map((line, i) => {
            const extras = onlineLineExtras(line)
            return (
              <li key={i}>
                <QtyBadge quantity={line.quantity} />{line.name}{sizeTag(line.size) ? <> <i>{sizeTag(line.size)}</i></> : null}
                {extras ? <small> · {extras}</small> : null}
              </li>
            )
          })}
        </ul>
        {order.customerNote ? <p className="online-note"><i>Customer note: {order.customerNote}</i></p> : null}
        {where ? <p className="online-where">{where}</p> : null}

        {voidStep === 'none' ? (
          <>
            <OrderNoteEditor note={order.staffNote ?? ''} busy={busy} onSave={onSaveNote} />
            <PaymentMethodEditor method={payMethod} busy={busy} onSave={onChangePayment} />
          </>
        ) : null}

        {voidStep === 'reason' ? (
          <div className="stack">
            <h3><label htmlFor="online-void-reason">Why is it being voided?</label></h3>
            <div className="walking-cat-chips">
              {VOID_REASONS.map((r) => (
                <button type="button" key={r} className={`pill${voidReason === r ? ' pill-amber' : ''}`} onClick={() => onVoidReasonChange(r)}>
                  {r}
                </button>
              ))}
            </div>
            <input
              id="online-void-reason"
              className="input"
              value={voidReason}
              maxLength={120}
              placeholder="Reason for voiding…"
              autoFocus
              onChange={(e) => onVoidReasonChange(e.target.value)}
            />
            <div className="row-actions">
              <button type="button" className="btn btn-quiet grow" onClick={onCancelVoid}>Keep order</button>
              <button type="button" className="btn btn-danger grow" disabled={!voidReason.trim()} onClick={onConfirmVoidStep}>Continue</button>
            </div>
          </div>
        ) : voidStep === 'confirm' ? (
          <div className="stack">
            <p className="error" role="alert">
              Void online order W{order.ticketNumber}{typeof order.totalCentavos === 'number' ? ` (${formatPesos(order.totalCentavos)})` : ''}? Reason: “{voidReason.trim()}”. This cancels the order and notifies the customer.
            </p>
            <div className="row-actions">
              <button type="button" className="btn btn-quiet grow" onClick={onCancelVoid}>Keep order</button>
              <button type="button" className="btn btn-danger grow" disabled={busy} onClick={onProceedVoidPin}>Confirm void</button>
            </div>
          </div>
        ) : voidStep === 'none' ? (
          <div className="row-actions">
            {order.prepStatus !== 'cancelled' ? (
              <button type="button" className="btn btn-ghost-danger" onClick={onStartVoid}>Void order</button>
            ) : null}
            <button type="button" className="btn btn-primary grow" onClick={onClose}>Close</button>
          </div>
        ) : null}
      </div>
    </Modal>
  )
}

/** An online order in the till queue (paid GCash/Bank or Cash on pickup). */
function OnlineTicket({
  order,
  now,
  busy,
  onOpen,
  onAdvance,
  onStamp,
}: {
  order: OnlineQueueOrder
  now: number
  busy: boolean
  onOpen: () => void
  onAdvance: () => void
  onStamp: () => void
}) {
  const cardLabel = onlineCardLabel(order.card)
  const action = onlineAction(order.prepStatus, order.fulfilment)
  const stage = onlineStage(order.prepStatus, order.fulfilment)
  const where = deliveryText(order)
  return (
    <article className="ticket ticket-online ticket-clickable" onClick={(e) => { if (!shouldIgnoreCardClick(e.target)) onOpen() }}>
      <header>
        <b className="ticket-number">W{order.ticketNumber}</b>
        <span className="ticket-who">{order.customerName}</span>
        {order.paymentStatus === 'unpaid' && order.paymentMethod === 'cash' ? (
          <span className="pill pill-queued">Cash on pickup</span>
        ) : null}
        <span className="pill pill-amber">Online</span>
      </header>
      <p className="online-when">
        <b>{onlineWhen(order, now)}</b>
        {stage ? <span className="pill pill-serving">{stage}</span> : null}
      </p>
      <ul>
        {order.lines.map((line, i) => {
          const extras = onlineLineExtras(line)
          return (
            <li key={i}>
              <QtyBadge quantity={line.quantity} />{line.name}{sizeTag(line.size) ? <> <i>{sizeTag(line.size)}</i></> : null}
              {extras ? <small>{extras}</small> : null}
            </li>
          )
        })}
      </ul>
      {order.customerNote ? <p className="online-note"><i>{order.customerNote}</i></p> : null}
      {order.staffNote ? <p className="online-note"><b>Note:</b> {order.staffNote}</p> : null}
      {where ? <p className="online-where">{where}</p> : null}
      <footer>
        <span className="ticket-meta">
          {typeof order.totalCentavos === 'number' ? <b className="ticket-total">{formatPesos(order.totalCentavos)}</b> : null}
          <span className="muted">{typeof order.totalCentavos === 'number' ? '· ' : ''}{waited(Date.parse(order.createdAt) || now, now)}</span>
        </span>
        {cardLabel === 'Stamp at pickup' ? (
          <button type="button" className="btn btn-amber" disabled={busy} onClick={onStamp}>{cardLabel}</button>
        ) : cardLabel ? <span className={`pill${cardLabel === 'Stamped' ? ' pill-done' : ''}`}>{cardLabel}</span> : null}
        {action ? <button type="button" className="btn btn-primary" disabled={busy} onClick={onAdvance}>{action}</button> : null}
      </footer>
    </article>
  )
}

function PendingPaymentTicket({
  order,
  now,
  online,
  busy,
  onVerify,
  onReject,
}: {
  order: PendingPaymentOrder
  now: number
  online: boolean
  busy: boolean
  onVerify: () => void
  onReject: () => void
}) {
  return (
    <article className="ticket ticket-online ticket-pending">
      <header>
        <b className="ticket-number">{order.orderCode}</b>
        <span className="ticket-who">{order.customerName}</span>
        <span className="pill pill-amber">{formatPesos(order.totalCentavos)}</span>
      </header>
      <p className="online-when">
        <b>{onlineWhen(order, now)}</b>
        {order.reference ? <span className="pill">Ref: {order.reference}</span> : null}
      </p>
      <ul>
        {order.lines.map((line, i) => {
          const extras = onlineLineExtras(line)
          return (
            <li key={i}>
              <QtyBadge quantity={line.quantity} />{line.name}{sizeTag(line.size) ? <> <i>{sizeTag(line.size)}</i></> : null}
              {extras ? <small>{extras}</small> : null}
            </li>
          )
        })}
      </ul>
      {order.proofUrl ? (
        <p className="online-note">
          <a href={order.proofUrl} target="_blank" rel="noreferrer" className="link">View GCash proof</a>
        </p>
      ) : null}
      <footer>
        <span className="muted">{waited(Date.parse(order.createdAt) || now, now)}</span>
        <button type="button" className="btn btn-quiet" disabled={!online || busy} onClick={onReject}>Reject</button>
        <button type="button" className="btn btn-primary" disabled={!online || busy} onClick={onVerify}>Confirm paid</button>
      </footer>
    </article>
  )
}
