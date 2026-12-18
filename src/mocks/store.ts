import type { Booking } from '../domain/types'

export const STORAGE_KEY = 'meeting-room:bookings'

/** Читается на каждый запрос, поэтому вкладки видят одни данные. */
export function readBookings(): Booking[] {
  const raw = localStorage.getItem(STORAGE_KEY)
  if (raw === null) {
    return []
  }

  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch (error) {
    console.warn(`[mocks] "${STORAGE_KEY}" is not valid JSON, using an empty list`, error)
    return []
  }

  if (!Array.isArray(parsed)) {
    console.warn(`[mocks] "${STORAGE_KEY}" is not an array, using an empty list`)
    return []
  }
  // Элементы не проверяем: в хранилище пишет только этот мок.
  return parsed as Booking[]
}

export function writeBookings(bookings: Booking[]): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(bookings))
}
