'use client'

import { useState, useTransition } from 'react'
import { formatPesos, formatVoucherBenefit, type CustomerVoucherView, type VoucherDiscountKind, type VoucherView } from '@kennko/core'
import {
  applyVoucherAction,
  createVoucherAction,
  deleteVoucherAction,
  lookupVoucherAction,
  saveVoucherAction,
  type VoucherForm,
} from '@/app/admin/vouchers/actions'

function discountText(kind: VoucherDiscountKind, value: number): string {
  return formatVoucherBenefit(kind, value)
}

/** Shows implied cashback rate against 1 order pt = ₱50 spent so the owner can calibrate voucher point costs. */
function scaleHint(kind: VoucherDiscountKind, value: number, pointsCost: number): string {
  const spendPesos = pointsCost * 50
  if (kind === 'amount') {
    const pct = spendPesos > 0 ? ((value / 100 / spendPesos) * 100).toFixed(1) : '0'
    return `Requires ₱${spendPesos.toLocaleString()} spend (~${pct}% return)`
  }
  return `Requires ₱${spendPesos.toLocaleString()} spend`
}

export function VouchersManager({
  vouchers,
  redeemed,
  isOwner,
}: {
  vouchers: VoucherView[]
  redeemed: CustomerVoucherView[]
  isOwner: boolean
}) {
  const [codeQuery, setCodeQuery] = useState('')
  const [found, setFound] = useState<CustomerVoucherView | null>(null)
  const [lookupError, setLookupError] = useState<string | null>(null)
  const [applyNote, setApplyNote] = useState('')
  const [applyMsg, setApplyMsg] = useState<string | null>(null)

  const [newForm, setNewForm] = useState<VoucherForm>({
    name: '',
    description: '',
    discountKind: 'amount',
    discountInput: '20',
    pointsCost: '40',
    minOrderPesos: '100',
    isActive: true,
  })
  const [createMsg, setCreateMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const [pending, start] = useTransition()

  function onLookup(e: React.FormEvent) {
    e.preventDefault()
    setLookupError(null)
    setApplyMsg(null)
    start(async () => {
      const res = await lookupVoucherAction(codeQuery)
      if (res.ok) setFound(res.voucher)
      else {
        setFound(null)
        setLookupError(res.message)
      }
    })
  }

  function onApply(id: string, code: string) {
    setApplyMsg(null)
    start(async () => {
      const res = await applyVoucherAction(id, applyNote)
      if (res.ok) {
        setApplyMsg(`Applied voucher ${code}.`)
        setApplyNote('')
        if (found?.id === id) setFound({ ...found, status: 'used' })
      } else {
        setLookupError(res.message)
      }
    })
  }

  function onCreate(e: React.FormEvent) {
    e.preventDefault()
    setCreateMsg(null)
    start(async () => {
      const res = await createVoucherAction(newForm)
      if (res.ok) {
        setCreateMsg({ ok: true, text: `Created "${newForm.name.trim()}".` })
        setNewForm({
          name: '',
          description: '',
          discountKind: 'amount',
          discountInput: '20',
          pointsCost: '40',
          minOrderPesos: '100',
          isActive: true,
        })
      } else {
        setCreateMsg({ ok: false, text: res.message })
      }
    })
  }

  return (
    <div style={{ display: 'grid', gap: 24 }}>
      <section className="section-card">
        <h2>Apply a customer voucher</h2>
        <p className="report-note">
          Enter the customer&apos;s voucher code (e.g. <code>KV-7F3K9Q</code>) to verify and mark it used.
        </p>
        <form onSubmit={onLookup} style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 10 }}>
          <input
            className="admin-input"
            placeholder="KV-XXXXXX"
            value={codeQuery}
            onChange={(e) => setCodeQuery(e.target.value)}
            style={{ maxWidth: 220, textTransform: 'uppercase' }}
          />
          <button type="submit" className="btn btn-primary" disabled={pending || !codeQuery.trim()}>
            Look up
          </button>
        </form>
        {lookupError ? <p className="admin-error" role="alert" style={{ marginTop: 8 }}>{lookupError}</p> : null}
        {applyMsg ? <p className="admin-notice" role="status" style={{ marginTop: 8 }}>{applyMsg}</p> : null}

        {found ? (
          <div className="section-card" style={{ marginTop: 12, background: '#f5f8ff' }}>
            <p style={{ margin: 0 }}>
              <strong>{found.code}</strong> · {found.name} ({discountText(found.discountKind, found.discountValue)})
              {' · '}
              <span className="report-pill">{found.status}</span>
            </p>
            <p className="report-note" style={{ margin: '6px 0' }}>
              Customer: {found.customerName ?? 'Customer'} {found.customerCode ? `(${found.customerCode})` : ''}
              {found.minOrderCentavos > 0 ? ` · Min. order ${formatPesos(found.minOrderCentavos)}` : ''}
            </p>
            {found.status === 'active' ? (
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
                <input
                  className="admin-input"
                  placeholder="Optional note (e.g. Order #14)"
                  value={applyNote}
                  onChange={(e) => setApplyNote(e.target.value)}
                  style={{ maxWidth: 260 }}
                />
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={pending}
                  onClick={() => onApply(found.id, found.code)}
                >
                  Apply &amp; mark used
                </button>
              </div>
            ) : null}
          </div>
        ) : null}
      </section>

      {isOwner ? (
        <section className="section-card">
          <h2>Create a voucher</h2>
          <p className="report-note">
            Order points are earned at <strong>1 pt per ₱50 spent</strong> (plus tagged story bonus).
            As a guide, <strong>8 pts for ₱20 off</strong> is a ~5% return (on top of the 10-stamp free drink).
          </p>
          <form onSubmit={onCreate} style={{ display: 'grid', gap: 10, maxWidth: 520, marginTop: 10 }}>
            <label>
              <span>Name</span>
              <input
                className="admin-input"
                placeholder="e.g. ₱30 Off Iced Drinks"
                value={newForm.name}
                onChange={(e) => setNewForm((f) => ({ ...f, name: e.target.value }))}
                required
              />
            </label>
            <label>
              <span>Description (optional)</span>
              <input
                className="admin-input"
                placeholder="Short note shown to customers"
                value={newForm.description}
                onChange={(e) => setNewForm((f) => ({ ...f, description: e.target.value }))}
              />
            </label>
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
              <label style={{ flex: 1, minWidth: 130 }}>
                <span>Discount type</span>
                <select
                  className="admin-input"
                  value={newForm.discountKind}
                  onChange={(e) => setNewForm((f) => ({ ...f, discountKind: e.target.value as 'amount' | 'percent' }))}
                >
                  <option value="amount">Fixed peso off (₱)</option>
                  <option value="percent">Percent off (%)</option>
                </select>
              </label>
              <label style={{ flex: 1, minWidth: 110 }}>
                <span>{newForm.discountKind === 'percent' ? 'Percent (1–100)' : 'Amount (₱)'}</span>
                <input
                  className="admin-input"
                  inputMode="numeric"
                  value={newForm.discountInput}
                  onChange={(e) => setNewForm((f) => ({ ...f, discountInput: e.target.value }))}
                  required
                />
              </label>
              <label style={{ flex: 1, minWidth: 110 }}>
                <span>Order pts cost</span>
                <input
                  className="admin-input"
                  inputMode="numeric"
                  value={newForm.pointsCost}
                  onChange={(e) => setNewForm((f) => ({ ...f, pointsCost: e.target.value }))}
                  required
                />
              </label>
              <label style={{ flex: 1, minWidth: 110 }}>
                <span>Min order (₱)</span>
                <input
                  className="admin-input"
                  inputMode="numeric"
                  value={newForm.minOrderPesos}
                  onChange={(e) => setNewForm((f) => ({ ...f, minOrderPesos: e.target.value }))}
                />
              </label>
            </div>
            {createMsg ? (
              <p className={createMsg.ok ? 'admin-notice' : 'admin-error'} role="status">{createMsg.text}</p>
            ) : null}
            <div>
              <button type="submit" className="btn btn-primary" disabled={pending}>
                Create voucher
              </button>
            </div>
          </form>
        </section>
      ) : null}

      <section className="section-card">
        <h2>Voucher catalogue ({vouchers.length})</h2>
        <div className="attention-list" style={{ marginTop: 10 }}>
          {vouchers.map((v) => (
            <VoucherEditRow key={v.id} voucher={v} isOwner={isOwner} />
          ))}
        </div>
      </section>

      <section className="section-card">
        <h2>Recent redeemed vouchers</h2>
        {redeemed.length === 0 ? (
          <p className="report-note">No vouchers redeemed yet.</p>
        ) : (
          <div className="attention-list" style={{ marginTop: 10 }}>
            {redeemed.map((cv) => (
              <div key={cv.id} className="section-card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                <div>
                  <strong>{cv.code}</strong> · {cv.name} ({discountText(cv.discountKind, cv.discountValue)})
                  <div className="report-note" style={{ margin: 0 }}>
                    {cv.customerName ?? 'Customer'} {cv.customerCode ? `(${cv.customerCode})` : ''} · {cv.pointsSpent} pts · {cv.status}
                  </div>
                </div>
                {cv.status === 'active' ? (
                  <button
                    type="button"
                    className="btn btn-secondary"
                    disabled={pending}
                    onClick={() => onApply(cv.id, cv.code)}
                  >
                    Apply
                  </button>
                ) : (
                  <span className="report-pill">{cv.status}</span>
                )}
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  )
}

function VoucherEditRow({ voucher, isOwner }: { voucher: VoucherView; isOwner: boolean }) {
  const [form, setForm] = useState<VoucherForm>({
    name: voucher.name,
    description: voucher.description,
    discountKind: voucher.discountKind === 'percent' ? 'percent' : 'amount',
    discountInput: voucher.discountKind === 'percent' ? String(voucher.discountValue) : String(Math.round(voucher.discountValue / 100)),
    pointsCost: String(voucher.pointsCost),
    minOrderPesos: String(Math.round(voucher.minOrderCentavos / 100)),
    isActive: voucher.isActive,
  })
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const [pending, start] = useTransition()

  function save() {
    setMsg(null)
    start(async () => {
      const res = await saveVoucherAction(voucher.id, form)
      setMsg({ ok: res.ok, text: res.ok ? 'Saved.' : res.message })
    })
  }

  function remove() {
    setMsg(null)
    start(async () => {
      const res = await deleteVoucherAction(voucher.id)
      if (!res.ok) setMsg({ ok: false, text: res.message })
    })
  }

  return (
    <div className="section-card" style={{ display: 'grid', gap: 8 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
        <strong>{voucher.name}</strong>
        <span className="report-note" style={{ margin: 0 }}>
          {discountText(voucher.discountKind, voucher.discountValue)} · {voucher.pointsCost} order pts ·{' '}
          {scaleHint(voucher.discountKind, voucher.discountValue, voucher.pointsCost)}
        </span>
      </div>
      {isOwner ? (
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <input
            className="admin-input"
            aria-label="Voucher name"
            value={form.name}
            onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
            style={{ maxWidth: 200 }}
          />
          <input
            className="admin-input"
            aria-label="Order points cost"
            inputMode="numeric"
            value={form.pointsCost}
            onChange={(e) => setForm((f) => ({ ...f, pointsCost: e.target.value }))}
            style={{ maxWidth: 90 }}
          />
          <label style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
            <input
              type="checkbox"
              checked={form.isActive}
              onChange={(e) => setForm((f) => ({ ...f, isActive: e.target.checked }))}
            />
            Active
          </label>
          <button type="button" className="btn btn-secondary" disabled={pending} onClick={save}>
            {pending ? 'Saving…' : 'Save'}
          </button>
          <button type="button" className="btn btn-secondary" disabled={pending} onClick={remove}>
            Delete
          </button>
          {msg ? <span className={msg.ok ? 'report-note' : 'admin-error'}>{msg.text}</span> : null}
        </div>
      ) : null}
    </div>
  )
}
