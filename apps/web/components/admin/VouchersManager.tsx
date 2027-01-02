'use client'

import Link from 'next/link'
import { useMemo, useState, useTransition } from 'react'
import { formatPesos, formatVoucherBenefit, type CustomerVoucherView, type VoucherDiscountKind, type VoucherView } from '@kennko/core'
import {
  applyVoucherAction,
  createVoucherAction,
  deleteCustomerVoucherAction,
  deleteVoucherAction,
  disableCustomerVoucherAction,
  lookupVoucherAction,
  restoreCustomerVoucherAction,
  saveVoucherAction,
  type VoucherForm,
} from '@/app/admin/vouchers/actions'
import { manilaStamp } from '@/app/admin/reports/dates'

type VoucherStatusFilter = 'all' | 'active' | 'used' | 'voided'

export type UserVoucherGroup = {
  key: string
  customerId: string | null
  customerName: string
  customerCode: string | null
  activeCount: number
  usedCount: number
  voidedCount: number
  vouchers: CustomerVoucherView[]
}

export function groupVouchersByUser(
  vouchers: CustomerVoucherView[],
  statusFilter: VoucherStatusFilter = 'all',
  query = '',
): UserVoucherGroup[] {
  const q = query.trim().toLowerCase()
  const filtered = vouchers.filter((v) => {
    if (statusFilter !== 'all' && v.status !== statusFilter) return false
    if (!q) return true
    const hay = [v.customerName, v.customerCode, v.code, v.name, v.usedTicket, v.usedNote]
      .filter(Boolean)
      .join(' ')
      .toLowerCase()
    return hay.includes(q)
  })

  const map = new Map<string, UserVoucherGroup>()
  for (const v of filtered) {
    const key = v.customerId ?? v.customerCode ?? v.customerName ?? 'unknown'
    let g = map.get(key)
    if (!g) {
      g = {
        key,
        customerId: v.customerId ?? null,
        customerName: v.customerName ?? 'Customer',
        customerCode: v.customerCode ?? null,
        activeCount: 0,
        usedCount: 0,
        voidedCount: 0,
        vouchers: [],
      }
      map.set(key, g)
    }
    if (v.status === 'active') g.activeCount += 1
    else if (v.status === 'used') g.usedCount += 1
    else g.voidedCount += 1
    g.vouchers.push(v)
  }

  return [...map.values()].sort((a, b) => {
    if (b.activeCount !== a.activeCount) return b.activeCount - a.activeCount
    if (b.vouchers.length !== a.vouchers.length) return b.vouchers.length - a.vouchers.length
    return a.customerName.localeCompare(b.customerName)
  })
}

function voucherSource(v: CustomerVoucherView): string {
  if (v.stampMilestone === 5) return 'Stamp card (5th)'
  if (v.stampMilestone === 10) return 'Stamp card (10th)'
  if (v.pointsSpent === 0 && v.voucherId === null) return 'Stamp card bonus'
  return `${v.pointsSpent} pts`
}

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
  canManage = isOwner,
}: {
  vouchers: VoucherView[]
  redeemed: CustomerVoucherView[]
  isOwner: boolean
  canManage?: boolean
}) {
  const [codeQuery, setCodeQuery] = useState('')
  const [found, setFound] = useState<CustomerVoucherView | null>(null)
  const [lookupError, setLookupError] = useState<string | null>(null)
  const [applyNote, setApplyNote] = useState('')
  const [applyMsg, setApplyMsg] = useState<string | null>(null)
  const [redeemedList, setRedeemedList] = useState<CustomerVoucherView[]>(redeemed)
  const [statusFilter, setStatusFilter] = useState<VoucherStatusFilter>('all')
  const [userQuery, setUserQuery] = useState('')
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null)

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
    setLookupError(null)
    start(async () => {
      const res = await applyVoucherAction(id, applyNote)
      if (res.ok) {
        const usedAt = new Date().toISOString()
        const noteVal = applyNote.trim() || null
        setApplyMsg(`Applied voucher ${code}.`)
        setApplyNote('')
        if (found?.id === id) setFound({ ...found, status: 'used', usedAt, ...(noteVal ? { usedNote: noteVal } : {}) })
        setRedeemedList((prev) =>
          prev.map((item) =>
            item.id === id ? { ...item, status: 'used', usedAt, ...(noteVal ? { usedNote: noteVal } : {}) } : item,
          ),
        )
      } else {
        setLookupError(res.message)
      }
    })
  }

  function onDisableCustomerVoucher(id: string, code: string) {
    setApplyMsg(null)
    setLookupError(null)
    start(async () => {
      const noteVal = applyNote.trim() || 'Disabled by admin'
      const res = await disableCustomerVoucherAction(id, applyNote)
      if (res.ok) {
        const usedAt = new Date().toISOString()
        setApplyMsg(`Disabled voucher ${code}.`)
        setApplyNote('')
        if (found?.id === id) setFound({ ...found, status: 'voided', usedAt, usedNote: noteVal })
        setRedeemedList((prev) =>
          prev.map((item) =>
            item.id === id ? { ...item, status: 'voided', usedAt, usedNote: noteVal } : item,
          ),
        )
      } else {
        setLookupError(res.message)
      }
    })
  }

  function onRestoreCustomerVoucher(id: string, code: string) {
    setApplyMsg(null)
    setLookupError(null)
    start(async () => {
      const res = await restoreCustomerVoucherAction(id)
      if (res.ok) {
        setApplyMsg(`Restored voucher ${code} to active.`)
        if (found?.id === id) setFound({ ...found, status: 'active', usedAt: null, usedNote: null, usedTicket: null })
        setRedeemedList((prev) =>
          prev.map((item) =>
            item.id === id ? { ...item, status: 'active', usedAt: null, usedNote: null, usedTicket: null } : item,
          ),
        )
      } else {
        setLookupError(res.message)
      }
    })
  }

  function onDeleteCustomerVoucher(id: string, code: string) {
    setApplyMsg(null)
    setLookupError(null)
    start(async () => {
      const res = await deleteCustomerVoucherAction(id)
      if (res.ok) {
        setApplyMsg(`Deleted voucher ${code}.`)
        setConfirmDeleteId(null)
        if (found?.id === id) setFound(null)
        setRedeemedList((prev) => prev.filter((item) => item.id !== id))
      } else {
        setLookupError(res.message)
      }
    })
  }

  const counts = useMemo(() => {
    let active = 0
    let used = 0
    let voided = 0
    for (const v of redeemedList) {
      if (v.status === 'active') active += 1
      else if (v.status === 'used') used += 1
      else voided += 1
    }
    return { all: redeemedList.length, active, used, voided }
  }, [redeemedList])

  const userGroups = useMemo(
    () => groupVouchersByUser(redeemedList, statusFilter, userQuery),
    [redeemedList, statusFilter, userQuery],
  )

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
                {canManage ? (
                  <button
                    type="button"
                    className="btn btn-secondary"
                    disabled={pending}
                    onClick={() => onDisableCustomerVoucher(found.id, found.code)}
                  >
                    Disable
                  </button>
                ) : null}
              </div>
            ) : canManage ? (
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
                <button
                  type="button"
                  className="btn btn-secondary"
                  disabled={pending}
                  onClick={() => onRestoreCustomerVoucher(found.id, found.code)}
                >
                  Restore to active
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
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 12, flexWrap: 'wrap' }}>
          <h2 style={{ marginBottom: 4 }}>Customer vouchers by user ({counts.all})</h2>
          <span className="report-note" style={{ margin: 0 }}>
            {counts.active} active · {counts.used} used{counts.voided > 0 ? ` · ${counts.voided} voided` : ''} · {userGroups.length} {userGroups.length === 1 ? 'user' : 'users'} shown
          </span>
        </div>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginTop: 10 }}>
          <input
            className="admin-input"
            aria-label="Filter vouchers by customer, card code, or voucher code"
            placeholder="Search name, KC-…, or KV-…"
            value={userQuery}
            onChange={(e) => setUserQuery(e.target.value)}
            style={{ maxWidth: 260 }}
          />
          {(['all', 'active', 'used', 'voided'] as const).map((status) => (
            <button
              key={status}
              type="button"
              className={statusFilter === status ? 'btn btn-primary' : 'btn btn-secondary'}
              aria-pressed={statusFilter === status}
              onClick={() => setStatusFilter(status)}
            >
              {status === 'all' ? `All (${counts.all})` : `${status[0]!.toUpperCase()}${status.slice(1)} (${counts[status]})`}
            </button>
          ))}
        </div>

        {userGroups.length === 0 ? (
          <p className="report-note" style={{ marginTop: 12 }}>
            {redeemedList.length === 0 ? 'No customer vouchers yet.' : 'No vouchers match this filter.'}
          </p>
        ) : (
          <div className="attention-list" style={{ marginTop: 14 }}>
            {userGroups.map((group) => (
              <article key={group.key} className="section-card" style={{ padding: 14 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginBottom: 10 }}>
                  <div>
                    {group.customerId ? (
                      <Link href={`/admin/customers/${group.customerId}`}>
                        <strong>{group.customerName}</strong>
                      </Link>
                    ) : (
                      <strong>{group.customerName}</strong>
                    )}
                    {group.customerCode ? (
                      <span className="report-note" style={{ marginLeft: 8 }}>{group.customerCode}</span>
                    ) : null}
                  </div>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    {group.activeCount > 0 ? <span className="report-pill">{group.activeCount} active</span> : null}
                    {group.usedCount > 0 ? <span className="report-pill">{group.usedCount} used</span> : null}
                    {group.voidedCount > 0 ? <span className="report-pill">{group.voidedCount} voided</span> : null}
                  </div>
                </div>
                <div className="report-scroll">
                  <table className="report-table" aria-label={`Vouchers for ${group.customerName}`}>
                    <thead>
                      <tr>
                        <th>Code</th>
                        <th>Voucher</th>
                        <th>Source</th>
                        <th>Status</th>
                        <th>Issued</th>
                        <th>Used / Note</th>
                        <th>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {group.vouchers.map((cv) => (
                        <tr key={cv.id}>
                          <td><code>{cv.code}</code></td>
                          <td>
                            <strong>{cv.name}</strong>
                            <div className="report-note" style={{ margin: 0 }}>
                              {discountText(cv.discountKind, cv.discountValue)}
                            </div>
                          </td>
                          <td>{voucherSource(cv)}</td>
                          <td><span className="report-pill">{cv.status}</span></td>
                          <td>{manilaStamp(cv.redeemedAt)}</td>
                          <td>
                            {cv.usedAt ? manilaStamp(cv.usedAt) : '—'}
                            {cv.usedTicket || cv.usedNote ? (
                              <div className="report-note" style={{ margin: 0 }}>
                                {[cv.usedTicket, cv.usedNote].filter(Boolean).join(' · ')}
                              </div>
                            ) : null}
                          </td>
                          <td>
                            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                              {cv.status === 'active' ? (
                                <>
                                  <button
                                    type="button"
                                    className="btn btn-secondary"
                                    disabled={pending}
                                    onClick={() => onApply(cv.id, cv.code)}
                                  >
                                    Apply
                                  </button>
                                  {canManage ? (
                                    <button
                                      type="button"
                                      className="btn btn-secondary"
                                      disabled={pending}
                                      onClick={() => onDisableCustomerVoucher(cv.id, cv.code)}
                                    >
                                      Disable
                                    </button>
                                  ) : null}
                                </>
                              ) : canManage ? (
                                <button
                                  type="button"
                                  className="btn btn-secondary"
                                  disabled={pending}
                                  onClick={() => onRestoreCustomerVoucher(cv.id, cv.code)}
                                >
                                  Restore
                                </button>
                              ) : null}
                              {isOwner ? (
                                confirmDeleteId === cv.id ? (
                                  <>
                                    <button
                                      type="button"
                                      className="btn btn-danger"
                                      disabled={pending}
                                      onClick={() => onDeleteCustomerVoucher(cv.id, cv.code)}
                                    >
                                      Confirm delete
                                    </button>
                                    <button
                                      type="button"
                                      className="btn btn-secondary"
                                      disabled={pending}
                                      onClick={() => setConfirmDeleteId(null)}
                                    >
                                      Cancel
                                    </button>
                                  </>
                                ) : (
                                  <button
                                    type="button"
                                    className="btn btn-secondary"
                                    disabled={pending}
                                    onClick={() => setConfirmDeleteId(cv.id)}
                                  >
                                    Delete
                                  </button>
                                )
                              ) : null}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </article>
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
