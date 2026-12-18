import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { setupServer } from 'msw/node'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Booking, Now } from '../../domain/types'
import { createHandlers } from '../../mocks/handlers'
import { STORAGE_KEY } from '../../mocks/store'
import { BookingPage } from './BookingPage'

const TODAY = '2026-12-21'
const YESTERDAY = '2026-12-20'
// «Сейчас» сегодня 10:00: и для страницы (через Date), и для mock-сервера.
const NOW: Now = { date: TODAY, minutes: 10 * 60 }
const NOW_DATE = new Date(2026, 11, 21, 10, 0)

const server = setupServer()
const requests: string[] = []

function mock(delayMs = 0) {
  server.resetHandlers(...createHandlers({ now: () => NOW, delayMs, mode: 'normal' }))
}

function seed(...bookings: Booking[]) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(bookings))
}

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <QueryClientProvider client={client}>
      <BookingPage />
    </QueryClientProvider>,
  )
}

async function bookingList() {
  return screen.findByRole('list', { name: 'Брони на выбранную дату' })
}

/** Кнопки действий в строке брони с этим интервалом. */
async function actionsOf(range: string) {
  const list = await bookingList()
  const item = within(list)
    .getAllByRole('listitem')
    .find((li) => li.textContent?.startsWith(range))
  if (!item) throw new Error(`No booking ${range}`)
  return within(item)
    .queryAllByRole('button')
    .map((button) => button.textContent)
}

const standup: Booking = { id: 'p', date: TODAY, start: '09:00', end: '09:30', title: 'Стендап' }
const ongoing: Booking = { id: 'o', date: TODAY, start: '09:30', end: '10:30', title: 'Звонок' }
const retro: Booking = { id: 'u', date: TODAY, start: '11:00', end: '12:00', title: 'Ретро' }
const planning: Booking = { id: 'n', date: TODAY, start: '13:00', end: '14:00', title: 'Планёрка' }

beforeAll(() => {
  server.listen({ onUnhandledFrame: 'error' })
  server.events.on('request:start', ({ request }) => {
    if (request.method !== 'GET')
      requests.push(`${request.method} ${new URL(request.url).pathname}`)
  })
})
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(NOW_DATE)
  localStorage.clear()
  requests.length = 0
  mock()
})
afterEach(() => {
  vi.useRealTimers()
  server.resetHandlers()
})
afterAll(() => server.close())

describe('кнопки действий по статусу брони', () => {
  it('будущая: изменить и удалить; идущая: только удалить; прошедшая: ничего', async () => {
    seed(standup, ongoing, retro)
    renderPage()

    expect(await actionsOf('11:00–12:00')).toEqual(['Изменить', 'Удалить'])
    expect(await actionsOf('09:30–10:30')).toEqual(['Удалить'])
    expect(await actionsOf('09:00–09:30')).toEqual([])
  })

  it('на прошедшей дате действий нет', async () => {
    seed({ ...retro, date: YESTERDAY })
    renderPage()
    fireEvent.change(screen.getByLabelText('Дата'), { target: { value: YESTERDAY } })

    await waitFor(async () => expect(await actionsOf('11:00–12:00')).toEqual([]))
  })
})

describe('редактирование', () => {
  async function openEdit(range: string) {
    await userEvent.click(
      within(await bookingList()).getByRole('button', { name: `Изменить бронь ${range}` }),
    )
    return screen.getByRole('dialog', { name: 'Изменить бронь' })
  }

  it('форма заполнена текущими значениями, свои слоты не отмечены занятыми', async () => {
    seed(retro)
    renderPage()
    const dialog = await openEdit('11:00–12:00')

    expect(within(dialog).getByLabelText('Начало')).toHaveValue('11:00')
    expect(within(dialog).getByLabelText('Конец')).toHaveValue('12:00')
    expect(within(dialog).getByLabelText(/Название/)).toHaveValue('Ретро')
    const start = within(dialog).getByLabelText('Начало')
    expect(within(start).getByRole('option', { name: '11:00' })).toBeEnabled()
    expect(within(start).getByRole('option', { name: '11:30' })).toBeEnabled()
  })

  it('сдвиг внутри собственного интервала без конфликта сохраняется', async () => {
    seed(retro)
    renderPage()
    const dialog = await openEdit('11:00–12:00')

    await userEvent.selectOptions(within(dialog).getByLabelText('Начало'), '11:30')
    await userEvent.selectOptions(within(dialog).getByLabelText('Конец'), '12:30')
    expect(within(dialog).getByLabelText('Начало')).toHaveAttribute('aria-invalid', 'false')

    await userEvent.click(within(dialog).getByRole('button', { name: 'Сохранить' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(within(await bookingList()).getByRole('listitem')).toHaveTextContent('11:30–12:30Ретро')
    expect(requests).toEqual(['PATCH /api/bookings/u'])
  })

  it('пересечение с другой бронью видно до отправки', async () => {
    seed(retro, planning)
    renderPage()
    const dialog = await openEdit('11:00–12:00')

    await userEvent.selectOptions(within(dialog).getByLabelText('Конец'), '13:00')
    await userEvent.selectOptions(within(dialog).getByLabelText('Начало'), '12:00')
    await userEvent.selectOptions(within(dialog).getByLabelText('Конец'), '13:30')
    expect(
      await within(dialog).findByText('Время пересекается с бронью 13:00–14:00 «Планёрка».'),
    ).toBeInTheDocument()

    await userEvent.click(within(dialog).getByRole('button', { name: 'Сохранить' }))
    expect(requests).toEqual([])
  })

  it('стёртое название удаляется', async () => {
    seed(retro)
    renderPage()
    const dialog = await openEdit('11:00–12:00')

    await userEvent.clear(within(dialog).getByLabelText(/Название/))
    await userEvent.click(within(dialog).getByRole('button', { name: 'Сохранить' }))

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(within(await bookingList()).getByRole('listitem')).toHaveTextContent(
      '11:00–12:00Без названия',
    )
  })
})

describe('удаление с подтверждением', () => {
  async function openDelete(range: string) {
    await userEvent.click(
      within(await bookingList()).getByRole('button', { name: `Удалить бронь ${range}` }),
    )
    return screen.getByRole('dialog', { name: 'Удалить бронь?' })
  }

  it('диалог описывает бронь, «Отмена» ничего не удаляет', async () => {
    seed(retro)
    renderPage()
    const dialog = await openDelete('11:00–12:00')

    expect(dialog).toHaveAccessibleDescription('11:00–12:00 «Ретро», 21.12.2026')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Отмена' }))

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(await actionsOf('11:00–12:00')).toEqual(['Изменить', 'Удалить'])
    expect(requests).toEqual([])
  })

  it('подтверждение с клавиатуры удаляет бронь, на время запроса кнопки заблокированы', async () => {
    mock(50)
    seed(retro)
    renderPage()
    const dialog = await openDelete('11:00–12:00')
    const confirm = within(dialog).getByRole('button', { name: 'Удалить' })

    confirm.focus()
    await userEvent.keyboard('{Enter}')
    expect(within(dialog).getByRole('button', { name: 'Удаление…' })).toBeDisabled()
    expect(within(dialog).getByRole('button', { name: 'Отмена' })).toBeDisabled()

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(await screen.findByText('На эту дату броней нет.')).toBeInTheDocument()
    expect(requests).toEqual(['DELETE /api/bookings/u'])
  })

  it('идущую бронь можно удалить', async () => {
    seed(ongoing)
    renderPage()
    const dialog = await openDelete('09:30–10:30')

    await userEvent.click(within(dialog).getByRole('button', { name: 'Удалить' }))
    expect(await screen.findByText('На эту дату броней нет.')).toBeInTheDocument()
  })
})
