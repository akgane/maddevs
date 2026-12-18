import { describe, expect, it } from 'vitest'
import { buildSlots, getEndOptions } from './slots'
import { parseTime } from './time'
import type { Booking, Now, Slot, SlotStatus } from './types'

const TODAY = '2026-12-21'
const TOMORROW = '2026-12-22'
const YESTERDAY = '2026-12-20'

// По умолчанию «сейчас» раньше рабочего дня: прошлое не мешает проверке busy и free.
const EARLY_MORNING: Now = { date: TODAY, minutes: 7 * 60 }

function booking(id: string, start: string, end: string, date = TODAY): Booking {
  return { id, date, start, end }
}

function statusAt(slots: Slot[], time: string): SlotStatus | undefined {
  return slots.find((slot) => slot.start === parseTime(time))?.status
}

describe('buildSlots: сетка', () => {
  it('18 слотов по 30 минут с 09:00 до 18:00', () => {
    const slots = buildSlots(TODAY, [], EARLY_MORNING)
    expect(slots).toHaveLength(18)
    expect(slots[0]).toMatchObject({ start: parseTime('09:00'), end: parseTime('09:30') })
    expect(slots[17]).toMatchObject({ start: parseTime('17:30'), end: parseTime('18:00') })
    for (const slot of slots) {
      expect(slot.end - slot.start).toBe(30)
    }
  })

  it('будущая дата без броней: все слоты free', () => {
    const slots = buildSlots(TOMORROW, [], EARLY_MORNING)
    expect(slots.every((slot) => slot.status === 'free')).toBe(true)
  })
})

describe('buildSlots: прошедшее время', () => {
  it('сегодня в 09:40: слот 09:30 past, слот 10:00 free', () => {
    const slots = buildSlots(TODAY, [], { date: TODAY, minutes: parseTime('09:40') })
    expect(statusAt(slots, '09:00')).toBe('past')
    expect(statusAt(slots, '09:30')).toBe('past')
    expect(statusAt(slots, '10:00')).toBe('free')
  })

  it.each([
    ['без броней', []],
    ['с бронями', [booking('b1', '10:00', '11:00', YESTERDAY)]],
  ])('прошедшая дата %s: все слоты past', (_name, bookings) => {
    const slots = buildSlots(YESTERDAY, bookings, EARLY_MORNING)
    expect(slots).toHaveLength(18)
    expect(slots.every((slot) => slot.status === 'past')).toBe(true)
  })

  it('частично прошедшая бронь: прошедшие слоты past, будущие busy', () => {
    const now: Now = { date: TODAY, minutes: parseTime('10:40') }
    const slots = buildSlots(TODAY, [booking('b1', '10:00', '12:00')], now)
    expect(statusAt(slots, '10:00')).toBe('past')
    expect(statusAt(slots, '10:30')).toBe('past')
    expect(statusAt(slots, '11:00')).toBe('busy')
    expect(statusAt(slots, '11:30')).toBe('busy')
    expect(statusAt(slots, '12:00')).toBe('free')
  })
})

describe('buildSlots: занятые слоты', () => {
  it('бронь 10:00–11:00 занимает 10:00 и 10:30, соседние свободны', () => {
    const slots = buildSlots(TODAY, [booking('b1', '10:00', '11:00')], EARLY_MORNING)
    expect(statusAt(slots, '09:30')).toBe('free')
    expect(statusAt(slots, '10:00')).toBe('busy')
    expect(statusAt(slots, '10:30')).toBe('busy')
    expect(statusAt(slots, '11:00')).toBe('free')
  })

  it('некратная бронь 10:15–11:00 занимает оба слота', () => {
    const slots = buildSlots(TODAY, [booking('b1', '10:15', '11:00')], EARLY_MORNING)
    expect(statusAt(slots, '10:00')).toBe('busy')
    expect(statusAt(slots, '10:30')).toBe('busy')
  })

  it('бронь на другую дату не занимает слоты', () => {
    const slots = buildSlots(TODAY, [booking('b1', '10:00', '11:00', TOMORROW)], EARLY_MORNING)
    expect(slots.every((slot) => slot.status === 'free')).toBe(true)
  })
})

describe('getEndOptions', () => {
  it.each([
    ['09:00', ['09:30', '10:00', '10:30', '11:00']],
    ['10:00', ['10:30', '11:00', '11:30', '12:00']],
    ['16:30', ['17:00', '17:30', '18:00']],
    ['17:00', ['17:30', '18:00']],
    ['17:30', ['18:00']],
  ])('старт %s -> %j', (start, ends) => {
    expect(getEndOptions(parseTime(start))).toEqual(ends.map(parseTime))
  })
})
