import { describe, expect, it } from 'vitest'
import { formatTime, parseTime, rangesOverlap } from './time'

describe('parseTime', () => {
  it.each([
    ['00:00', 0],
    ['09:00', 540],
    ['09:30', 570],
    ['18:00', 1080],
    ['23:59', 1439],
  ])('%s -> %i', (value, minutes) => {
    expect(parseTime(value)).toBe(minutes)
  })

  it.each(['9:00', '09:0', '24:00', '12:60', 'ab:cd', '', '09:00:00'])(
    'бросает ошибку на неверном формате %j',
    (value) => {
      expect(() => parseTime(value)).toThrow()
    },
  )
})

describe('formatTime', () => {
  it.each([
    [0, '00:00'],
    [540, '09:00'],
    [570, '09:30'],
    [1080, '18:00'],
  ])('%i -> %s', (minutes, value) => {
    expect(formatTime(minutes)).toBe(value)
  })
})

describe('rangesOverlap', () => {
  // Интервалы полуоткрытые [start, end): касание не пересечение.
  it.each([
    ['касание справа', [600, 660, 660, 720], false],
    ['касание слева', [660, 720, 600, 660], false],
    ['не пересекаются', [540, 600, 660, 720], false],
    ['частичное пересечение', [600, 690, 660, 720], true],
    ['вложенность', [600, 720, 630, 660], true],
    ['совпадение', [600, 660, 600, 660], true],
  ] as const)('%s', (_name, [aStart, aEnd, bStart, bEnd], expected) => {
    expect(rangesOverlap(aStart, aEnd, bStart, bEnd)).toBe(expected)
  })
})
