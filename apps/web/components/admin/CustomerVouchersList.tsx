'use client'

import { useState, useTransition } from 'react'
import { formatVoucherBenefit, type CustomerVoucherView } from '@kennko/core'
import {
  applyVoucherAction,
  deleteCustomerVoucherAction,
  disableCustomerVoucherAction,
  restoreCustomerVoucherAction,
} from '@/app/admin/vouchers/actions'
import { manilaStamp } from '@/app/admin/reports/dates'

function voucherSource(v: CustomerVoucherView): string {
  if (v.stampMilestone === 5) return 'Stamp card (5th)'
  if (v.stampMilestone === 10) return 'Stamp card (10th)'
  if (v.pointsSpent === 0 && v.voucherId === null) return 'Stamp card bonus'
  return `${v.pointsSpent} pts`
}

export function CustomerVouchersList({
  vouchers: initial,
  canManage = false,
  isOwner = false,
}: {
  vouchers: CustomerVoucherView[]
  canManage?: boolean
  isOwner?: boolean
}) {
  const [list, setList] = useState(initial)
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const [pending, start] = useTransition()

  function onApply(v: CustomerVoucherView) {
    setMsg(null)
    start(async () => {
      const res = await applyVoucherAction(v.id)
      if (res.ok) {
        setList((prev) =>
          prev.map((item) =>
            item.id === v.id ? { ...item, status: 'used', usedAt: new Date().toISOString() } : item,
          ),
        )
        setMsg({ ok: true, text: `Applied voucher ${v.code}.` })
      } else {
        setMsg({ ok: false, text: res.message })
      }
    })
  }

  function onDisable(v: CustomerVoucherView) {
    setMsg(null)
    start(async () => {
      const res = await disableCustomerVoucherAction(v.id)
      if (res.ok) {
        setList((prev) =>
          prev.map((item) =>
            item.id === v.id
              ? { ...item, status: 'voided', usedAt: new Date().toISOString(), usedNote: 'Disabled by admin' }
              : item,
          ),
        )
        setMsg({ ok: true, text: `Disabled voucher ${v.code}.` })
      } else {
        setMsg({ ok: false, text: res.message })
      }
    })
  }

  function onRestore(v: CustomerVoucherView) {
    setMsg(null)
    start(async () => {
      const res = await restoreCustomerVoucherAction(v.id)
      if (res.ok) {
        setList((prev) =>
          prev.map((item) =>
            item.id === v.id
              ? { ...item, status: 'active', usedAt: null, usedNote: null, usedTicket: null }
              : item,
          ),
        )
        setMsg({ ok: true, text: `Restored voucher ${v.code} to active.` })
      } else {
        setMsg({ ok: false, text: res.message })
      }
    })
  }

  function onDelete(v: CustomerVoucherView) {
    setMsg(null)
    start(async () => {
      const res = await deleteCustomerVoucherAction(v.id)
      if (res.ok) {
        setList((prev) => prev.filter((item) => item.id !== v.id))
        setConfirmDeleteId(null)
        setMsg({ ok: true, text: `Deleted voucher ${v.code}.` })
      } else {
        setMsg({ ok: false, text: res.message })
      }
    })
  }

  if (list.length === 0) return <p>No vouchers yet.</p>

  return (
    <div className="section-card report-scroll">
      {msg ? (
        <p className={msg.ok ? 'admin-notice' : 'admin-error'} role="status" style={{ marginTop: 0 }}>
          {msg.text}
        </p>
      ) : null}
      <table className="report-table" aria-label="Customer vouchers">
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
          {list.map((v) => (
            <tr key={v.id}>
              <td><code>{v.code}</code></td>
              <td>
                <strong>{v.name}</strong>
                <div className="report-note" style={{ margin: 0 }}>
                  {formatVoucherBenefit(v.discountKind, v.discountValue)}
                </div>
              </td>
              <td>{voucherSource(v)}</td>
              <td><span className="report-pill">{v.status}</span></td>
              <td>{manilaStamp(v.redeemedAt)}</td>
              <td>
                {v.usedAt ? manilaStamp(v.usedAt) : '—'}
                {v.usedTicket || v.usedNote ? (
                  <div className="report-note" style={{ margin: 0 }}>
                    {[v.usedTicket, v.usedNote].filter(Boolean).join(' · ')}
                  </div>
                ) : null}
              </td>
              <td>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                  {v.status === 'active' ? (
                    <>
                      <button
                        type="button"
                        className="btn btn-secondary"
                        disabled={pending}
                        onClick={() => onApply(v)}
                      >
                        Apply
                      </button>
                      {canManage ? (
                        <button
                          type="button"
                          className="btn btn-secondary"
                          disabled={pending}
                          onClick={() => onDisable(v)}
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
                      onClick={() => onRestore(v)}
                    >
                      Restore
                    </button>
                  ) : null}
                  {isOwner ? (
                    confirmDeleteId === v.id ? (
                      <>
                        <button
                          type="button"
                          className="btn btn-danger"
                          disabled={pending}
                          onClick={() => onDelete(v)}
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
                        onClick={() => setConfirmDeleteId(v.id)}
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
  )
}
