'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { formatPesos } from '@/lib/money'
import { withManilaOffset } from '@/lib/format/time'
import { lineTotal, cartSubtotal } from '@/lib/cart/total'
import {
  computeVoucherDiscount,
  courierBookingFeeCentavos,
  formatVoucherBenefit,
  KENNKO_DELIVERY_RATE,
  kennkoDeliveryEstimateCentavos,
  MAXIM_BOOKING_FEE_CENTAVOS,
  ridingDistanceKm,
  validateCheckout,
  type CourierBookedBy,
  type TillVoucher,
  type VoucherCartLine,
} from '@kennko/core'
import type { CartLine, Fulfilment } from '@/lib/cart/types'
import { DrinkCard } from '@/components/order/DrinkCard'
import { CustomiseSheet, type SheetResult } from '@/components/order/CustomiseSheet'
import { iceSummary } from '@/lib/cart/ice'
import { SIZE_VOLUMES } from '@/lib/menu/sizes'
import { LocationPin, type SharedPin } from '@/components/order/LocationPin'
import { CatToon, type CatCoat, type CatPose } from '@kennko/cats'
import { OrderNav } from '@/components/order/OrderNav'
import { NotifyButton } from '@/components/order/NotifyButton'
import { StepBar } from '@/components/order/StepBar'
import { backTarget, resolveStep, type Step as FlowStep } from '@/components/order/nav'
import { groupsForItem } from '@/lib/menu/item-groups'
import type { MenuCategoryWithItems, MenuItemWithPrices, DrinkSize } from '@/lib/menu/types'

// A cat from the wall's cast perches on each category label, cycling through the poses.
const CATEGORY_CATS: { coat: CatCoat; pose: CatPose; spot: string }[] = [
  { coat: 'calico', pose: 'nap', spot: 'perch-nap perch-right' },
  { coat: 'tabby', pose: 'peek', spot: 'perch-peek perch-right' },
  { coat: 'cream', pose: 'sit', spot: 'perch-sit perch-right' },
  { coat: 'black', pose: 'peek', spot: 'perch-peek perch-right' },
]

export type ModifierGroup = {
  id: string
  name: string
  isMultiSelect: boolean
  modifiers: { id: string; name: string; priceCentavos: number }[]
}

export type Zone = {
  barangay: string
  feeCentavos: number
  distanceKm: number
}

const STORAGE_KEY = 'kennko-cart-v1'
const CHECKOUT_KEY = 'kennko-checkout-v1'

type Step = FlowStep | 'done'

function readStepFromUrl(): { raw: string | null; code: string | null } {
  if (typeof window === 'undefined') return { raw: null, code: null }
  const params = new URLSearchParams(window.location.search)
  return { raw: params.get('step'), code: params.get('code') }
}

// One shared list: a new [] on every render would restart the effect that copies it, forever.
const NO_VOUCHERS: TillVoucher[] = []

export function OrderClient({
  categories,
  modifierGroups,
  zones,
  customer,
  customerVouchers = NO_VOUCHERS,
  kennkoDeliveryEnabled = false,
}: {
  categories: MenuCategoryWithItems[]
  modifierGroups: ModifierGroup[]
  zones: Zone[]
  customer: { name: string; email: string } | null
  customerVouchers?: TillVoucher[]
  kennkoDeliveryEnabled?: boolean
}) {
  const [lines, setLines] = useState<CartLine[]>([])
  const [hydrated, setHydrated] = useState(false)
  const [editing, setEditing] = useState<{ item: MenuItemWithPrices; size: DrinkSize } | null>(null)
  const [step, setStepState] = useState<Step>('menu')

  const [fulfilment, setFulfilment] = useState<Fulfilment>('pickup')
  const [courierBookedBy, setCourierBookedBy] = useState<CourierBookedBy>('customer')
  const [paymentMethod, setPaymentMethod] = useState<'gcash' | 'cash'>('gcash')
  const [scheduled, setScheduled] = useState(false)
  const [form, setForm] = useState({
    // Prefilled for a signed-in customer, still editable: the account name is
    // not always the name they want on the cup.
    name: customer?.name ?? '',
    email: customer?.email ?? '',
    phone: '', address: '', barangay: '', fulfilAt: '', note: '',
    gcashReference: '',
  })
  const [proof, setProof] = useState<File | null>(null)
  const [pin, setPin] = useState<SharedPin | null>(null)
  const [errors, setErrors] = useState<string[]>([])
  const [submitting, setSubmitting] = useState(false)
  const [orderCode, setOrderCode] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [availableVouchers, setAvailableVouchers] = useState<TillVoucher[]>(customerVouchers)
  const [appliedVoucher, setAppliedVoucher] = useState<TillVoucher | null>(null)
  const [voucherCodeInput, setVoucherCodeInput] = useState('')
  const [voucherError, setVoucherError] = useState<string | null>(null)
  const [checkingVoucher, setCheckingVoucher] = useState(false)
  useEffect(() => { setAvailableVouchers(customerVouchers) }, [customerVouchers])
  // Read by the popstate handler, which is registered once.
  const cartCountRef = useRef(0)
  // Strict mode runs mount effects twice; the first run rewrites the URL, so a
  // second read would lose the step (and the empty-cart notice with it).
  const initialised = useRef(false)
  // Set once an order is placed, so Back from the done screen is not "empty cart".
  const justOrdered = useRef(false)

  // Cart survives a refresh mid-order.
  useEffect(() => {
    if (initialised.current) return
    initialised.current = true
    let restored: CartLine[] = []
    try {
      const saved = localStorage.getItem(STORAGE_KEY)
      if (saved) {
        restored = JSON.parse(saved) as CartLine[]
        setLines(restored)
      }

      // Checkout details survive a refresh too -- retyping an address after an
      // accidental reload is the fastest way to lose an order.
      const savedCheckout = localStorage.getItem(CHECKOUT_KEY)
      if (savedCheckout) {
        const parsed = JSON.parse(savedCheckout) as {
          form?: Record<string, string>
          fulfilment?: Fulfilment
          scheduled?: boolean
          pin?: SharedPin | null
        }
        if (parsed.form) setForm((f) => ({ ...f, ...parsed.form }))
        if (parsed.fulfilment) setFulfilment(parsed.fulfilment)
        if (typeof parsed.scheduled === 'boolean') setScheduled(parsed.scheduled)
        if (parsed.pin) setPin(parsed.pin)
      }
    } catch {
      // Corrupt or unavailable storage is not worth failing the page over.
    }

    // The step lives in the URL, so a refresh or a back button lands where the
    // customer was rather than dumping them at the top of the menu.
    const { raw, code } = readStepFromUrl()
    if (raw === 'done' && code) {
      setOrderCode(code)
      setStepState('done')
    } else {
      // Nothing to check out; do not strand them on an empty form.
      const resolved = resolveStep(raw, restored.length)
      setStepState(resolved.step)
      setNotice(resolved.note)
      if (resolved.step === 'menu' && raw !== null && raw !== 'menu') {
        window.history.replaceState(null, '', '/order')
      }
    }

    setHydrated(true)
  }, [])

  useEffect(() => {
    // Guarded on `hydrated`: without it this effect fires on mount with the
    // initial empty state -- before the load above has been applied -- and
    // overwrites the saved cart with [], losing the order it exists to protect.
    if (!hydrated) return
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(lines))
    } catch {
      // Private browsing can throw on write; the cart just won't persist.
    }
  }, [lines, hydrated])

  useEffect(() => {
    if (!hydrated) return
    try {
      localStorage.setItem(CHECKOUT_KEY, JSON.stringify({ form, fulfilment, scheduled, pin }))
    } catch {
      // Same as the cart: persistence is a convenience, never a requirement.
    }
  }, [form, fulfilment, scheduled, pin, hydrated])

  // Browser back and forward move between steps, not out of the order.
  useEffect(() => {
    function onPop() {
      const { raw, code } = readStepFromUrl()
      if (raw === 'done' && code) {
        setOrderCode(code)
        setStepState('done')
        return
      }
      const resolved = resolveStep(raw, cartCountRef.current)
      setStepState(resolved.step)
      setNotice(justOrdered.current ? null : resolved.note)
    }
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [])

  function setStep(next: Step, code?: string) {
    setStepState(next)
    setNotice(null)
    const query =
      next === 'menu'
        ? ''
        : next === 'done' && code
          ? `?step=done&code=${encodeURIComponent(code)}`
          : `?step=${next}`
    window.history.pushState(null, '', `/order${query}`)
  }

  const subtotal = useMemo(() => cartSubtotal(lines), [lines])
  const itemMeta = useMemo(() => {
    const map = new Map<string, { isFood: boolean; mPrice: number | null; lPrice: number | null }>()
    for (const cat of categories) {
      const isFood = cat.items.length > 0 && cat.items.every((i) => i.prices.every((p) => p.size === 'REG'))
      for (const item of cat.items) {
        const mPrice = item.prices.find((p) => p.size === 'M')?.priceCentavos ?? null
        const lPrice = item.prices.find((p) => p.size === 'L')?.priceCentavos ?? null
        map.set(item.id, { isFood, mPrice, lPrice })
      }
    }
    return map
  }, [categories])
  const voucherLines = useMemo<VoucherCartLine[]>(() => lines.map((l) => {
    const meta = itemMeta.get(l.menuItemId)
    return {
      size: l.size,
      basePriceCentavos: l.basePriceCentavos,
      quantity: l.quantity,
      isFood: meta?.isFood ?? false,
      mediumPriceCentavos: meta?.mPrice ?? null,
      largePriceCentavos: meta?.lPrice ?? null,
    }
  }), [lines, itemMeta])
  const voucherCalc = useMemo(
    () => (appliedVoucher ? computeVoucherDiscount(appliedVoucher, subtotal, voucherLines) : null),
    [appliedVoucher, subtotal, voucherLines],
  )
  const voucherDiscountCentavos = voucherCalc?.ok ? voucherCalc.discountCentavos : 0
  useEffect(() => {
    if (appliedVoucher && voucherCalc && !voucherCalc.ok) {
      setVoucherError(voucherCalc.message)
      setAppliedVoucher(null)
    }
  }, [appliedVoucher, voucherCalc])

  function applyVoucher(v: TillVoucher) {
    const calc = computeVoucherDiscount(v, subtotal, voucherLines)
    if (!calc.ok) {
      setVoucherError(calc.message)
      return
    }
    setVoucherError(null)
    setAppliedVoucher(v)
    setVoucherCodeInput('')
  }

  async function lookupAndApplyVoucher() {
    const code = voucherCodeInput.trim().toUpperCase()
    if (!code) {
      setVoucherError('Enter a voucher code like KV-XXXXXX.')
      return
    }
    setCheckingVoucher(true)
    setVoucherError(null)
    try {
      const res = await fetch(`/api/vouchers/validate?code=${encodeURIComponent(code)}`)
      const data = await res.json().catch(() => ({}))
      if (!res.ok || !data?.voucher) {
        setVoucherError(data?.message ?? 'Could not apply that voucher code.')
        return
      }
      applyVoucher(data.voucher as TillVoucher)
    } catch {
      setVoucherError('Could not check voucher right now. Please try again.')
    } finally {
      setCheckingVoucher(false)
    }
  }

  useEffect(() => {
    cartCountRef.current = lines.length
    if (lines.length > 0) setNotice(null)
  }, [lines.length])
  const fee = fulfilment === 'delivery' ? courierBookingFeeCentavos(courierBookedBy) : 0
  const selectedZone = zones.find((z) => z.barangay === form.barangay) ?? null
  const kennkoDeliveryEstimate =
    fulfilment === 'delivery'
      ? pin
        ? kennkoDeliveryEstimateCentavos(ridingDistanceKm({ lat: pin.lat, lng: pin.lng }))
        : selectedZone
          ? Math.round((selectedZone.feeCentavos * KENNKO_DELIVERY_RATE) / 100) * 100
          : null
      : null
  const total = Math.max(0, subtotal - voucherDiscountCentavos) + fee

  const set = (patch: Partial<typeof form>) => {
    setForm((f) => ({ ...f, ...patch }))
    setErrors([])
  }

  function asapManilaIso(): string {
    const leadMs = fulfilment === 'delivery' ? 30 * 60_000 : 15 * 60_000
    const target = new Date(Date.now() + leadMs + 8 * 3_600_000)
    const pad = (n: number) => String(n).padStart(2, '0')
    return `${target.getUTCFullYear()}-${pad(target.getUTCMonth() + 1)}-${pad(target.getUTCDate())}T${pad(target.getUTCHours())}:${pad(target.getUTCMinutes())}+08:00`
  }

  function validateBeforePayment(): string[] {
    const effectiveFulfilAt = scheduled ? form.fulfilAt : asapManilaIso()
    return validateCheckout({
      name: form.name,
      email: form.email,
      phone: form.phone,
      fulfilment,
      address: form.address,
      barangay: form.barangay,
      fulfilAt: effectiveFulfilAt,
      gcashReference: 'TEMP1234',
    })
  }

  function continueToPayment() {
    const problems = validateBeforePayment()
    if (problems.length > 0) {
      setErrors(problems)
      return
    }
    setErrors([])
    setStep('pay')
  }

  function addLine(item: MenuItemWithPrices, result: SheetResult) {
    const price = item.prices.find((p) => p.size === result.size)
    if (!price) return
    const mods = groupsForItem(modifierGroups, item.optionGroupIds)
      .flatMap((g) => g.modifiers)
      .filter((m) => result.modIds.includes(m.id))

    setLines((current) => [
      ...current,
      {
        lineId: crypto.randomUUID(),
        menuItemId: item.id,
        name: item.name,
        size: result.size,
        basePriceCentavos: price.priceCentavos,
        modifiers: mods,
        quantity: result.quantity,
        iceLevel: result.iceLevel,
        iceServe: result.iceServe,
        note: result.note,
      },
    ])
    setEditing(null)
  }

  async function submit() {
    const effectiveFulfilAt = scheduled ? form.fulfilAt : asapManilaIso()
    const effectivePaymentMethod: 'gcash' | 'cash' = fulfilment === 'pickup' ? paymentMethod : 'gcash'
    const problems = validateCheckout({
      name: form.name, email: form.email, phone: form.phone,
      fulfilment, paymentMethod: effectivePaymentMethod,
      address: form.address, barangay: form.barangay,
      fulfilAt: effectiveFulfilAt, gcashReference: form.gcashReference,
    })
    if (effectivePaymentMethod === 'gcash' && !proof) problems.push('Upload your GCash receipt screenshot.')
    if (problems.length > 0) { setErrors(problems); return }
    const proofFile = proof
    if (effectivePaymentMethod === 'gcash' && !proofFile) return

    setErrors([])
    setSubmitting(true)

    const body = new FormData()
    body.set('order', JSON.stringify({
      name: form.name, email: form.email, phone: form.phone,
      fulfilment,
      paymentMethod: effectivePaymentMethod,
      ...(fulfilment === 'delivery' ? { courierBookedBy } : {}),
      address: form.address, barangay: form.barangay,
      fulfilAt: scheduled ? withManilaOffset(form.fulfilAt) : effectiveFulfilAt,
      gcashReference: effectivePaymentMethod === 'gcash' ? form.gcashReference : '',
      note: form.note,
      claimedTotalCentavos: total,
      ...(appliedVoucher ? { voucherCode: appliedVoucher.code } : {}),
      pin: fulfilment === 'delivery' ? pin : null,
      lines: lines.map((l) => ({
        menuItemId: l.menuItemId, size: l.size, quantity: l.quantity,
        modifierIds: l.modifiers.map((m) => m.id),
        iceLevel: l.iceLevel, iceServe: l.iceServe, note: l.note,
      })),
    }))
    if (effectivePaymentMethod === 'gcash' && proofFile) {
      body.set('proof', proofFile)
    }

    try {
      const response = await fetch('/api/orders', { method: 'POST', body })
      const result = await response.json()
      if (!response.ok) {
        if (
          appliedVoucher &&
          (result.code === 'VOUCHER_USED' || result.code === 'ALREADY_USED' || result.code === 'VOUCHER_VOIDED')
        ) {
          setAvailableVouchers((prev) => prev.filter((v) => v.id !== appliedVoucher.id))
          setAppliedVoucher(null)
        }
        setErrors(result.errors ?? ['Something went wrong. Please try again.'])
        return
      }
      setOrderCode(result.orderCode)
      justOrdered.current = true
      setLines([])
      if (appliedVoucher) {
        setAvailableVouchers((prev) => prev.filter((v) => v.id !== appliedVoucher.id))
      }
      setAppliedVoucher(null)
      // The order is placed; the saved checkout details are no longer wanted.
      try { localStorage.removeItem(CHECKOUT_KEY) } catch { /* ignore */ }
      setStep('done', result.orderCode)
    } catch {
      setErrors(['Could not reach the server. Check your connection and try again.'])
    } finally {
      setSubmitting(false)
    }
  }

  if (step === 'done' && orderCode) {
    return (
      <div className="order-main">
        <OrderNav place="menu" signedIn={Boolean(customer)} customerName={customer?.name} />
        <DoneStep
          orderCode={orderCode}
          signedIn={Boolean(customer)}
          cashOnPickup={fulfilment === 'pickup' && paymentMethod === 'cash'}
          onOrderAgain={() => {
            setOrderCode(null)
            setProof(null)
            setPin(null)
            setScheduled(false)
            setPaymentMethod('gcash')
            setForm((f) => ({ ...f, gcashReference: '', note: '', fulfilAt: '' }))
            setStep('menu')
          }}
        />
      </div>
    )
  }

  return (
    <>
      <div className="order-main order-main-nav">
        <OrderNav place="menu" signedIn={Boolean(customer)} customerName={customer?.name} />
        {step !== 'done' ? (
          <StepBar
            current={step}
            onGo={(s) => {
              if (s === 'pay' && step === 'checkout') {
                continueToPayment()
              } else {
                setErrors([])
                setStep(s)
              }
            }}
          />
        ) : null}
      </div>

      {step === 'menu' ? (
        <>
          <header className="order-masthead">
            <div className="order-masthead-inner k-sticker">
              <CatToon coat="ginger" pose="peek" className="perch perch-peek order-perch-left" />
              <CatToon coat="tuxedo" pose="wave" className="perch perch-sit order-perch-right" />
              <div className="masthead-top">
                <span className="order-eyebrow">Pickup or delivery</span>
              </div>
              <h1 className="k-outlined">The Kennko catalog</h1>
              <p>
                Every drink, every size, priced the way it is on the board.
                Tap a size to start your order.
              </p>
            </div>
          </header>

          <div className="order-main">
            {notice ? <p className="order-notice" role="status">{notice}</p> : null}
            <div className="order-search">
              <input
                type="search"
                className="order-search-input"
                value={query}
                placeholder="Search drinks &amp; food…"
                aria-label="Search products"
                onChange={(e) => setQuery(e.target.value)}
              />
              {query ? (
                <button type="button" className="btn btn-secondary order-search-clear" onClick={() => setQuery('')}>
                  Clear
                </button>
              ) : null}
            </div>
            {(() => {
              const q = query.trim().toLowerCase()
              const shownCategories = !q
                ? categories
                : categories
                    .map((cat) =>
                      cat.name.toLowerCase().includes(q)
                        ? cat
                        : { ...cat, items: cat.items.filter((i) => i.name.toLowerCase().includes(q)) },
                    )
                    .filter((cat) => cat.items.length > 0)

              if (q && shownCategories.length === 0) {
                return (
                  <p className="order-notice" role="status">
                    No products match “{query.trim()}”.
                  </p>
                )
              }

              return shownCategories.map((category, index) => (
                <section className="order-cat" key={category.id}>
                  <div className="order-cat-head">
                    <CatToon
                      coat={CATEGORY_CATS[index % CATEGORY_CATS.length].coat}
                      pose={CATEGORY_CATS[index % CATEGORY_CATS.length].pose}
                      className={`perch ${CATEGORY_CATS[index % CATEGORY_CATS.length].spot}`}
                    />
                    <h2>{category.name}</h2>
                    <span className="order-cat-count">
                      {category.items.length}{' '}
                      {category.items.length > 0 && category.items.every((i) => i.prices.every((p) => p.size === 'REG'))
                        ? category.items.length === 1 ? 'item' : 'items'
                        : category.items.length === 1 ? 'drink' : 'drinks'}
                    </span>
                  </div>

                  <div className="drink-grid">
                    {category.items.map((item) => (
                      <DrinkCard
                        key={item.id}
                        item={item}
                        imageUrl={null}
                        onPick={(picked, size) => setEditing({ item: picked, size })}
                      />
                    ))}
                  </div>
                </section>
              ))
            })()}
          </div>
        </>
      ) : null}

      {step === 'checkout' ? (
        <div className="order-main">
        <CheckoutStep
          lines={lines} subtotal={subtotal} voucherDiscountCentavos={voucherDiscountCentavos} fee={fee} total={total}
          customerVouchers={availableVouchers}
          appliedVoucher={appliedVoucher}
          voucherCodeInput={voucherCodeInput}
          setVoucherCodeInput={(v) => { setVoucherCodeInput(v); setVoucherError(null) }}
          voucherError={voucherError}
          checkingVoucher={checkingVoucher}
          onApplyVoucher={applyVoucher}
          onLookupVoucher={lookupAndApplyVoucher}
          onRemoveVoucher={() => { setAppliedVoucher(null); setVoucherError(null) }}
          fulfilment={fulfilment} setFulfilment={(f) => { setFulfilment(f); if (f === 'delivery') setPaymentMethod('gcash'); setErrors([]) }}
          courierBookedBy={courierBookedBy} setCourierBookedBy={(c) => { setCourierBookedBy(c); setErrors([]) }}
          kennkoDeliveryEnabled={kennkoDeliveryEnabled}
          kennkoDeliveryEstimate={kennkoDeliveryEstimate}
          scheduled={scheduled} setScheduled={(v) => { setScheduled(v); if (!v) set({ fulfilAt: '' }); setErrors([]) }}
          zones={zones} form={form} set={set} errors={errors}
          pin={pin} setPin={setPin}
          onBack={() => { setErrors([]); setStep('menu') }}
          onNext={continueToPayment}
          onRemove={(id) => setLines((c) => c.filter((l) => l.lineId !== id))}
        />
        </div>
      ) : null}

      {step === 'pay' ? (
        <div className="order-main">
        <PayStep
          total={total} fulfilment={fulfilment}
          paymentMethod={fulfilment === 'pickup' ? paymentMethod : 'gcash'}
          setPaymentMethod={(m) => { setPaymentMethod(m); setErrors([]) }}
          form={form} set={set} errors={errors}
          proof={proof} setProof={setProof} submitting={submitting}
          onBack={() => setStep('checkout')} onSubmit={submit}
        />
        </div>
      ) : null}

      {editing ? (
        <CustomiseSheet
          item={editing.item}
          initialSize={editing.size}
          groups={modifierGroups}
          onCancel={() => setEditing(null)}
          onAdd={addLine}
        />
      ) : null}

      {lines.length > 0 && step === 'menu' ? (
        <div className="order-cart-bar">
          <span>
            {lines.reduce((n, l) => n + l.quantity, 0)} drink
            {lines.reduce((n, l) => n + l.quantity, 0) === 1 ? '' : 's'} ·{' '}
            <strong>{formatPesos(subtotal)}</strong>
          </span>
          <button onClick={() => setStep('checkout')}>Review order</button>
        </div>
      ) : null}
    </>
  )
}

function CheckoutStep({
  lines, subtotal, voucherDiscountCentavos, fee, total,
  customerVouchers, appliedVoucher, voucherCodeInput, setVoucherCodeInput, voucherError, checkingVoucher,
  onApplyVoucher, onLookupVoucher, onRemoveVoucher,
  fulfilment, setFulfilment, courierBookedBy, setCourierBookedBy, kennkoDeliveryEnabled, kennkoDeliveryEstimate, scheduled, setScheduled, zones, form, set, errors,
  pin, setPin, onBack, onNext, onRemove,
}: {
  lines: CartLine[]
  subtotal: number; voucherDiscountCentavos: number; fee: number; total: number
  customerVouchers: TillVoucher[]
  appliedVoucher: TillVoucher | null
  voucherCodeInput: string
  setVoucherCodeInput: (v: string) => void
  voucherError: string | null
  checkingVoucher: boolean
  onApplyVoucher: (v: TillVoucher) => void
  onLookupVoucher: () => void
  onRemoveVoucher: () => void
  fulfilment: Fulfilment
  setFulfilment: (f: Fulfilment) => void
  courierBookedBy: CourierBookedBy
  setCourierBookedBy: (c: CourierBookedBy) => void
  kennkoDeliveryEnabled: boolean
  kennkoDeliveryEstimate: number | null
  scheduled: boolean
  setScheduled: (v: boolean) => void
  zones: Zone[]
  form: Record<string, string>
  set: (patch: Record<string, string>) => void
  errors: string[]
  pin: SharedPin | null
  setPin: (pin: SharedPin | null) => void
  onBack: () => void; onNext: () => void; onRemove: (lineId: string) => void
}) {
  const count = lines.reduce((n, l) => n + l.quantity, 0)

  return (
    <div className="checkout">
      <div className="checkout-head">
        <button type="button" className="link-back" onClick={onBack}>
          ‹ {backTarget('checkout')?.label}
        </button>
        <h1>Your order</h1>
        <p className="checkout-sub">
          {count} drink{count === 1 ? '' : 's'} · review, then pay with GCash.
        </p>
      </div>

      <div className="checkout-grid">
        <div className="checkout-col">
          <section className="panel">
            <h2 className="panel-title">How do you want it?</h2>
            <div className="chips chips-stacked">
              <button
                type="button"
                aria-pressed={fulfilment === 'pickup'}
                onClick={() => { setFulfilment('pickup'); set({ address: '', barangay: '' }) }}
              >
                <span>Pick it up</span>
                <small>CT. Montalban St., Villa Kananga · no extra charge</small>
              </button>
              <button
                type="button"
                aria-pressed={fulfilment === 'delivery'}
                onClick={() => setFulfilment('delivery')}
              >
                <span>Deliver to me</span>
                <small>Order price only · choose who books the courier</small>
              </button>
            </div>
          </section>

          <section className="panel">
            <h2 className="panel-title">Who is this for?</h2>
            <label className="order-field">
              <span>Name</span>
              <input value={form.name} onChange={(e) => set({ name: e.target.value })}
                     autoComplete="name" required />
            </label>
            <label className="order-field">
              <span>Email</span>
              <input type="email" value={form.email} autoComplete="email"
                     onChange={(e) => set({ email: e.target.value })} required />
              <small className="field-hint">Your confirmation goes here.</small>
            </label>
            <label className="order-field">
              <span>Mobile number</span>
              <input inputMode="tel" autoComplete="tel" placeholder="0912 345 6789"
                     value={form.phone} onChange={(e) => set({ phone: e.target.value })} required />
              <small className="field-hint">
                {fulfilment === 'delivery'
                  ? 'The rider calls this number.'
                  : 'We call if there is a problem with your order.'}
              </small>
            </label>
          </section>

          {fulfilment === 'delivery' ? (
            <section className="panel">
              <h2 className="panel-title">Where are we taking it?</h2>
              <label className="order-field">
                <span>Who books the courier?</span>
                <div className="chips chips-stacked" style={{ marginTop: 6 }}>
                  <button
                    type="button"
                    aria-pressed={courierBookedBy === 'customer'}
                    onClick={() => setCourierBookedBy('customer')}
                  >
                    <span className="courier-option-head">
                      <span>I&apos;ll book my own courier</span>
                      <span className="courier-fee-badge is-free">₱0 fee</span>
                    </span>
                    <small>No extra fee — book Maxim or your rider when ready</small>
                  </button>
                  <button
                    type="button"
                    aria-pressed={courierBookedBy === 'kennko'}
                    onClick={() => setCourierBookedBy('kennko')}
                  >
                    <span className="courier-option-head">
                      <span>Have Kennko book Maxim for me</span>
                      <span className="courier-fee-badge is-paid">+{formatPesos(MAXIM_BOOKING_FEE_CENTAVOS)} fee</span>
                    </span>
                    <small>Added to your order total · rider&apos;s delivery fare is paid separately on arrival</small>
                  </button>
                  {kennkoDeliveryEnabled ? (
                    <button
                      type="button"
                      aria-pressed={courierBookedBy === 'kennko_delivery'}
                      onClick={() => setCourierBookedBy('kennko_delivery')}
                    >
                      <span className="courier-option-head">
                        <span>Kennko Delivery (Kennko staff)</span>
                        <span className="courier-fee-badge is-paid">
                          {kennkoDeliveryEstimate !== null
                            ? `Est. ~${formatPesos(kennkoDeliveryEstimate)}`
                            : '60% of Maxim'}
                        </span>
                      </span>
                      <small>Delivered by Kennko staff · estimate only (not added to total yet, verified by staff)</small>
                    </button>
                  ) : null}
                </div>
                {courierBookedBy === 'kennko' ? (
                  <div className="maxim-fee-callout" role="note">
                    <strong>+{formatPesos(MAXIM_BOOKING_FEE_CENTAVOS)} Maxim booking fee applies</strong>
                    <span>
                      We&apos;ll add {formatPesos(MAXIM_BOOKING_FEE_CENTAVOS)} to your order total for booking the Maxim
                      rider. You&apos;ll still pay the Maxim rider&apos;s delivery fare directly on arrival.
                    </span>
                  </div>
                ) : null}
                {courierBookedBy === 'kennko_delivery' ? (
                  <div className="maxim-fee-callout" role="note">
                    <strong>
                      {kennkoDeliveryEstimate !== null
                        ? `Estimated Kennko Delivery fee: ~${formatPesos(kennkoDeliveryEstimate)}`
                        : 'Kennko Delivery estimate (60% of Maxim rate)'}
                    </strong>
                    <span>
                      {kennkoDeliveryEstimate !== null
                        ? 'Not added to your order total yet — our staff will verify and confirm the final delivery fee with you.'
                        : 'Choose your barangay or pin your location below to see your estimated fee. Not added to your total yet — staff will verify.'}
                    </span>
                  </div>
                ) : null}
              </label>
              <label className="order-field">
                <span>Street address</span>
                <input value={form.address} autoComplete="street-address"
                       onChange={(e) => set({ address: e.target.value })} required />
              </label>
              <label className="order-field">
                <span>Barangay</span>
                <select value={form.barangay}
                        onChange={(e) => set({ barangay: e.target.value })} required>
                  <option value="">Choose your barangay…</option>
                  {zones.map((z) => (
                    <option key={z.barangay} value={z.barangay}>
                      {z.barangay}
                    </option>
                  ))}
                </select>
                <small className="field-hint">
                  Not listed? Kennko does not deliver there yet — pick up instead.
                </small>
              </label>

              <LocationPin pin={pin} onPin={setPin} onClear={() => setPin(null)} />
            </section>
          ) : null}

          <section className="panel">
            <h2 className="panel-title">
              {fulfilment === 'delivery' ? 'When should it arrive?' : 'When are you collecting?'}
            </h2>
            <div className="chips chips-stacked" style={{ marginBottom: 12 }}>
              <button
                type="button"
                aria-pressed={!scheduled}
                onClick={() => setScheduled(false)}
              >
                <span>{fulfilment === 'delivery' ? 'Deliver now' : 'Pick up now'}</span>
                <small>We prepare it as soon as your GCash payment is confirmed</small>
              </button>
              <button
                type="button"
                aria-pressed={scheduled}
                onClick={() => setScheduled(true)}
              >
                <span>{fulfilment === 'delivery' ? 'Deliver at a specific date & time' : 'Pick up at a specific date & time'}</span>
                <small>Schedule ahead for later today or another day</small>
              </button>
            </div>
            {scheduled ? (
              <label className="order-field">
                <span>Date and time</span>
                <input type="datetime-local" value={form.fulfilAt}
                       onChange={(e) => set({ fulfilAt: e.target.value })} required />
              </label>
            ) : null}
            <label className="order-field">
              <span>Anything else about the order? (optional)</span>
              <textarea value={form.note} rows={2}
                        placeholder="Ring the gate, leave with the guard…"
                        onChange={(e) => set({ note: e.target.value })} />
            </label>
          </section>
        </div>

        <aside className="checkout-rail">
          <section className="panel panel-summary">
            <h2 className="panel-title">Order summary</h2>

            <ul className="summary-lines">
              {lines.map((line) => (
                <li key={line.lineId}>
                  <div className="summary-qty">{line.quantity}×</div>
                  <div className="summary-detail">
                    <strong>{line.name}</strong>
                    <span>{line.size} · {SIZE_VOLUMES[line.size]}</span>
                    {line.modifiers.length > 0 ? (
                      <span>{line.modifiers.map((m) => m.name).join(', ')}</span>
                    ) : null}
                    {iceSummary(line.iceLevel, line.iceServe) ? (
                      <span>{iceSummary(line.iceLevel, line.iceServe)}</span>
                    ) : null}
                    {line.note ? <em>“{line.note}”</em> : null}
                  </div>
                  <div className="summary-money">
                    {formatPesos(lineTotal(line))}
                    <button type="button" onClick={() => onRemove(line.lineId)}
                            aria-label={`Remove ${line.name}`}>
                      Remove
                    </button>
                  </div>
                </li>
              ))}
            </ul>

            <div style={{ margin: '12px 0', padding: '10px 0', borderTop: '1px solid #e5e7eb', borderBottom: '1px solid #e5e7eb' }}>
              <div style={{ fontSize: '0.88rem', fontWeight: 700, marginBottom: 6 }}>Voucher</div>
              {customerVouchers.length > 0 ? (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 8 }}>
                  {customerVouchers.map((v) => {
                    const active = appliedVoucher?.id === v.id
                    return (
                      <button
                        key={v.id}
                        type="button"
                        className="quiet-btn"
                        style={{
                          padding: '6px 10px',
                          fontSize: '0.82rem',
                          borderRadius: 8,
                          border: active ? '2px solid #0055FF' : '1px solid #cbd5e1',
                          background: active ? '#eef4ff' : '#fff',
                          color: active ? '#0055FF' : 'inherit',
                          fontWeight: active ? 700 : 500,
                        }}
                        onClick={() => (active ? onRemoveVoucher() : onApplyVoucher(v))}
                      >
                        {active ? `✓ ${v.name}` : `${v.name} (${formatVoucherBenefit(v.discountKind, v.discountValue)})`}
                      </button>
                    )
                  })}
                </div>
              ) : null}
              <div style={{ display: 'flex', gap: 6 }}>
                <input
                  value={voucherCodeInput}
                  onChange={(e) => setVoucherCodeInput(e.target.value.toUpperCase())}
                  placeholder="Voucher code (KV-XXXXXX)"
                  style={{ flex: 1, padding: '8px 10px', borderRadius: 8, border: '1px solid #cbd5e1', fontSize: '0.9rem' }}
                />
                <button
                  type="button"
                  className="quiet-btn"
                  disabled={checkingVoucher}
                  onClick={onLookupVoucher}
                  style={{ padding: '8px 12px', borderRadius: 8, border: '1px solid #0055FF', color: '#0055FF', fontWeight: 700 }}
                >
                  {checkingVoucher ? '…' : 'Apply'}
                </button>
              </div>
              {appliedVoucher ? (
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 6, fontSize: '0.85rem', color: '#0055FF' }}>
                  <span>Applied: <strong>{appliedVoucher.name}</strong> ({appliedVoucher.code})</span>
                  <button type="button" onClick={onRemoveVoucher} style={{ background: 'none', border: 'none', color: '#dc2626', cursor: 'pointer', fontWeight: 600 }}>
                    Remove
                  </button>
                </div>
              ) : null}
              {voucherError ? (
                <div className="order-error" role="alert" style={{ marginTop: 6, padding: '6px 10px', fontSize: '0.84rem' }}>
                  {voucherError}
                </div>
              ) : null}
            </div>

            <div className="order-total"><span>Subtotal</span><span>{formatPesos(subtotal)}</span></div>
            {voucherDiscountCentavos > 0 && appliedVoucher ? (
              <div className="order-total" style={{ color: '#0055FF' }}>
                <span>Voucher ({appliedVoucher.name})</span>
                <span>-{formatPesos(voucherDiscountCentavos)}</span>
              </div>
            ) : null}
            {fulfilment === 'delivery' ? (
              <div
                className={`order-total${
                  courierBookedBy === 'kennko' || courierBookedBy === 'kennko_delivery' ? ' is-fee-highlight' : ''
                }`}
              >
                <span>
                  {courierBookedBy === 'kennko'
                    ? 'Maxim booking fee'
                    : courierBookedBy === 'kennko_delivery'
                      ? 'Kennko Delivery (est.)'
                      : 'Courier'}
                  <small className="fee-basis">
                    {courierBookedBy === 'kennko'
                      ? 'Kennko books Maxim · rider fare paid on arrival'
                      : courierBookedBy === 'kennko_delivery'
                        ? '60% of Maxim · not added to total yet (staff to verify)'
                        : 'You book your own courier · no fee'}
                  </small>
                </span>
                <span
                  className={
                    courierBookedBy === 'kennko' || courierBookedBy === 'kennko_delivery'
                      ? 'maxim-fee-amount'
                      : undefined
                  }
                >
                  {courierBookedBy === 'kennko_delivery'
                    ? kennkoDeliveryEstimate !== null
                      ? `~${formatPesos(kennkoDeliveryEstimate)}`
                      : 'TBD'
                    : fee > 0
                      ? `+${formatPesos(fee)}`
                      : 'Free'}
                </span>
              </div>
            ) : null}
            <div className="order-total grand">
              <span>Total</span><span>{formatPesos(total)}</span>
            </div>

            {errors.length > 0 ? (
              <div className="order-error" role="alert">
                {errors.map((e) => <div key={e}>{e}</div>)}
              </div>
            ) : null}

            <button type="button" className="sheet-add" onClick={onNext}>
              Continue to payment
            </button>
          </section>
        </aside>
      </div>
    </div>
  )
}

function PayStep({
  total, fulfilment, paymentMethod, setPaymentMethod, form, set, errors, proof, setProof, submitting, onBack, onSubmit,
}: {
  total: number
  fulfilment: Fulfilment
  paymentMethod: 'gcash' | 'cash'
  setPaymentMethod: (m: 'gcash' | 'cash') => void
  form: Record<string, string>
  set: (patch: Record<string, string>) => void
  errors: string[]
  proof: File | null
  setProof: (f: File | null) => void
  submitting: boolean
  onBack: () => void
  onSubmit: () => void
}) {
  const isCash = fulfilment === 'pickup' && paymentMethod === 'cash'
  return (
    <>
      <button type="button" className="link-back" onClick={onBack} disabled={submitting}>
        ‹ {backTarget('pay')?.label}
      </button>
      <h1>{isCash ? `Pay ${formatPesos(total)} on pickup` : `Pay ${formatPesos(total)} with GCash`}</h1>

      {fulfilment === 'pickup' ? (
        <div className="order-choice" role="group" aria-label="Payment method">
          <button
            type="button"
            aria-pressed={paymentMethod === 'gcash'}
            disabled={submitting}
            onClick={() => setPaymentMethod('gcash')}
          >
            GCash
          </button>
          <button
            type="button"
            aria-pressed={paymentMethod === 'cash'}
            disabled={submitting}
            onClick={() => setPaymentMethod('cash')}
          >
            Cash on pickup
          </button>
        </div>
      ) : null}

      {isCash ? (
        <div className="order-card">
          <p>
            Pay <strong>{formatPesos(total)}</strong> in cash at the counter when you pick up your order.
            No screenshot or reference number needed — we will start preparing your order once submitted.
          </p>
        </div>
      ) : (
        <>
          <div className="order-card">
            <img className="order-qr" src="/gcash-qr.png" alt="GCash QR code" />
            <p>Send exactly <strong>{formatPesos(total)}</strong>, then enter the reference number below.</p>
          </div>

          <div className="order-card">
            <label className="order-field">
              <span>GCash reference number</span>
              <input value={form.gcashReference}
                     onChange={(e) => set({ gcashReference: e.target.value })} required />
            </label>
            <label className="order-field">
              <span>Receipt screenshot</span>
              <input type="file" accept="image/jpeg,image/png,image/webp"
                     onChange={(e) => setProof(e.target.files?.[0] ?? null)} required />
            </label>
            {proof ? <p>Attached: {proof.name}</p> : null}
          </div>
        </>
      )}

      {errors.length > 0 ? (
        <div className="order-error" role="alert">
          {errors.map((e) => <div key={e}>{e}</div>)}
        </div>
      ) : null}

      <div className="order-choice">
        <button aria-pressed onClick={onSubmit} disabled={submitting}>
          {submitting ? 'Submitting…' : 'Submit order'}
        </button>
      </div>
    </>
  )
}

function DoneStep({
  orderCode,
  signedIn,
  cashOnPickup,
  onOrderAgain,
}: {
  orderCode: string
  signedIn: boolean
  cashOnPickup: boolean
  onOrderAgain: () => void
}) {
  const [copied, setCopied] = useState(false)

  async function copy() {
    try {
      await navigator.clipboard.writeText(orderCode)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      // Clipboard is blocked in some contexts; the code is on screen anyway.
    }
  }

  return (
    <div className="done">
      <CatToon coat="calico" pose="wave" className="perch perch-sit perch-right" />
      <div className="done-mark" aria-hidden="true">✓</div>
      <h1>Order received</h1>
      <p className="done-sub">Keep this code — it is how you and the cafe find your order.</p>

      <div className="done-code">
        <strong>{orderCode}</strong>
        <button type="button" onClick={copy}>
          {copied ? 'Copied' : 'Copy'}
        </button>
      </div>

      {cashOnPickup ? (
        <p className="order-note">
          <strong>Cash on pickup.</strong> Your order has been sent to the bar. Pay in cash
          at the counter when you pick up your drinks.
        </p>
      ) : (
        <p className="order-note">
          <strong>Not confirmed yet.</strong> A barista still has to check your GCash
          payment against the app. You will get a confirmation email once they do —
          please do not travel here or expect delivery before that.
        </p>
      )}

      <div className="done-actions">
        <a className="sheet-add" href={`/order/${orderCode}`}>
          Track this order
        </a>
        <a className="done-secondary" href={signedIn ? '/orders' : '/account'}>
          {signedIn ? 'My orders' : 'Sign in'}
        </a>
        <button type="button" className="done-secondary" onClick={onOrderAgain}>
          Order again
        </button>
      </div>

      <NotifyButton orderCode={orderCode} />

      {signedIn ? null : (
        <p className="done-links">
          Sign in with Google to find this order later without the code.
        </p>
      )}
    </div>
  )
}
