import { describe, expect, it } from 'vitest'
import { toNow } from './clock'

describe('toNow', () => {
  it.each([
    // Месяцы в конструкторе Date с нуля: 11 это декабрь. Время локальное.
    [new Date(2026, 11, 21, 9, 40), { date: '2026-12-21', minutes: 580 }],
    [new Date(2026, 0, 5, 0, 0), { date: '2026-01-05', minutes: 0 }],
    [new Date(2026, 11, 31, 23, 59, 59), { date: '2026-12-31', minutes: 1439 }],
  ])('%s', (date, expected) => {
    expect(toNow(date)).toEqual(expected)
  })
})
