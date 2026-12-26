'use client'

import Link from 'next/link'
import { useEffect, useRef } from 'react'
import { usePathname } from 'next/navigation'
import type { StaffRole } from '@/lib/auth/types'

type AdminNavProps = { ordersToCheck: number; role: StaffRole; attentionCount?: number; chatUnread?: number }

type NavLink = { href: string; label: string; exact?: boolean; minRole?: 'manager' | 'owner' }

const LINKS: NavLink[] = [
  { href: '/admin', label: 'Overview', exact: true },
  { href: '/admin/orders', label: 'Orders' },
  { href: '/admin/customers', label: 'Customers', minRole: 'manager' },
  { href: '/admin/chat', label: 'Chat' },
  { href: '/admin/reports', label: 'Reports', minRole: 'manager' },
  { href: '/admin/menu', label: 'Menu' },
  { href: '/admin/stock', label: 'Stock' },
  { href: '/admin/vouchers', label: 'Vouchers' },
  { href: '/admin/cats', label: 'Cats' },
  { href: '/admin/qr', label: 'Check-in QR' },
  { href: '/admin/cosmetics', label: 'Cosmetics', minRole: 'owner' },
  { href: '/admin/staff', label: 'Staff', minRole: 'owner' },
  { href: '/admin/devices', label: 'Tills', minRole: 'owner' },
  { href: '/admin/attention', label: 'Needs a look', minRole: 'owner' },
  { href: '/admin/guide', label: 'Guide' },
]

const RANK: Record<StaffRole, number> = { barista: 0, manager: 1, owner: 2 }
const visible = (link: NavLink, role: StaffRole) => !link.minRole || RANK[role] >= RANK[link.minRole]

function NavIcon({ href }: { href: string }) {
  const props = {
    className: 'admin-nav-icon',
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 2,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    'aria-hidden': true as const,
  }
  switch (href) {
    case '/admin':
      return <svg {...props}><rect x="3" y="3" width="7" height="7" rx="1.5" /><rect x="14" y="3" width="7" height="7" rx="1.5" /><rect x="3" y="14" width="7" height="7" rx="1.5" /><rect x="14" y="14" width="7" height="7" rx="1.5" /></svg>
    case '/admin/orders':
      return <svg {...props}><path d="M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2" /><rect x="9" y="3" width="6" height="4" rx="1" /><path d="M9 12h6M9 16h4" /></svg>
    case '/admin/chat':
      return <svg {...props}><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5Z" /></svg>
    case '/admin/customers':
      return <svg {...props}><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" /></svg>
    case '/admin/reports':
      return <svg {...props}><path d="M3 3v18h18" /><path d="M7 15l4-4 3 3 6-6" /></svg>
    case '/admin/menu':
      return <svg {...props}><path d="M17 8h1a4 4 0 1 1 0 8h-1" /><path d="M3 8h14v9a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4Z" /><path d="M6 2v3M10 2v3M14 2v3" /></svg>
    case '/admin/stock':
      return <svg {...props}><path d="M4 8l8-4 8 4v8l-8 4-8-4V8Z" /><path d="M4 8l8 4 8-4M12 12v8" /></svg>
    case '/admin/vouchers':
      return <svg {...props}><path d="M2 9a3 3 0 0 1 0 6v2a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-2a3 3 0 0 1 0-6V7a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2Z" /><path d="M13 5v2M13 17v2M13 11v2" /></svg>
    case '/admin/cats':
      return <svg {...props}><path d="M4 4l4 3h8l4-3v9a8 8 0 0 1-16 0Z" /><path d="M9 12h.01M15 12h.01M11 16h2" /></svg>
    case '/admin/qr':
      return <svg {...props}><rect x="3" y="3" width="7" height="7" rx="1" /><rect x="14" y="3" width="7" height="7" rx="1" /><rect x="3" y="14" width="7" height="7" rx="1" /><path d="M14 14h3v3h-3zM20 14v3h-3M14 20h7" /></svg>
    case '/admin/cosmetics':
      return <svg {...props}><path d="M12 3l1.9 5.8L20 10.7l-4.9 3.6 1.8 5.7L12 16.5 7.1 20l1.8-5.7L4 10.7l6.1-1.9Z" /></svg>
    case '/admin/staff':
      return <svg {...props}><path d="M12 12a4 4 0 1 0-4-4 4 4 0 0 0 4 4Z" /><path d="M4 21a8 8 0 0 1 16 0" /></svg>
    case '/admin/devices':
      return <svg {...props}><rect x="4" y="3" width="16" height="18" rx="2" /><path d="M12 17h.01" /></svg>
    case '/admin/attention':
      return <svg {...props}><path d="M10.3 3.9L1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z" /><path d="M12 9v4M12 17h.01" /></svg>
    default:
      return <svg {...props}><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" /><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2Z" /></svg>
  }
}

export function AdminNav({ ordersToCheck, role, attentionCount = 0, chatUnread = 0 }: AdminNavProps) {
  const pathname = usePathname()
  const navRef = useRef<HTMLElement>(null)

  // On a phone the tabs scroll sideways; keep the current one in view.
  useEffect(() => {
    const current = navRef.current?.querySelector<HTMLElement>('[aria-current="page"]')
    current?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
  }, [pathname])

  return (
    <nav ref={navRef} className="admin-nav" aria-label="Admin">
      {LINKS.filter((l) => visible(l, role)).map((link) => {
        const active = link.exact
          ? pathname === link.href
          : pathname === link.href || pathname.startsWith(`${link.href}/`)
        return (
          <Link
            key={link.href}
            href={link.href}
            className="admin-nav-link"
            aria-current={active ? 'page' : undefined}
          >
            <NavIcon href={link.href} />
            <span>{link.label}</span>
            {link.href === '/admin/orders' && ordersToCheck > 0 ? (
              <span className="admin-nav-badge">{ordersToCheck}</span>
            ) : null}
            {link.href === '/admin/chat' && chatUnread > 0 ? (
              <span className="admin-nav-badge" aria-label={`${chatUnread} unread chats`}>
                {chatUnread}
              </span>
            ) : null}
            {link.href === '/admin/attention' && attentionCount > 0 ? (
              <span className="admin-nav-badge" aria-label={`${attentionCount} need a look`}>
                {attentionCount}
              </span>
            ) : null}
          </Link>
        )
      })}
    </nav>
  )
}
