import { describe, expect, it } from 'vitest'
import { bookingInputSchema } from './schema'

const valid = { date: '2026-12-21', start: '10:00', end: '11:00' }

describe('bookingInputSchema', () => {
  it('принимает корректный ввод без title', () => {
    expect(bookingInputSchema.safeParse(valid)).toEqual({ success: true, data: valid })
  })

  it('обрезает пробелы в title', () => {
    const result = bookingInputSchema.safeParse({ ...valid, title: '  Планёрка  ' })
    expect(result).toEqual({ success: true, data: { ...valid, title: 'Планёрка' } })
  })

  it.each(['', '   '])('пустой title %j превращается в отсутствующий', (title) => {
    const result = bookingInputSchema.safeParse({ ...valid, title })
    expect(result.success).toBe(true)
    expect(result.data).toEqual(valid)
    expect(result.data).not.toHaveProperty('title')
  })

  it('title до 100 символов допустим, 101 нет', () => {
    expect(bookingInputSchema.safeParse({ ...valid, title: 'a'.repeat(100) }).success).toBe(true)
    expect(bookingInputSchema.safeParse({ ...valid, title: 'a'.repeat(101) }).success).toBe(false)
  })

  it('лишние поля отбрасываются', () => {
    const result = bookingInputSchema.safeParse({ ...valid, id: 'b1' })
    expect(result).toEqual({ success: true, data: valid })
  })

  it.each([
    ['дата не YYYY-MM-DD', { ...valid, date: '21.12.2026' }],
    ['несуществующая дата', { ...valid, date: '2026-02-30' }],
    ['несуществующий месяц', { ...valid, date: '2026-13-01' }],
    ['start без ведущего нуля', { ...valid, start: '9:00' }],
    ['end 24:00', { ...valid, end: '24:00' }],
    ['нет start', { date: valid.date, end: valid.end }],
    ['title не строка', { ...valid, title: 42 }],
    ['не объект', 'booking'],
  ])('отклоняет: %s', (_name, value) => {
    expect(bookingInputSchema.safeParse(value).success).toBe(false)
  })
})
