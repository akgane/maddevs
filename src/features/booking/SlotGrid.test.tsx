import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { buildSlots } from '../../domain/slots'
import { parseTime } from '../../domain/time'
import type { Booking, Now } from '../../domain/types'
import { SlotGrid } from './SlotGrid'

const TODAY = '2026-12-21'
// Сегодня 09:40, занято 11:00–12:00.
const now: Now = { date: TODAY, minutes: parseTime('09:40') }
const bookings: Booking[] = [{ id: 'b1', date: TODAY, start: '11:00', end: '12:00' }]
const slots = buildSlots(TODAY, bookings, now)

function renderGrid(selectedStart: number | null = null) {
  const onSelect = vi.fn()
  render(<SlotGrid slots={slots} selectedStart={selectedStart} onSelect={onSelect} />)
  return { onSelect }
}

describe('SlotGrid', () => {
  it('18 кнопок-слотов', () => {
    renderGrid()
    expect(screen.getAllByRole('button')).toHaveLength(18)
  })

  it.each([
    ['09:30–10:00, прошло', false],
    ['10:00–10:30, свободно', true],
    ['11:00–11:30, занято', false],
    ['11:30–12:00, занято', false],
    ['12:00–12:30, свободно', true],
    ['17:30–18:00, свободно', true],
  ])('%s, доступен: %s', (name, enabled) => {
    renderGrid()
    const button = screen.getByRole('button', { name })
    if (enabled) {
      expect(button).toBeEnabled()
    } else {
      expect(button).toBeDisabled()
    }
  })

  it('статус написан текстом, а не только цветом', () => {
    renderGrid()
    expect(screen.getByRole('button', { name: '09:30–10:00, прошло' })).toHaveTextContent(
      '09:30прошло',
    )
    expect(screen.getByRole('button', { name: '11:00–11:30, занято' })).toHaveTextContent(
      '11:00занято',
    )
    expect(screen.getByRole('button', { name: '10:00–10:30, свободно' })).toHaveTextContent(
      '10:00свободно',
    )
  })

  it('клик по свободному слоту сообщает его старт в минутах', async () => {
    const { onSelect } = renderGrid()
    await userEvent.click(screen.getByRole('button', { name: '10:00–10:30, свободно' }))
    expect(onSelect).toHaveBeenCalledWith(parseTime('10:00'))
  })

  it('клик по занятому слоту ничего не делает', async () => {
    const { onSelect } = renderGrid()
    await userEvent.click(screen.getByRole('button', { name: '11:00–11:30, занято' }))
    expect(onSelect).not.toHaveBeenCalled()
  })

  it('с клавиатуры: Tab пропускает недоступные слоты, Enter выбирает', async () => {
    const { onSelect } = renderGrid()
    const user = userEvent.setup()

    await user.tab()
    expect(screen.getByRole('button', { name: '10:00–10:30, свободно' })).toHaveFocus()
    await user.tab()
    expect(screen.getByRole('button', { name: '10:30–11:00, свободно' })).toHaveFocus()
    await user.tab()
    expect(screen.getByRole('button', { name: '12:00–12:30, свободно' })).toHaveFocus()

    await user.keyboard('{Enter}')
    expect(onSelect).toHaveBeenCalledWith(parseTime('12:00'))
  })

  it('выбранный слот отмечен aria-pressed', () => {
    renderGrid(parseTime('12:00'))
    expect(screen.getByRole('button', { name: '12:00–12:30, свободно' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    expect(screen.getByRole('button', { name: '10:00–10:30, свободно' })).toHaveAttribute(
      'aria-pressed',
      'false',
    )
  })
})
