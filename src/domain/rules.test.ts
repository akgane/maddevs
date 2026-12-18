import { describe, expect, it } from 'vitest'
import { findConflict, validateBooking } from './rules'
import type { Booking, BookingInput, Now, RuleCode, ValidationContext } from './types'

const TODAY = '2026-12-21'
const TOMORROW = '2026-12-22'
const YESTERDAY = '2026-12-20'

// По умолчанию «сейчас» раньше рабочего дня, чтобы правило IN_PAST не мешало остальным тестам.
const EARLY_MORNING: Now = { date: TODAY, minutes: 7 * 60 }

function input(start: string, end: string, date = TODAY): BookingInput {
  return { date, start, end }
}

function ctx(overrides: Partial<ValidationContext> = {}): ValidationContext {
  return { now: EARLY_MORNING, existing: [], ...overrides }
}

function codes(result: ReturnType<typeof validateBooking>): RuleCode[] {
  return result.ok ? [] : result.issues.map((issue) => issue.code)
}

const existing: Booking = { id: 'b1', date: TODAY, start: '10:00', end: '11:00', title: 'Планёрка' }

describe('validateBooking: рабочий день 09:00–18:00', () => {
  it.each([
    ['09:00', '09:30'],
    ['17:30', '18:00'],
  ])('%s–%s допустимо', (start, end) => {
    expect(validateBooking(input(start, end), ctx())).toEqual({ ok: true })
  })

  it('08:30–09:30 даёт OUTSIDE_WORKDAY на start', () => {
    const result = validateBooking(input('08:30', '09:30'), ctx())
    expect(result).toEqual({ ok: false, issues: [{ field: 'start', code: 'OUTSIDE_WORKDAY' }] })
  })

  it('17:30–18:30 даёт OUTSIDE_WORKDAY на end', () => {
    const result = validateBooking(input('17:30', '18:30'), ctx())
    expect(result).toEqual({ ok: false, issues: [{ field: 'end', code: 'OUTSIDE_WORKDAY' }] })
  })

  it('начало в 18:00 недопустимо', () => {
    expect(codes(validateBooking(input('18:00', '18:30'), ctx()))).toContain('OUTSIDE_WORKDAY')
  })
})

describe('validateBooking: start < end', () => {
  it.each([
    ['start == end', '10:00', '10:00'],
    ['start > end', '11:00', '10:00'],
  ])('%s даёт только START_NOT_BEFORE_END', (_name, start, end) => {
    const result = validateBooking(input(start, end), ctx())
    // Длительность и пересечение на неправильном интервале не проверяются.
    expect(result).toEqual({
      ok: false,
      issues: [{ field: 'end', code: 'START_NOT_BEFORE_END' }],
    })
  })

  it('start == end не даёт OVERLAP даже внутри чужой брони', () => {
    const result = validateBooking(input('10:30', '10:30'), ctx({ existing: [existing] }))
    expect(codes(result)).toEqual(['START_NOT_BEFORE_END'])
  })
})

describe('validateBooking: длительность 30 минут – 2 часа', () => {
  it.each([
    ['29 минут', '10:00', '10:29', 'TOO_SHORT'],
    ['121 минута', '10:00', '12:01', 'TOO_LONG'],
  ])('%s даёт %s на end', (_name, start, end, code) => {
    const result = validateBooking(input(start, end), ctx())
    expect(result).toEqual({ ok: false, issues: [{ field: 'end', code }] })
  })

  it.each([
    ['ровно 30 минут', '10:00', '10:30'],
    ['ровно 2 часа', '10:00', '12:00'],
    // Кратность 30 в domain не проверяется (AGENTS.md).
    ['некратное время', '10:15', '11:00'],
  ])('%s допустимо', (_name, start, end) => {
    expect(validateBooking(input(start, end), ctx())).toEqual({ ok: true })
  })
})

describe('validateBooking: пересечения', () => {
  it.each([
    ['касание слева', '09:00', '10:00'],
    ['касание справа', '11:00', '12:00'],
  ])('%s допустимо', (_name, start, end) => {
    expect(validateBooking(input(start, end), ctx({ existing: [existing] }))).toEqual({ ok: true })
  })

  it.each([
    ['частичное пересечение', '10:30', '11:30'],
    ['вложенность', '10:15', '10:45'],
    ['охват', '09:30', '11:30'],
    ['совпадение', '10:00', '11:00'],
  ])('%s даёт OVERLAP с conflictWith', (_name, start, end) => {
    const result = validateBooking(input(start, end), ctx({ existing: [existing] }))
    expect(result).toEqual({
      ok: false,
      issues: [{ field: 'start', code: 'OVERLAP' }],
      conflictWith: existing,
    })
  })

  it('бронь на другую дату в то же время не конфликтует', () => {
    const result = validateBooking(input('10:00', '11:00', TOMORROW), ctx({ existing: [existing] }))
    expect(result).toEqual({ ok: true })
  })
})

describe('validateBooking: редактирование', () => {
  it('бронь не конфликтует сама с собой', () => {
    const result = validateBooking(
      input('10:30', '11:30'),
      ctx({ existing: [existing], editingId: existing.id }),
    )
    expect(result).toEqual({ ok: true })
  })

  it('та же бронь без editingId даёт OVERLAP', () => {
    expect(codes(validateBooking(input('10:30', '11:30'), ctx({ existing: [existing] })))).toEqual([
      'OVERLAP',
    ])
  })

  it('при редактировании конфликт с другой бронью остаётся', () => {
    const other: Booking = { id: 'b2', date: TODAY, start: '11:00', end: '12:00' }
    const result = validateBooking(
      input('10:30', '11:30'),
      ctx({ existing: [existing, other], editingId: existing.id }),
    )
    expect(result).toEqual({
      ok: false,
      issues: [{ field: 'start', code: 'OVERLAP' }],
      conflictWith: other,
    })
  })
})

describe('validateBooking: прошедшее время', () => {
  const now: Now = { date: TODAY, minutes: 10 * 60 }

  it('прошедшая дата даёт IN_PAST на date', () => {
    const result = validateBooking(input('12:00', '13:00', YESTERDAY), ctx({ now }))
    expect(result).toEqual({ ok: false, issues: [{ field: 'date', code: 'IN_PAST' }] })
  })

  it('сегодня start < now даёт IN_PAST на start', () => {
    const result = validateBooking(input('09:30', '10:30'), ctx({ now }))
    expect(result).toEqual({ ok: false, issues: [{ field: 'start', code: 'IN_PAST' }] })
  })

  it('сегодня start == now допустимо', () => {
    expect(validateBooking(input('10:00', '11:00'), ctx({ now }))).toEqual({ ok: true })
  })

  it('будущая дата допустима при любом now', () => {
    const lateEvening: Now = { date: TODAY, minutes: 23 * 60 }
    expect(validateBooking(input('09:00', '10:00', TOMORROW), ctx({ now: lateEvening }))).toEqual({
      ok: true,
    })
  })
})

describe('validateBooking: несколько нарушений', () => {
  it('собирает все нарушения, а не только первое', () => {
    const now: Now = { date: TODAY, minutes: 12 * 60 }
    const result = validateBooking(input('08:30', '11:00'), ctx({ now, existing: [existing] }))
    expect(result.ok).toBe(false)
    expect(codes(result).sort()).toEqual(['IN_PAST', 'OUTSIDE_WORKDAY', 'OVERLAP', 'TOO_LONG'])
  })
})

describe('findConflict', () => {
  it('возвращает пересекающуюся бронь той же даты', () => {
    expect(findConflict(input('10:30', '11:30'), [existing])).toBe(existing)
  })

  it('возвращает undefined при касании и на другой дате', () => {
    expect(findConflict(input('11:00', '12:00'), [existing])).toBeUndefined()
    expect(findConflict(input('10:00', '11:00', TOMORROW), [existing])).toBeUndefined()
  })

  it('пропускает бронь с editingId', () => {
    expect(findConflict(input('10:30', '11:30'), [existing], existing.id)).toBeUndefined()
  })
})
