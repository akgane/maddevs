import { parseTime } from './time'
import type { Booking, BookingStatus, Now } from './types'

/** past: закончилась (end <= now), ongoing: start < now < end, upcoming: всё остальное. */
export function getBookingStatus(booking: Booking, now: Now): BookingStatus {
  // Даты YYYY-MM-DD сравниваются как строки.
  if (booking.date < now.date) return 'past'
  if (booking.date > now.date) return 'upcoming'

  if (parseTime(booking.end) <= now.minutes) return 'past'
  if (parseTime(booking.start) < now.minutes) return 'ongoing'
  return 'upcoming'
}

/** Редактировать можно только бронь, которая ещё не началась. */
export function canEdit(booking: Booking, now: Now): boolean {
  return getBookingStatus(booking, now) === 'upcoming'
}

/** Удалить можно будущую и идущую бронь, прошедшую нельзя. */
export function canDelete(booking: Booking, now: Now): boolean {
  return getBookingStatus(booking, now) !== 'past'
}

/** Дата целиком в прошлом: создание закрыто, всё только для чтения. */
export function isPastDate(date: string, now: Now): boolean {
  // Даты YYYY-MM-DD сравниваются как строки.
  return date < now.date
}
