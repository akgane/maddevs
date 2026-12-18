import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { setupServer } from 'msw/node'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Booking, Now } from '../../domain/types'
import { createHandlers } from '../../mocks/handlers'
import { STORAGE_KEY } from '../../mocks/store'
import { BookingPage } from './BookingPage'

const TODAY = '2026-12-21'
// «Сейчас» сегодня 10:00: и для страницы (через Date), и для mock-сервера.
const NOW: Now = { date: TODAY, minutes: 10 * 60 }
const NOW_DATE = new Date(2026, 11, 21, 10, 0)

const server = setupServer()
let postRequests = 0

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

/** Открывает форму кликом по свободному слоту и возвращает диалог. */
async function openForm(slot: string) {
  const [start] = slot.split('–')
  await userEvent.click(await screen.findByRole('button', { name: `${slot}, свободно` }))
  const dialog = screen.getByRole('dialog', { name: 'Новая бронь' })
  expect(within(dialog).getByLabelText('Начало')).toHaveValue(start)
  return dialog
}

function optionValues(select: HTMLElement) {
  return within(select)
    .getAllByRole('option')
    .map((option) => (option as HTMLOptionElement).value)
}

const planning: Booking = { id: 'p', date: TODAY, start: '13:00', end: '14:00', title: 'Планёрка' }

beforeAll(() => {
  server.listen({ onUnhandledFrame: 'error' })
  server.events.on('request:start', ({ request }) => {
    if (request.method === 'POST') postRequests += 1
  })
})
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(NOW_DATE)
  localStorage.clear()
  postRequests = 0
  mock()
})
afterEach(() => {
  vi.useRealTimers()
  server.resetHandlers()
})
afterAll(() => server.close())

describe('форма создания', () => {
  it('открывается по клику на слот: старт из слота, конец +30 минут', async () => {
    renderPage()
    const dialog = await openForm('12:00–12:30')

    expect(within(dialog).getByLabelText('Конец')).toHaveValue('12:30')
    expect(within(dialog).getByText('21.12.2026')).toBeInTheDocument()
  })

  it('варианты конца: от +30 минут до +2 часов, не позже 18:00', async () => {
    renderPage()
    let dialog = await openForm('12:00–12:30')
    expect(optionValues(within(dialog).getByLabelText('Конец'))).toEqual([
      '12:30',
      '13:00',
      '13:30',
      '14:00',
    ])

    await userEvent.selectOptions(within(dialog).getByLabelText('Начало'), '17:00')
    dialog = screen.getByRole('dialog')
    expect(optionValues(within(dialog).getByLabelText('Конец'))).toEqual(['17:30', '18:00'])
  })

  it('смена начала сдвигает неподходящий конец', async () => {
    renderPage()
    const dialog = await openForm('12:00–12:30')
    await userEvent.selectOptions(within(dialog).getByLabelText('Конец'), '14:00')

    await userEvent.selectOptions(within(dialog).getByLabelText('Начало'), '15:00')
    expect(within(dialog).getByLabelText('Конец')).toHaveValue('15:30')
  })

  it('занятые и прошедшие старты недоступны в списке', async () => {
    seed(planning)
    renderPage()
    const dialog = await openForm('12:00–12:30')
    const start = within(dialog).getByLabelText('Начало')

    expect(within(start).getByRole('option', { name: '09:30 (прошло)' })).toBeDisabled()
    expect(within(start).getByRole('option', { name: '13:00 (занято)' })).toBeDisabled()
    expect(within(start).getByRole('option', { name: '12:00' })).toBeEnabled()
  })

  it('успешное создание: кнопка заблокирована на время отправки, форма закрывается, список обновлён', async () => {
    mock(50)
    renderPage()
    const dialog = await openForm('12:00–12:30')
    await userEvent.selectOptions(within(dialog).getByLabelText('Конец'), '13:00')
    await userEvent.type(within(dialog).getByLabelText(/Название/), 'Демо')

    await userEvent.click(within(dialog).getByRole('button', { name: 'Создать' }))
    expect(within(dialog).getByRole('button', { name: 'Сохранение…' })).toBeDisabled()

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    const list = screen.getByRole('list', { name: 'Брони на выбранную дату' })
    expect(within(list).getByRole('listitem')).toHaveTextContent('12:00–13:00Демо')
    expect(screen.getByRole('button', { name: '12:30–13:00, занято' })).toBeDisabled()
    expect(postRequests).toBe(1)
  })

  it('пересечение видно до отправки, и запрос не уходит', async () => {
    seed(planning)
    renderPage()
    const dialog = await openForm('12:00–12:30')

    await userEvent.selectOptions(within(dialog).getByLabelText('Конец'), '13:30')
    expect(
      await within(dialog).findByText('Время пересекается с бронью 13:00–14:00 «Планёрка».'),
    ).toBeInTheDocument()
    expect(within(dialog).getByLabelText('Начало')).toHaveAttribute('aria-invalid', 'true')

    await userEvent.click(within(dialog).getByRole('button', { name: 'Создать' }))
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    expect(postRequests).toBe(0)

    // Исправили конец: ошибка на начале пропадает.
    await userEvent.selectOptions(within(dialog).getByLabelText('Конец'), '12:30')
    await waitFor(() =>
      expect(within(dialog).getByLabelText('Начало')).toHaveAttribute('aria-invalid', 'false'),
    )
  })

  it('прошлое видно до отправки: минута прошла, пока форма открыта', async () => {
    // Здесь подменяем и setInterval, чтобы сдвинуть тик useNow вручную.
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] })
    vi.setSystemTime(NOW_DATE)
    renderPage()
    const dialog = await openForm('10:00–10:30')
    expect(within(dialog).queryByText('Это время уже прошло.')).not.toBeInTheDocument()

    // Прошла минута: сейчас 10:01, слот 10:00 уже в прошлом.
    act(() => vi.advanceTimersByTime(60_000))

    expect(await within(dialog).findByText('Это время уже прошло.')).toBeInTheDocument()
    await userEvent.click(within(dialog).getByRole('button', { name: 'Создать' }))
    expect(postRequests).toBe(0)
  })

  it('слишком длинное название: ошибка поля, запрос не уходит', async () => {
    renderPage()
    const dialog = await openForm('12:00–12:30')
    const title = within(dialog).getByLabelText(/Название/)

    await userEvent.click(title)
    await userEvent.paste('a'.repeat(101))
    expect(await within(dialog).findByText('Название не длиннее 100 символов.')).toBeInTheDocument()
    expect(title).toHaveAttribute('aria-invalid', 'true')

    await userEvent.click(within(dialog).getByRole('button', { name: 'Создать' }))
    expect(postRequests).toBe(0)
  })

  it('«Отмена» закрывает форму без запроса', async () => {
    renderPage()
    const dialog = await openForm('12:00–12:30')

    await userEvent.click(within(dialog).getByRole('button', { name: 'Отмена' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(postRequests).toBe(0)
  })
})
