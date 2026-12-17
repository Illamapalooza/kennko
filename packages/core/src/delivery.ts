export type LatLng = { lat: number; lng: number }

/** Who books the delivery rider for an online delivery order. */
export type CourierBookedBy = 'customer' | 'kennko' | 'kennko_delivery'

/** Flat ₱15 booking fee when Kennko books the Maxim courier on the customer's behalf. */
export const MAXIM_BOOKING_FEE_CENTAVOS = 1500

/** Kennko staff delivery estimate is 60% of the Maxim distance computation. */
export const KENNKO_DELIVERY_RATE = 0.6

/** Online orders carry no zone/distance delivery fee; only a ₱15 fee when Kennko books Maxim. */
export function courierBookingFeeCentavos(bookedBy: CourierBookedBy = 'customer'): number {
  return bookedBy === 'kennko' ? MAXIM_BOOKING_FEE_CENTAVOS : 0
}

/** Kennko, CT. Montalban St., Villa Kananga — the pin on the site. */
export const CAFE_ORIGIN: LatLng = { lat: 8.9268972, lng: 125.5321737 }

/**
 * Maxim Bike Delivery (Butuan City) tariff + ₱10 surge/tip buffer, rounded up to ₱5.
 *   - Base: ₱10 (includes first 0.22 km)
 *   - 0.22–1 km: ₱23/km
 *   - 1–6 km: ₱10/km
 *   - 6 km+: ₱9/km
 */
export const MAXIM_BASE_CENTAVOS = 1000
export const MAXIM_BASE_KM = 0.22
export const MAXIM_UNDER_1KM_RATE_CENTAVOS = 2300
export const MAXIM_MID_KM_CAP = 6
export const MAXIM_MID_RATE_CENTAVOS = 1000
export const MAXIM_FAR_RATE_CENTAVOS = 900
export const DELIVERY_BUFFER_CENTAVOS = 1000
export const DELIVERY_ROUND_CENTAVOS = 500

const EARTH_RADIUS_KM = 6371

/**
 * Straight-line ("as the crow flies") distance. Roads are longer, so callers
 * apply ROAD_FACTOR rather than charging the raw great-circle figure.
 */
export function haversineKm(a: LatLng, b: LatLng): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180
  const dLat = toRad(b.lat - a.lat)
  const dLng = toRad(b.lng - a.lng)
  const lat1 = toRad(a.lat)
  const lat2 = toRad(b.lat)

  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2

  return 2 * EARTH_RADIUS_KM * Math.asin(Math.sqrt(h))
}

/**
 * Riders follow streets, not straight lines. 1.3 is the usual rule of thumb for
 * a gridded town; without it every fee is systematically under-charged.
 */
export const ROAD_FACTOR = 1.3

export function ridingDistanceKm(destination: LatLng, origin: LatLng = CAFE_ORIGIN): number {
  return haversineKm(origin, destination) * ROAD_FACTOR
}

/**
 * Maxim Bike Delivery (Butuan City) distance tariff plus a ₱10 surge/rider-tip
 * buffer, rounded up to the nearest ₱5. Applies to all barangays including
 * Villa Kananga.
 */
export function deliveryFeeCentavos(distanceKm: number): number {
  if (!Number.isFinite(distanceKm) || distanceKm < 0) {
    throw new Error('distance must be a non-negative number')
  }

  let raw = MAXIM_BASE_CENTAVOS
  if (distanceKm > MAXIM_BASE_KM) {
    const shortKm = Math.min(distanceKm, 1) - MAXIM_BASE_KM
    raw += shortKm * MAXIM_UNDER_1KM_RATE_CENTAVOS
  }
  if (distanceKm > 1) {
    const midKm = Math.min(distanceKm, MAXIM_MID_KM_CAP) - 1
    raw += midKm * MAXIM_MID_RATE_CENTAVOS
  }
  if (distanceKm > MAXIM_MID_KM_CAP) {
    const farKm = distanceKm - MAXIM_MID_KM_CAP
    raw += farKm * MAXIM_FAR_RATE_CENTAVOS
  }

  const buffered = Math.round(raw + DELIVERY_BUFFER_CENTAVOS)
  return Math.ceil(buffered / DELIVERY_ROUND_CENTAVOS) * DELIVERY_ROUND_CENTAVOS
}

/**
 * Estimated Kennko staff delivery fee: 60% of the Maxim distance computation,
 * rounded to the nearest ₱1 (100 centavos). Displayed as an estimate only and
 * not added to the online checkout total until verified by staff.
 */
export function kennkoDeliveryEstimateCentavos(distanceKm: number): number {
  const maxim = deliveryFeeCentavos(distanceKm)
  return Math.round((maxim * KENNKO_DELIVERY_RATE) / 100) * 100
}

export function describeFee(distanceKm: number): string {
  return `${distanceKm.toFixed(1)}km · Maxim bike rate`
}

/**
 * How far a pin may sit from the centre of the barangay the customer chose.
 * Butuan barangays are a few km across, so 4km accepts an honest pin anywhere
 * inside one while refusing a pin in a different part of the city.
 */
export const MAX_PIN_DRIFT_KM = 4

/** A GPS fix looser than this is too vague to price from. */
export const MAX_ACCURACY_M = 500

export type PinCheck =
  | { ok: true; pin: LatLng }
  | { ok: false; reason: 'inconsistent' | 'inaccurate' | 'malformed'; message: string }

/**
 * The pin is client-supplied and now decides the delivery fee, so it is checked
 * against the barangay -- which is not client-supplied, being looked up
 * server-side. This bounds any manipulation to within one barangay: exactly the
 * granularity the fee had before pins existed, so a liar gains nothing.
 */
export function verifyPin(
  pin: { lat: number; lng: number; accuracyM?: number | null } | null,
  barangayCentre: LatLng,
): PinCheck {
  if (!pin) return { ok: false, reason: 'malformed', message: 'No location was shared.' }

  const { lat, lng, accuracyM } = pin

  if (
    !Number.isFinite(lat) || !Number.isFinite(lng) ||
    lat < -90 || lat > 90 || lng < -180 || lng > 180
  ) {
    return { ok: false, reason: 'malformed', message: 'That location is not a valid point.' }
  }

  if (accuracyM != null && Number.isFinite(accuracyM) && accuracyM > MAX_ACCURACY_M) {
    return {
      ok: false,
      reason: 'inaccurate',
      message:
        'Your phone could not pin your location precisely. Move outside or try ' +
        'again, and we will use your barangay in the meantime.',
    }
  }

  const drift = haversineKm(barangayCentre, { lat, lng })
  if (drift > MAX_PIN_DRIFT_KM) {
    return {
      ok: false,
      reason: 'inconsistent',
      message:
        'Your pinned location is not in the barangay you chose. Check the ' +
        'barangay, or share your location again.',
    }
  }

  return { ok: true, pin: { lat, lng } }
}
