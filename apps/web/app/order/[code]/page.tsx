import { notFound } from 'next/navigation'
import type { OrderStage } from '@kennko/core'
import { lookupOrder } from '@/lib/orders/lookup'
import { formatPesos } from '@/lib/money'
import { formatManilaDateTime } from '@/lib/format/time'
import { getCurrentCustomer } from '@/lib/auth/customer'
import { NotifyButton } from '@/components/order/NotifyButton'
import { OrderNav } from '@/components/order/OrderNav'
import { statusLabel } from '@/app/admin/orders/status'
import '../order.css'

export const dynamic = 'force-dynamic'

const STATUS_COPY: Record<OrderStage, string> = {
  awaiting_verification:
    'We have your order and are checking your GCash payment. Nothing is being prepared yet.',
  confirmed: 'Payment checked. Your order is queued.',
  preparing: 'A barista is making your drinks now.',
  ready: 'Ready for pickup at CT. Montalban St., Villa Kananga.',
  out_for_delivery: 'On the way to you.',
  completed: 'Completed. Thanks for ordering from Kennko.',
  rejected:
    'We could not match a GCash payment to this order. Message us on Facebook with your receipt.',
  cancelled: 'This order was cancelled. Contact the cafe if that seems wrong.',
}

const PICKUP_STEPS: { stage: OrderStage; label: string }[] = [
  { stage: 'confirmed', label: 'Confirmed' },
  { stage: 'preparing', label: 'Preparing' },
  { stage: 'ready', label: 'Ready for pickup' },
  { stage: 'completed', label: 'Completed' },
]

const DELIVERY_STEPS: { stage: OrderStage; label: string }[] = [
  { stage: 'confirmed', label: 'Confirmed' },
  { stage: 'preparing', label: 'Preparing' },
  { stage: 'out_for_delivery', label: 'Out for delivery' },
  { stage: 'completed', label: 'Completed' },
]

function stepIndex(stage: OrderStage, fulfilment: string): number {
  if (stage === 'awaiting_verification') return -1
  if (stage === 'confirmed') return 0
  if (stage === 'preparing') return 1
  if (stage === 'ready' || stage === 'out_for_delivery') return 2
  if (stage === 'completed') return 3
  return -1
}

export default async function OrderStatusPage({
  params,
}: {
  params: Promise<{ code: string }>
}) {
  const { code } = await params
  const order = await lookupOrder(code)
  if (!order) notFound()
  const customer = await getCurrentCustomer()
  const isTerminalError = order.stage === 'rejected' || order.stage === 'cancelled'
  const steps = order.fulfilment === 'delivery' && order.stage !== 'ready' ? DELIVERY_STEPS : PICKUP_STEPS
  const activeStep = stepIndex(order.stage, order.fulfilment)

  return (
    <div className="order-shell">
      <div className="order-main order-main-nav">
        <OrderNav place="status" signedIn={Boolean(customer)} customerName={customer?.name} />
      </div>
      <div className="order-main">
        <h1>Order {order.orderCode}</h1>
        <p className="order-note">Your number: {order.ticket}</p>

        <div className={`order-card order-status-card${order.stage === 'ready' ? ' is-ready' : ''}`}>
          <div className="order-status-head">
            <span className={`badge badge-${order.stage}`}>{statusLabel(order.stage)}</span>
          </div>
          <p className={order.stage === 'awaiting_verification' ? 'order-note' : undefined}>
            {STATUS_COPY[order.stage]}
          </p>
          {!isTerminalError ? (
            <ol className="order-tracker" aria-label="Order progress">
              {steps.map((s, idx) => {
                const done = activeStep > idx
                const current = activeStep === idx
                return (
                  <li
                    key={s.stage}
                    className={`order-tracker-step${current ? ' is-current' : ''}${done ? ' is-done' : ''}`}
                    aria-current={current ? 'step' : undefined}
                  >
                    <span className="order-tracker-dot" aria-hidden="true">{done ? '✓' : idx + 1}</span>
                    <span className="order-tracker-label">{s.label}</span>
                  </li>
                )
              })}
            </ol>
          ) : null}
        </div>

        <div className="order-card">
          {order.items.map((item, index) => (
            <div className="order-total" key={`${item.name}-${index}`}>
              <span>
                {item.quantity}× {item.name} ({item.variantLabel})
                {item.ice ? ` · ${item.ice}` : ''}
              </span>
            </div>
          ))}
          <div className="order-total grand">
            <span>Total</span>
            <span>{formatPesos(order.totalCentavos)}</span>
          </div>
        </div>

        <div className="order-card">
          <p>
            <strong>{order.fulfilment === 'delivery' ? 'Delivery' : 'Pickup'}</strong>
            {order.fulfilment === 'delivery' && order.deliveryAddress
              ? ` to ${order.deliveryAddress}`
              : ''}
          </p>
          <p>{formatManilaDateTime(order.fulfilAt)}</p>
        </div>

        <div className="done-actions">
          {order.hasConfirmedPayment ? (
            <a className="sheet-add" href={`/order/${order.orderCode}/receipt`}>View receipt</a>
          ) : null}
          <a className="sheet-add" href={customer ? '/orders' : '/account'}>My orders</a>
          <a className="done-secondary" href="/order">Order again</a>
        </div>
        {order.stage === 'completed' || order.stage === 'cancelled' ? null : (
          <NotifyButton orderCode={order.orderCode} />
        )}
      </div>
    </div>
  )
}
