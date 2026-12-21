'use client'

import { useState, useTransition } from 'react'
import { formatPesos, formatVoucherBenefit, type CustomerVoucherView, type VoucherView } from '@kennko/core'
import { redeemVoucher } from '@/app/account/cat-actions'

export function VouchersPanel({
  orderPoints,
  catalogue,
  redeemed,
}: {
  orderPoints: number
  catalogue: VoucherView[]
  redeemed: CustomerVoucherView[]
}) {
  const [confirming, setConfirming] = useState<string | null>(null)
  const [claimedLocal, setClaimedLocal] = useState<Record<string, 'active'>>({})
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)
  const [pending, start] = useTransition()

  function redeem(id: string) {
    setMessage(null)
    start(async () => {
      const r = await redeemVoucher(id)
      setConfirming(null)
      if (r.ok) {
        setClaimedLocal((prev) => ({ ...prev, [id]: 'active' }))
      }
      setMessage({
        ok: r.ok,
        text: r.ok
          ? r.code
            ? `Voucher redeemed! Show code ${r.code} at the counter.`
            : 'Voucher redeemed!'
          : r.message,
      })
    })
  }

  const activeMine = redeemed.filter((v) => v.status === 'active')
  const usedMine = redeemed.filter((v) => v.status !== 'active').slice(0, 5)
  const claimedStatusByVoucher = new Map<string, 'active' | 'used'>()
  for (const r of redeemed) {
    if (r.voucherId && r.status !== 'voided') {
      claimedStatusByVoucher.set(r.voucherId, r.status === 'active' ? 'active' : 'used')
    }
  }
  for (const [id, st] of Object.entries(claimedLocal)) {
    if (!claimedStatusByVoucher.has(id)) claimedStatusByVoucher.set(id, st)
  }

  return (
    <section className="panel account-card" aria-labelledby="vouchers-h">
      <h2 className="panel-title" id="vouchers-h">Vouchers</h2>
      <p className="cat-points">Order points: <strong>{orderPoints}</strong></p>
      <p className="account-guest" style={{ marginTop: -6 }}>
        Earned from orders (1 pt per ₱50) &amp; daily bonuses. Order points redeem vouchers; arcade points buy cat cosmetics.
      </p>

      {message ? (
        <p className={message.ok ? 'account-note' : 'order-error'} role="status">
          {message.text}
        </p>
      ) : null}

      {activeMine.length > 0 ? (
        <div style={{ marginTop: 14 }}>
          <h3 style={{ fontSize: '0.95rem', marginBottom: 8 }}>Your active vouchers</h3>
          <div style={{ display: 'grid', gap: 8 }}>
            {activeMine.map((v) => (
              <div
                key={v.id}
                style={{
                  border: '1px solid #d7e3ff',
                  background: '#f5f8ff',
                  borderRadius: 10,
                  padding: '10px 12px',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: 10,
                  flexWrap: 'wrap',
                }}
              >
                <div>
                  <strong>{v.name}</strong> ({formatVoucherBenefit(v.discountKind, v.discountValue)})
                  {v.minOrderCentavos > 0 ? (
                    <div className="account-guest" style={{ margin: 0 }}>Min. order {formatPesos(v.minOrderCentavos)}</div>
                  ) : null}
                </div>
                <span className="kcode" style={{ fontSize: '0.95rem', margin: 0 }}>{v.code}</span>
              </div>
            ))}
          </div>
          <p className="account-guest" style={{ marginTop: 6 }}>Show your voucher code at the counter so staff can apply it.</p>
        </div>
      ) : null}

      <div style={{ marginTop: 16 }}>
        <h3 style={{ fontSize: '0.95rem', marginBottom: 8 }}>Redeem with order points</h3>
        {catalogue.length === 0 ? (
          <p className="account-guest">No vouchers available right now.</p>
        ) : (
          <div style={{ display: 'grid', gap: 8 }}>
            {catalogue.map((v) => {
              const claimedStatus = claimedStatusByVoucher.get(v.id) ?? null
              const canAfford = orderPoints >= v.pointsCost
              const isConfirming = confirming === v.id && !claimedStatus
              return (
                <div
                  key={v.id}
                  style={{
                    border: '1px solid #e5e7eb',
                    borderRadius: 10,
                    padding: '10px 12px',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: 10,
                    flexWrap: 'wrap',
                  }}
                >
                  <div>
                    <strong>{v.name}</strong> · <span>{v.pointsCost} pts</span>
                    {v.description ? (
                      <div className="account-guest" style={{ margin: 0 }}>{v.description}</div>
                    ) : null}
                  </div>
                  {claimedStatus ? (
                    <span
                      className="account-guest"
                      style={{
                        margin: 0,
                        padding: '6px 12px',
                        borderRadius: 999,
                        border: '1px solid #cbd5e1',
                        background: '#f8fafc',
                        fontWeight: 700,
                      }}
                    >
                      {claimedStatus === 'active' ? 'Claimed' : 'Already used'}
                    </span>
                  ) : isConfirming ? (
                    <div style={{ display: 'flex', gap: 6 }}>
                      <button type="button" className="quiet-btn" disabled={pending} onClick={() => setConfirming(null)}>
                        Cancel
                      </button>
                      <button type="button" className="sheet-add" style={{ padding: '6px 12px', width: 'auto' }} disabled={pending} onClick={() => redeem(v.id)}>
                        {pending ? 'Redeeming…' : `Spend ${v.pointsCost} pts`}
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      className="sheet-add"
                      style={{ padding: '6px 12px', width: 'auto', opacity: canAfford ? 1 : 0.45 }}
                      disabled={pending || !canAfford}
                      onClick={() => setConfirming(v.id)}
                    >
                      {canAfford ? 'Redeem' : `Need ${v.pointsCost - orderPoints} more`}
                    </button>
                  )}
                </div>
              )
            })}
          </div>
        )}
      </div>

      {usedMine.length > 0 ? (
        <div style={{ marginTop: 14 }}>
          <h3 style={{ fontSize: '0.9rem', opacity: 0.75, marginBottom: 6 }}>Recently used</h3>
          <ul className="account-guest" style={{ margin: 0, paddingLeft: 18 }}>
            {usedMine.map((v) => (
              <li key={v.id}>{v.name} ({v.code}) — {v.status}</li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  )
}
