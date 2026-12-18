import { MAX_DURATION, MIN_DURATION, WORKDAY_END, WORKDAY_START } from './rules'
import { parseTime, rangesOverlap } from './time'
import type { Booking, Now, Slot, SlotStatus } from './types'

export const SLOT_DURATION = 30

/** Слоты рабочего дня по 30 минут. Статус past важнее busy. */
export function buildSlots(date: string, bookings: Booking[], now: Now): Slot[] {
  const dayBookings = bookings
    .filter((booking) => booking.date === date)
    .map((booking) => ({ start: parseTime(booking.start), end: parseTime(booking.end) }))

  const slots: Slot[] = []
  for (let start = WORKDAY_START; start < WORKDAY_END; start += SLOT_DURATION) {
    const end = start + SLOT_DURATION
    slots.push({ start, end, status: slotStatus(date, start, end, dayBookings, now) })
  }
  return slots
}

function slotStatus(
  date: string,
  start: number,
  end: number,
  dayBookings: { start: number; end: number }[],
  now: Now,
): SlotStatus {
  // Слот, в котором «сейчас» уже идёт, тоже past: бронь допустима только при start >= now.
  if (date < now.date || (date === now.date && start < now.minutes)) return 'past'
  if (dayBookings.some((booking) => rangesOverlap(start, end, booking.start, booking.end))) {
    return 'busy'
  }
  return 'free'
}

/** Варианты конца для старта: от +30 минут до +2 часов с шагом слота, не позже 18:00. */
export function getEndOptions(start: number): number[] {
  const options: number[] = []
  for (
    let end = start + MIN_DURATION;
    end <= start + MAX_DURATION && end <= WORKDAY_END;
    end += SLOT_DURATION
  ) {
    options.push(end)
  }
  return options
}
