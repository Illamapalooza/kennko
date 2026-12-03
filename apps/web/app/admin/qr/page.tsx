import QRCode from 'qrcode'
import { requireStaff } from '@/lib/auth/session'
import { staffFetch } from '@/lib/api/client'
import { PrintableCheckinQr } from '@/components/admin/PrintableCheckinQr'
import './qr.css'

export const dynamic = 'force-dynamic'

async function loadQrUrl(): Promise<string | null> {
  try {
    const res = await staffFetch('/v1/checkin/qr')
    if (!res.ok) return null
    const body = (await res.json()) as { url?: unknown }
    return typeof body.url === 'string' ? body.url : null
  } catch {
    return null
  }
}

export default async function AdminCheckinQrPage() {
  await requireStaff()
  const url = await loadQrUrl()

  if (!url) {
    return (
      <>
        <h1>Check-in QR</h1>
        <p className="admin-error" role="alert">
          Couldn&apos;t load the static check-in QR. Refresh to try again.
        </p>
      </>
    )
  }

  const [svg, pngDataUrl] = await Promise.all([
    QRCode.toString(url, { type: 'svg', errorCorrectionLevel: 'M', margin: 2, color: { dark: '#0a0a0a', light: '#ffffff' } }),
    QRCode.toDataURL(url, { errorCorrectionLevel: 'M', margin: 3, width: 1200, color: { dark: '#0a0a0a', light: '#ffffff' } }),
  ])

  return (
    <>
      <div className="qr-no-print">
        <h1>Check-in QR</h1>
        <p className="report-note">
          This static QR code never expires and matches the QR shown on the POS till and projector wall. Print it for
          the counter or table tents, or download the PNG/SVG for custom signage.
        </p>
      </div>
      <PrintableCheckinQr url={url} svg={svg} pngDataUrl={pngDataUrl} />
    </>
  )
}
