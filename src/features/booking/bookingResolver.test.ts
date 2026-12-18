import { describe, expect, it } from 'vitest'
import type { Booking, ValidationContext } from '../../domain/types'
import { type BookingFormValues, bookingResolver } from './bookingResolver'

const TODAY = '2026-12-21'
const retro: Booking = { id: 'r', date: TODAY, start: '11:00', end: '12:00', title: 'Ретро' }
// «Сейчас» сегодня 10:00.
const context: ValidationContext = { now: { date: TODAY, minutes: 600 }, existing: [retro] }

function resolve(values: Partial<BookingFormValues>) {
  const full: BookingFormValues = {
    date: TODAY,
    start: '12:00',
    end: '13:00',
    title: '',
    ...values,
  }
  return bookingResolver(full, context, { fields: {}, shouldUseNativeValidation: false })
}

describe('bookingResolver', () => {
  it('валидные значения -> BookingInput, пустой title убран', async () => {
    expect(await resolve({})).toEqual({
      values: { date: TODAY, start: '12:00', end: '13:00' },
      errors: {},
    })
  })

  it('title обрезается', async () => {
    expect(await resolve({ title: '  Демо  ' })).toMatchObject({ values: { title: 'Демо' } })
  })

  it('формат: title длиннее 100 символов', async () => {
    expect(await resolve({ title: 'a'.repeat(101) })).toEqual({
      values: {},
      errors: { title: { type: 'format', message: 'Название не длиннее 100 символов.' } },
    })
  })

  it('правило: пересечение показывает интервал и название чужой брони', async () => {
    expect(await resolve({ start: '10:30', end: '11:30' })).toEqual({
      values: {},
      errors: {
        start: {
          type: 'OVERLAP',
          message: 'Время пересекается с бронью 11:00–12:00 «Ретро».',
        },
      },
    })
  })

  it('правило: прошедшее время', async () => {
    expect(await resolve({ start: '09:30', end: '10:00' })).toMatchObject({
      errors: { start: { type: 'IN_PAST', message: 'Это время уже прошло.' } },
    })
  })

  it('правило: длительность больше 2 часов', async () => {
    expect(await resolve({ start: '12:00', end: '14:30' })).toMatchObject({
      errors: { end: { type: 'TOO_LONG', message: 'Бронь не длиннее 2 часов.' } },
    })
  })

  it('правило: прошедшая дата -> ошибка на date', async () => {
    expect(await resolve({ date: '2026-12-20' })).toMatchObject({
      errors: { date: { type: 'IN_PAST' } },
    })
  })
})
