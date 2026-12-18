import { describe, expect, it } from 'vitest'
import { canDelete, canEdit, getBookingStatus, isPastDate } from './status'
import type { Booking, BookingStatus, Now } from './types'

const TODAY = '2026-12-21'
const TOMORROW = '2026-12-22'
const YESTERDAY = '2026-12-20'

// «Сейчас» 10:30.
const now: Now = { date: TODAY, minutes: 10 * 60 + 30 }

function booking(start: string, end: string, date = TODAY): Booking {
  return { id: 'b1', date, start, end }
}

describe('getBookingStatus, canEdit, canDelete', () => {
  it.each<[string, Booking, BookingStatus, boolean, boolean]>([
    // [название, бронь, статус, canEdit, canDelete]
    ['идущая сейчас', booking('10:00', '11:00'), 'ongoing', false, true],
    ['прошедшая сегодня', booking('09:00', '10:00'), 'past', false, false],
    ['на прошлую дату', booking('12:00', '13:00', YESTERDAY), 'past', false, false],
    ['будущая сегодня', booking('11:00', '12:00'), 'upcoming', true, true],
    ['на будущую дату', booking('09:00', '10:00', TOMORROW), 'upcoming', true, true],
    // Границы: идущая это строго start < now < end.
    ['start == now', booking('10:30', '11:30'), 'upcoming', true, true],
    ['end == now', booking('09:30', '10:30'), 'past', false, false],
  ])('%s', (_name, b, status, editable, deletable) => {
    expect(getBookingStatus(b, now)).toBe(status)
    expect(canEdit(b, now)).toBe(editable)
    expect(canDelete(b, now)).toBe(deletable)
  })
})

describe('isPastDate', () => {
  it.each([
    [YESTERDAY, true],
    [TODAY, false],
    [TOMORROW, false],
  ])('%s -> %s', (date, expected) => {
    expect(isPastDate(date, now)).toBe(expected)
  })
})
