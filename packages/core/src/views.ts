import type { IceLevel, IceServe } from './ice.ts'
import type { CatLook, CatMess, CosmeticSlot } from './cats.ts'
import type { StampMode } from './loyalty.ts'
import type { PaymentStatus, PrepStatus } from './order-status.ts'
import type { PaperStamp } from './sync.ts'
import type { VoucherDiscountKind } from './voucher.ts'

/**
 * What the API's customer-facing reads return. Raw fields (statuses, ice): the website maps them
 * with `orderStage`, `iceSummary` and `buildReceipt`. Each is today's projection exactly, never more
 * (Rulings 10 and 11): no proof path, staff note, phone, email or verifier.
 */

/** `GET /v1/orders/by-code/:code`: the order page. */
export type PublicOrderView = {
  orderCode: string
  ticket: string
  prepStatus: PrepStatus
  paymentStatus: PaymentStatus
  cancelled: boolean
  fulfilment: 'pickup' | 'delivery'
  fulfilAt: string
  totalCentavos: number
  deliveryAddress: string | null
  lines: { name: string; variantLabel: string; quantity: number; iceLevel: IceLevel | null; iceServe: IceServe | null }[]
}

export type ShopView = {
  displayName: string
  registeredName: string | null
  tin: string | null
  address: string
  phone: string | null
  facebookUrl: string | null
  receiptFooter: string
}

/**
 * `GET /v1/orders/by-code/:code/receipt`: the PUBLIC receipt (Ruling P6-4). The order code is the only
 * key, so it shows no more than the order page: the first name only, the delivery barangay (never the
 * street), and the GCash reference masked to its last 4, only once the payment is confirmed (`paid` or
 * `refunded`; otherwise `payment` is null). The full name, address and reference are for the emailed
 * receipt only, which a staff route provides. `shop` is null when its row is missing.
 */
export type PublicReceiptView = {
  order: {
    orderCode: string
    ticket: string
    customerFirstName: string
    fulfilment: 'pickup' | 'delivery'
    deliveryBarangay: string | null
    prepStatus: PrepStatus
    paymentStatus: PaymentStatus
    cancelledAt: string | null
    subtotalCentavos: number
    discountCentavos: number
    deliveryFeeCentavos: number
    totalCentavos: number
    /** `'••••' + last 4`, or `'••••'` when the reference is shorter than 5 characters. */
    payment: { referenceMasked: string | null; verifiedAt: string | null } | null
    lines: {
      itemName: string
      variantLabel: string
      quantity: number
      unitPriceCentavos: number
      lineTotalCentavos: number
      options: { name: string; priceCentavos: number }[]
    }[]
  }
  shop: ShopView | null
}

/**
 * `GET /v1/payments/:id/notice` (staff only): what the website's customer emails need about the
 * payment's order. Unlike the public receipt it carries the full name, the full delivery address and
 * the full GCash reference, because it goes only to the customer's own inbox (Ruling P6-4).
 * `reference` is the receipt's payment (newest verified, else newest non-rejected, else newest), and
 * null until the order's payment is confirmed (`paid` or `refunded`), the same gate as the receipt.
 */
export type PaymentNotice = {
  to: string
  orderCode: string
  ticket: string
  customerName: string
  fulfilment: 'pickup' | 'delivery'
  fulfilAt: string | null
  totalCentavos: number
  deliveryAddress: string | null
  reference: string | null
  items: { name: string; variantLabel: string; quantity: number }[]
}

/** `GET /v1/me/orders`: one of a signed-in customer's orders. */
export type HistoryOrderView = {
  id: string
  orderCode: string
  ticket: string
  prepStatus: PrepStatus
  paymentStatus: PaymentStatus
  cancelled: boolean
  fulfilment: 'pickup' | 'delivery'
  fulfilAt: string
  createdAt: string
  deliveryAddress: string | null
  subtotalCentavos: number
  deliveryFeeCentavos: number
  totalCentavos: number
  /** A guest order matched by the confirmed address rather than placed while signed in. */
  claimedByEmail: boolean
  lines: {
    name: string
    variantCode: string
    variantLabel: string
    quantity: number
    iceLevel: IceLevel | null
    iceServe: IceServe | null
    note: string | null
    options: string[]
  }[]
}

/** A voucher in the catalogue that customers can redeem using order points. */
export type VoucherView = {
  id: string
  name: string
  description: string
  discountKind: VoucherDiscountKind
  /** Centavos when `discountKind === 'amount'`, integer 1–100 when `'percent'`, or 1 for `'free_upsize'` / `'free_drink'`. */
  discountValue: number
  /** Order points required to redeem this voucher. */
  pointsCost: number
  minOrderCentavos: number
  isActive: boolean
  sortOrder: number
}

/** A redeemed or stamp-earned voucher held by a customer, with a unique code (`KV-XXXXXX`). */
export type CustomerVoucherView = {
  id: string
  code: string
  voucherId: string | null
  name: string
  discountKind: VoucherDiscountKind
  discountValue: number
  minOrderCentavos: number
  pointsSpent: number
  status: 'active' | 'used' | 'voided'
  redeemedAt: string
  usedAt: string | null
  stampMilestone?: 5 | 10 | null
  customerId?: string
  customerName?: string
  customerCode?: string
  usedNote?: string | null
  usedTicket?: string | null
}

/**
 * `GET /v1/me` (and join, rename): the signed-in person's Kennko card, or null before they join. The email is never
 * echoed (the website already has it).
 */
export type MeView = {
  customer: {
    /** Formatted: `KC-XXX-XXX-XXX`. */
    publicCode: string
    displayName: string
    joinedAt: string
    stampMode: StampMode
    /** Null while the customer is on a paper card. */
    card: {
      stamps: { stampedAt: string }[]
      fullCards: number
      completedCards?: number
      /** The open card's 5th-stamp upsize was used. Its stamps stay. Absent = older API. */
      upsizeUsed?: boolean
    } | null
    /** Order points (earned from orders & bonuses; spent only on vouchers). */
    points: number
    /** Minigame / Arcade points (earned in the Arcade; spent only on cat cosmetics). */
    arcadePoints?: number
    cat: {
      name: string
      look: CatLook
      showOnWall: boolean
      hiddenByAdmin: boolean
      visitEndsAt: string | null
      /** How messy the cat is. Absent = an API from before messy cats. */
      mess?: CatMess
      /** The owner ordered lately, so finishing an Arcade game now would clean it fully. */
      playToClean?: boolean
    }
    /** Keys of every cosmetic the customer may wear (starters and bought). */
    owned: string[]
    /** Redeemed vouchers belonging to this customer (active first, then recent used). */
    vouchers?: CustomerVoucherView[]
  } | null
}

/** One cosmetic in the shop and in admin. Points only, never a peso price. */
export type CosmeticView = {
  id: string
  key: string
  slot: CosmeticSlot
  name: string
  pricePoints: number
  isStarter: boolean
  isActive: boolean
  sortOrder: number
}

/**
 * Admin › Customers (owners and managers, Ruling 17): one row of a lookup by code or display name. Never an email:
 * those live only in Supabase Auth. `stamps` are on the open digital card, `fullCards` wait for a claim.
 */
export type CustomerListItem = {
  id: string
  /** Formatted: `KC-XXX-XXX-XXX`. */
  publicCode: string
  displayName: string
  stampMode: StampMode
  stamps: number
  fullCards: number
  points: number
  joinedAt: string
}

/** One customer's cat for admin (owners and managers): Cats, All cats. `inCafe` is whether it is checked in now. */
export type CustomerCat = {
  customerId: string
  /** Formatted: `KC-XXX-XXX-XXX`. */
  publicCode: string
  displayName: string
  name: string
  look: CatLook | null
  mess: CatMess
  inCafe: boolean
}

/** One customer for admin: the last 10 cards (newest first), the last 50 ledger rows (newest first), open paper stamps. */
export type CustomerDetail = CustomerListItem & {
  cat: { name: string; look: CatLook; showOnWall: boolean; hiddenByAdmin: boolean } | null
  /** The staff member who last switched the card mode (their name), or null when it was never switched by hand. */
  stampModeSetBy: string | null
  stampModeSetAt: string | null
  cards: {
    id: string
    startedAt: string
    filledAt: string | null
    claimedAt: string | null
    claimedTicket: string | null
    stamps: { id: string; ticket: string; stampedAt: string; flags: string[] }[]
  }[]
  ledger: {
    id: string
    delta: number
    reason: 'order' | 'order_reversed' | 'cosmetic' | 'adjustment' | 'voucher' | 'checkin' | 'card_scan' | 'social_share' | 'derby_reward'
    ticket: string | null
    note: string | null
    byName: string | null
    createdAt: string
  }[]
  paperStamps: PaperStamp[]
  /** All vouchers held by this customer (active first, newest first). Absent = older API. */
  vouchers?: CustomerVoucherView[]
}
