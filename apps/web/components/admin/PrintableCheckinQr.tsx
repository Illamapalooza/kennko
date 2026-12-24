'use client'

import { useState } from 'react'

type PrintableCheckinQrProps = {
  url: string
  svg: string
  pngDataUrl: string
}

export function PrintableCheckinQr({ url, svg, pngDataUrl }: PrintableCheckinQrProps) {
  const [copied, setCopied] = useState(false)

  const downloadSvg = () => {
    const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' })
    const href = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = href
    a.download = 'kennko-walk-cat-in-qr.svg'
    a.click()
    URL.revokeObjectURL(href)
  }

  const downloadPng = () => {
    const a = document.createElement('a')
    a.href = pngDataUrl
    a.download = 'kennko-walk-cat-in-qr.png'
    a.click()
  }

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(url)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 2000)
    } catch {
      // clipboard unavailable
    }
  }

  return (
    <div>
      <div className="qr-admin-actions qr-no-print">
        <button type="button" className="btn btn-primary" onClick={() => window.print()}>
          Print QR Card
        </button>
        <button type="button" className="btn btn-secondary" onClick={downloadPng}>
          Download PNG
        </button>
        <button type="button" className="btn btn-secondary" onClick={downloadSvg}>
          Download SVG
        </button>
        <button type="button" className="btn btn-secondary" onClick={copyLink}>
          {copied ? 'Link copied!' : 'Copy link'}
        </button>
      </div>

      <div className="qr-print-sheet">
        <section className="qr-standee" aria-label="Printable walk-in QR card">
          <div className="qr-standee-brand">KENNKO COFFEE</div>
          <h2 className="qr-standee-title">Walk your cat in!</h2>
          <div className="qr-standee-badge">+15 ARCADE POINTS DAILY. PLAY THE ARCADE!</div>
          <div
            className="qr-standee-frame"
            role="img"
            aria-label="Static QR code for walking your cat into Kennko"
            dangerouslySetInnerHTML={{ __html: svg }}
          />
          <ol className="qr-standee-steps">
            <li>1. Scan this QR with your phone camera</li>
            <li>2. Sign in or get your free Kennko Card</li>
            <li>3. Tap <strong>Walk my cat in</strong> &amp; look at the wall!</li>
          </ol>
          <p className="qr-standee-url">{url.replace(/^https?:\/\//, '')}</p>
        </section>
      </div>
    </div>
  )
}
