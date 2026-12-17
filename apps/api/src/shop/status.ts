import {
  DEFAULT_CAFE_THEME,
  DEFAULT_CLOSING_TIME,
  DEFAULT_SHOP_STATUS,
  isShopOpenNow,
  isValidClosingTime,
  parseCafeTheme,
  type CafeThemeId,
  type ShopStatus,
} from '@kennko/core'
import type postgres from 'postgres'

type ShopStatusRow = {
  is_open: boolean
  closing_time: string | null
  cafe_theme: string | null
  bar_busy: boolean
  kennko_delivery_enabled: boolean
  shop_status_updated_at: Date
}

export async function readShopStatus(sql: postgres.Sql): Promise<ShopStatus> {
  const [row] = await sql<ShopStatusRow[]>`
    select is_open, closing_time, cafe_theme, bar_busy, kennko_delivery_enabled, shop_status_updated_at from shop_settings where id = 1`
  if (!row) return DEFAULT_SHOP_STATUS
  return {
    isOpen: row.is_open,
    closingTime: row.closing_time ?? null,
    cafeTheme: parseCafeTheme(row.cafe_theme),
    barBusy: Boolean(row.bar_busy),
    kennkoDeliveryEnabled: Boolean(row.kennko_delivery_enabled),
    updatedAt: new Date(row.shop_status_updated_at).getTime(),
  }
}

export async function updateShopStatus(
  sql: postgres.Sql,
  patch: {
    isOpen?: boolean
    closingTime?: string | null
    cafeTheme?: CafeThemeId
    barBusy?: boolean
    kennkoDeliveryEnabled?: boolean
  },
  now: Date,
): Promise<ShopStatus> {
  const current = await readShopStatus(sql)
  const nextIsOpen = patch.isOpen ?? current.isOpen
  const nextClosingTime =
    patch.closingTime === undefined
      ? current.closingTime
      : patch.closingTime === null
        ? null
        : isValidClosingTime(patch.closingTime)
          ? patch.closingTime
          : DEFAULT_CLOSING_TIME
  const nextTheme = patch.cafeTheme === undefined ? (current.cafeTheme ?? DEFAULT_CAFE_THEME) : parseCafeTheme(patch.cafeTheme)
  const nextBarBusy = patch.barBusy === undefined ? Boolean(current.barBusy) : Boolean(patch.barBusy)
  const nextKennkoDelivery =
    patch.kennkoDeliveryEnabled === undefined
      ? Boolean(current.kennkoDeliveryEnabled)
      : Boolean(patch.kennkoDeliveryEnabled)
  const hoursChanged = patch.isOpen !== undefined || patch.closingTime !== undefined
  const nextUpdatedAt = hoursChanged ? now : new Date(current.updatedAt || now.getTime())

  const [row] = await sql<ShopStatusRow[]>`
    update shop_settings
    set is_open = ${nextIsOpen},
        closing_time = ${nextClosingTime},
        cafe_theme = ${nextTheme},
        bar_busy = ${nextBarBusy},
        kennko_delivery_enabled = ${nextKennkoDelivery},
        shop_status_updated_at = ${nextUpdatedAt}
    where id = 1
    returning is_open, closing_time, cafe_theme, bar_busy, kennko_delivery_enabled, shop_status_updated_at`
  if (!row) {
    return {
      isOpen: nextIsOpen,
      closingTime: nextClosingTime,
      cafeTheme: nextTheme,
      barBusy: nextBarBusy,
      kennkoDeliveryEnabled: nextKennkoDelivery,
      updatedAt: nextUpdatedAt.getTime(),
    }
  }
  return {
    isOpen: row.is_open,
    closingTime: row.closing_time ?? null,
    cafeTheme: parseCafeTheme(row.cafe_theme),
    barBusy: Boolean(row.bar_busy),
    kennkoDeliveryEnabled: Boolean(row.kennko_delivery_enabled),
    updatedAt: new Date(row.shop_status_updated_at).getTime(),
  }
}

export function withOpenNow(status: ShopStatus, nowMs: number) {
  return { ...status, openNow: isShopOpenNow(status, nowMs) }
}
