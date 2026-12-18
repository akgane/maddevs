import { parseTime, rangesOverlap } from './time'
import type {
  Booking,
  BookingInput,
  BookingIssue,
  ValidationContext,
  ValidationResult,
} from './types'

export const WORKDAY_START = 9 * 60
export const WORKDAY_END = 18 * 60
export const MIN_DURATION = 30
export const MAX_DURATION = 120

/** Первая бронь той же даты, которая пересекается с input. Бронь с editingId пропускается. */
export function findConflict(
  input: BookingInput,
  existing: Booking[],
  editingId?: string,
): Booking | undefined {
  const start = parseTime(input.start)
  const end = parseTime(input.end)
  return existing.find(
    (booking) =>
      booking.date === input.date &&
      booking.id !== editingId &&
      rangesOverlap(start, end, parseTime(booking.start), parseTime(booking.end)),
  )
}

/** Проверяет все бизнес-правила и возвращает все нарушения сразу. */
export function validateBooking(input: BookingInput, ctx: ValidationContext): ValidationResult {
  const start = parseTime(input.start)
  const end = parseTime(input.end)
  const issues: BookingIssue[] = []
  let conflictWith: Booking | undefined

  if (start < WORKDAY_START) {
    issues.push({ field: 'start', code: 'OUTSIDE_WORKDAY' })
  }
  if (end > WORKDAY_END) {
    issues.push({ field: 'end', code: 'OUTSIDE_WORKDAY' })
  }

  if (start >= end) {
    // На неправильном интервале длительность и пересечение не имеют смысла.
    issues.push({ field: 'end', code: 'START_NOT_BEFORE_END' })
  } else {
    const duration = end - start
    if (duration < MIN_DURATION) {
      issues.push({ field: 'end', code: 'TOO_SHORT' })
    } else if (duration > MAX_DURATION) {
      issues.push({ field: 'end', code: 'TOO_LONG' })
    }

    conflictWith = findConflict(input, ctx.existing, ctx.editingId)
    if (conflictWith) {
      issues.push({ field: 'start', code: 'OVERLAP' })
    }
  }

  // Даты YYYY-MM-DD сравниваются как строки.
  if (input.date < ctx.now.date) {
    issues.push({ field: 'date', code: 'IN_PAST' })
  } else if (input.date === ctx.now.date && start < ctx.now.minutes) {
    issues.push({ field: 'start', code: 'IN_PAST' })
  }

  if (issues.length === 0) {
    return { ok: true }
  }
  return conflictWith ? { ok: false, issues, conflictWith } : { ok: false, issues }
}
