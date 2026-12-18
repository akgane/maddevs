import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { setupServer } from 'msw/node'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Booking, Now } from '../../domain/types'
import { type MockMode, createHandlers } from '../../mocks/handlers'
import { STORAGE_KEY } from '../../mocks/store'
import { BookingPage } from './BookingPage'

const TODAY = '2026-12-21'
const TOMORROW = '2026-12-22'
const YESTERDAY = '2026-12-20'

// «Сейчас» сегодня 10:00: и для страницы (через Date), и для mock-сервера.
const NOW: Now = { date: TODAY, minutes: 10 * 60 }
const NOW_DATE = new Date(2026, 11, 21, 10, 0)

const server = setupServer()

function mock(mode: MockMode = 'normal') {
  server.resetHandlers(...createHandlers({ now: () => NOW, delayMs: 0, mode }))
}

function seed(...bookings: Booking[]) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(bookings))
}

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <BookingPage />
    </QueryClientProvider>,
  )
}

function changeDate(date: string) {
  fireEvent.change(screen.getByLabelText('Дата'), { target: { value: date } })
}

const standup: Booking = { id: 'p', date: TODAY, start: '09:00', end: '09:30', title: 'Стендап' }
const ongoing: Booking = { id: 'o', date: TODAY, start: '09:30', end: '10:30' }
const retro: Booking = { id: 'u', date: TODAY, start: '11:00', end: '12:00', title: 'Ретро' }

beforeAll(() => server.listen({ onUnhandledFrame: 'error' }))
beforeEach(() => {
  // Подменяем только Date: таймеры остаются настоящими для Testing Library.
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(NOW_DATE)
  localStorage.clear()
  mock()
})
afterEach(() => {
  vi.useRealTimers()
  server.resetHandlers()
})
afterAll(() => server.close())

describe('BookingPage', () => {
  it('по умолчанию выбрана сегодняшняя дата', () => {
    renderPage()
    expect(screen.getByLabelText('Дата')).toHaveValue(TODAY)
  })

  it('показывает загрузку, затем брони по времени с метками статуса', async () => {
    seed(retro, ongoing, standup)
    renderPage()

    expect(screen.getByRole('status')).toHaveTextContent('Загрузка')

    const list = await screen.findByRole('list', { name: 'Брони на выбранную дату' })
    const items = within(list).getAllByRole('listitem')
    expect(items).toHaveLength(3)
    expect(items[0]).toHaveTextContent('09:00–09:30Стендаппрошла')
    expect(items[1]).toHaveTextContent('09:30–10:30Без названияидёт сейчас')
    expect(items[2]).toHaveTextContent('11:00–12:00Ретро')
    expect(items[2]).not.toHaveTextContent(/прошла|идёт сейчас/)
  })

  it('пустой список', async () => {
    renderPage()
    expect(await screen.findByText('На эту дату броней нет.')).toBeInTheDocument()
  })

  it('ошибка загрузки и «Повторить»', async () => {
    mock('fail')
    renderPage()

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('Не удалось загрузить брони.')

    mock()
    seed(retro)
    await userEvent.click(within(alert).getByRole('button', { name: 'Повторить' }))
    expect(await screen.findByText('Ретро')).toBeInTheDocument()
  })

  it('смена даты загружает брони этой даты', async () => {
    seed(retro, { ...retro, id: 't', date: TOMORROW, title: 'Завтрашняя' })
    renderPage()
    expect(await screen.findByText('Ретро')).toBeInTheDocument()

    changeDate(TOMORROW)
    expect(await screen.findByText('Завтрашняя')).toBeInTheDocument()
    expect(screen.queryByText('Ретро')).not.toBeInTheDocument()
  })

  it('на прошедшей дате баннер «только просмотр», на сегодня его нет', async () => {
    seed({ ...retro, id: 'y', date: YESTERDAY, title: 'Вчерашняя' })
    renderPage()
    expect(screen.queryByText(/только просмотр/)).not.toBeInTheDocument()

    changeDate(YESTERDAY)
    expect(screen.getByText(/только просмотр/)).toBeInTheDocument()
    const item = await screen.findByRole('listitem')
    expect(item).toHaveTextContent('Вчерашняяпрошла')
  })
})
