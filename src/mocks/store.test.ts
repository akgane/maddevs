import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Booking } from '../domain/types'
import { STORAGE_KEY, readBookings, writeBookings } from './store'

const booking: Booking = { id: 'b1', date: '2026-12-21', start: '10:00', end: '11:00' }

beforeEach(() => {
  localStorage.clear()
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('store', () => {
  it('пустое хранилище -> пустой список', () => {
    expect(readBookings()).toEqual([])
  })

  it('записанное читается обратно и лежит в localStorage', () => {
    writeBookings([booking])
    expect(readBookings()).toEqual([booking])
    expect(JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null')).toEqual([booking])
  })

  it('читает localStorage на каждый вызов (изменения из другой вкладки видны)', () => {
    expect(readBookings()).toEqual([])
    localStorage.setItem(STORAGE_KEY, JSON.stringify([booking]))
    expect(readBookings()).toEqual([booking])
  })

  it.each(['not json', '{"a":1}'])('испорченные данные %j -> пустой список и warning', (raw) => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    localStorage.setItem(STORAGE_KEY, raw)

    expect(readBookings()).toEqual([])
    expect(warn).toHaveBeenCalled()
  })
})
