import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { HttpResponse, http } from 'msw'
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
let listRequests = 0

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

/** Открывает форму на слоте, выбирает конец и вводит название. */
async function fillForm(slot: string, end: string, title: string) {
  await userEvent.click(await screen.findByRole('button', { name: `${slot}, свободно` }))
  const dialog = screen.getByRole('dialog', { name: 'Новая бронь' })
  await userEvent.selectOptions(within(dialog).getByLabelText('Конец'), end)
  await userEvent.type(within(dialog).getByLabelText(/Название/), title)
  return dialog
}

function bookingList() {
  return screen.findByRole('list', { name: 'Брони на выбранную дату' })
}

const planning: Booking = { id: 'n', date: TODAY, start: '13:00', end: '14:00', title: 'Планёрка' }
const retro: Booking = { id: 'u', date: TODAY, start: '11:00', end: '12:00', title: 'Ретро' }

beforeAll(() => {
  server.listen({ onUnhandledFrame: 'error' })
  server.events.on('request:start', ({ request }) => {
    if (request.method === 'GET') listRequests += 1
  })
})
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(NOW_DATE)
  localStorage.clear()
  listRequests = 0
  server.resetHandlers(...createHandlers({ now: () => NOW, delayMs: 0, mode: 'normal' }))
})
afterEach(() => {
  vi.useRealTimers()
  server.resetHandlers()
})
afterAll(() => server.close())

describe('409 при создании', () => {
  it('сообщение с интервалом, форма не сброшена, список и сетка перезапрошены', async () => {
    // Пока пользователь заполнял форму, кто-то занял 13:00–14:00. UI об этом не знает.
    server.use(
      http.post('*/api/bookings', () => {
        seed(planning)
        return HttpResponse.json({ code: 'CONFLICT', conflictWith: planning }, { status: 409 })
      }),
    )
    renderPage()
    const dialog = await fillForm('13:00–13:30', '13:30', 'Демо')
    const requestsBeforeSubmit = listRequests

    await userEvent.click(within(dialog).getByRole('button', { name: 'Создать' }))

    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'Время пересекается с бронью 13:00–14:00 «Планёрка». Список обновлён, выберите другое время.',
    )
    // Форма открыта, введённое на месте.
    expect(screen.getByRole('dialog', { name: 'Новая бронь' })).toBe(dialog)
    expect(within(dialog).getByLabelText('Начало')).toHaveValue('13:00')
    expect(within(dialog).getByLabelText('Конец')).toHaveValue('13:30')
    expect(within(dialog).getByLabelText(/Название/)).toHaveValue('Демо')
    // Список перезапрошен: чужая бронь видна в списке и в сетке.
    expect(listRequests).toBeGreaterThan(requestsBeforeSubmit)
    expect(within(await bookingList()).getByRole('listitem')).toHaveTextContent(
      '13:00–14:00Планёрка',
    )
    expect(screen.getByRole('button', { name: '13:00–13:30, занято' })).toBeDisabled()
    // На свежих данных клиентская проверка тоже видит пересечение.
    await waitFor(() =>
      expect(within(dialog).getByLabelText('Начало')).toHaveAttribute('aria-invalid', 'true'),
    )
  })

  it('после 409 можно выбрать другое время и сохранить', async () => {
    let first = true
    server.use(
      http.post('*/api/bookings', () => {
        if (!first) return undefined
        first = false
        seed(planning)
        return HttpResponse.json({ code: 'CONFLICT', conflictWith: planning }, { status: 409 })
      }),
    )
    renderPage()
    const dialog = await fillForm('13:00–13:30', '13:30', 'Демо')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Создать' }))
    await within(dialog).findByRole('alert')

    await userEvent.selectOptions(within(dialog).getByLabelText('Начало'), '15:00')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Создать' }))

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(await screen.findByText('Демо')).toBeInTheDocument()
  })
})

describe('422 при создании', () => {
  it('гонка «слот стал прошлым»: ошибка на поле и общее сообщение, данные на месте', async () => {
    server.use(
      http.post('*/api/bookings', () =>
        HttpResponse.json(
          { code: 'VALIDATION', issues: [{ field: 'start', code: 'IN_PAST' }] },
          { status: 422 },
        ),
      ),
    )
    renderPage()
    const dialog = await fillForm('10:00–10:30', '11:00', 'Демо')

    await userEvent.click(within(dialog).getByRole('button', { name: 'Создать' }))

    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'Сервер не принял бронь: Это время уже прошло.',
    )
    expect(within(dialog).getByLabelText(/Название/)).toHaveValue('Демо')
    expect(within(dialog).getByLabelText('Конец')).toHaveValue('11:00')
  })

  it('400 (формат) -> общее сообщение', async () => {
    server.use(
      http.post('*/api/bookings', () =>
        HttpResponse.json({ code: 'VALIDATION', issues: [] }, { status: 400 }),
      ),
    )
    renderPage()
    const dialog = await fillForm('12:00–12:30', '13:00', 'Демо')

    await userEvent.click(within(dialog).getByRole('button', { name: 'Создать' }))
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'Сервер не принял данные формы. Проверьте поля.',
    )
  })
})

describe('404', () => {
  it('при редактировании: «бронь уже удалена», список обновлён', async () => {
    seed(retro)
    renderPage()
    await userEvent.click(
      within(await bookingList()).getByRole('button', { name: 'Изменить бронь 11:00–12:00' }),
    )
    const dialog = screen.getByRole('dialog', { name: 'Изменить бронь' })
    // Бронь удалили в другой вкладке.
    seed()

    await userEvent.click(within(dialog).getByRole('button', { name: 'Сохранить' }))

    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'Бронь уже удалена. Список обновлён.',
    )
    expect(await screen.findByText('На эту дату броней нет.')).toBeInTheDocument()
  })

  it('при удалении: «бронь уже удалена», список обновлён', async () => {
    seed(retro)
    renderPage()
    await userEvent.click(
      within(await bookingList()).getByRole('button', { name: 'Удалить бронь 11:00–12:00' }),
    )
    const dialog = screen.getByRole('dialog', { name: 'Удалить бронь?' })
    seed()

    await userEvent.click(within(dialog).getByRole('button', { name: 'Удалить' }))

    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'Бронь уже удалена. Список обновлён.',
    )
    expect(await screen.findByText('На эту дату броней нет.')).toBeInTheDocument()
  })
})

describe('422 при удалении', () => {
  it('бронь закончилась, пока открыт диалог', async () => {
    server.use(
      http.delete('*/api/bookings/:id', () =>
        HttpResponse.json(
          { code: 'VALIDATION', issues: [{ field: 'start', code: 'IN_PAST' }] },
          { status: 422 },
        ),
      ),
    )
    seed(retro)
    renderPage()
    await userEvent.click(
      within(await bookingList()).getByRole('button', { name: 'Удалить бронь 11:00–12:00' }),
    )
    const dialog = screen.getByRole('dialog', { name: 'Удалить бронь?' })

    await userEvent.click(within(dialog).getByRole('button', { name: 'Удалить' }))
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'Бронь уже закончилась, удалить её нельзя.',
    )
  })
})

describe('сбой сети', () => {
  it('при создании: сообщение, данные формы на месте, список не перезапрашивается', async () => {
    server.use(http.post('*/api/bookings', () => HttpResponse.error()))
    renderPage()
    const dialog = await fillForm('12:00–12:30', '13:00', 'Демо')
    const requestsBeforeSubmit = listRequests

    await userEvent.click(within(dialog).getByRole('button', { name: 'Создать' }))

    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'Нет связи с сервером. Проверьте подключение и попробуйте ещё раз.',
    )
    expect(within(dialog).getByLabelText(/Название/)).toHaveValue('Демо')
    expect(within(dialog).getByRole('button', { name: 'Создать' })).toBeEnabled()
    expect(listRequests).toBe(requestsBeforeSubmit)
  })

  it('перезапрос списка не удался: прежние данные остаются, видно предупреждение', async () => {
    seed(retro)
    renderPage()
    expect(await screen.findByText('Ретро')).toBeInTheDocument()

    // Создание проходит, а перезапрос списка после него падает.
    server.use(http.get('*/api/bookings', () => HttpResponse.error()))
    const dialog = await fillForm('14:00–14:30', '15:00', 'Демо')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Создать' }))

    expect(
      await screen.findByText('Не удалось обновить список, показаны прежние данные.'),
    ).toBeInTheDocument()
    expect(screen.getByText('Ретро')).toBeInTheDocument()
  })
})
