import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor, within } from '@testing-library/react'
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

const retro: Booking = { id: 'u', date: TODAY, start: '11:00', end: '12:00', title: 'Ретро' }
const bookingsHeading = () => screen.getByRole('heading', { name: 'Брони' })

beforeAll(() => server.listen({ onUnhandledFrame: 'error' }))
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(NOW_DATE)
  localStorage.clear()
  server.resetHandlers(...createHandlers({ now: () => NOW, delayMs: 0, mode: 'normal' }))
})
afterEach(() => {
  vi.useRealTimers()
  server.resetHandlers()
})
afterAll(() => server.close())

describe('сценарий с клавиатуры', () => {
  it('создание: Tab до слота, Enter, фокус в форме, Enter сохраняет, результат озвучен', async () => {
    const user = userEvent.setup()
    renderPage()
    const slot = await screen.findByRole('button', { name: '10:00–10:30, свободно' })

    await user.tab()
    expect(screen.getByLabelText('Дата')).toHaveFocus()
    await user.tab()
    expect(slot).toHaveFocus()

    await user.keyboard('{Enter}')
    const dialog = screen.getByRole('dialog', { name: 'Новая бронь' })
    expect(within(dialog).getByLabelText('Начало')).toHaveFocus()

    await user.tab()
    await user.tab()
    expect(within(dialog).getByLabelText(/Название/)).toHaveFocus()
    await user.keyboard('Демо{Enter}')

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    // Слот стал занятым (disabled), поэтому фокус на заголовке списка, а не на body.
    expect(bookingsHeading()).toHaveFocus()
    expect(screen.getByText('Бронь 10:00–10:30 создана.')).toHaveAttribute('aria-live', 'polite')
  })

  it('«Отмена» с клавиатуры возвращает фокус на слот', async () => {
    const user = userEvent.setup()
    renderPage()
    const slot = await screen.findByRole('button', { name: '12:00–12:30, свободно' })
    slot.focus()

    await user.keyboard('{Enter}')
    const dialog = screen.getByRole('dialog', { name: 'Новая бронь' })
    within(dialog).getByRole('button', { name: 'Отмена' }).focus()
    await user.keyboard('{Enter}')

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(slot).toHaveFocus()
  })

  it('удаление: фокус на «Отмена», Tab и Enter удаляют, фокус на заголовке списка', async () => {
    const user = userEvent.setup()
    seed(retro)
    renderPage()
    const remove = await screen.findByRole('button', { name: 'Удалить бронь 11:00–12:00' })
    remove.focus()

    await user.keyboard('{Enter}')
    const dialog = screen.getByRole('dialog', { name: 'Удалить бронь?' })
    expect(within(dialog).getByRole('button', { name: 'Отмена' })).toHaveFocus()

    await user.tab()
    await user.keyboard('{Enter}')

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(bookingsHeading()).toHaveFocus()
    expect(screen.getByText('Бронь 11:00–12:00 удалена.')).toBeInTheDocument()
  })

  it('редактирование: после сохранения фокус возвращается на «Изменить»', async () => {
    const user = userEvent.setup()
    seed(retro)
    renderPage()
    const edit = await screen.findByRole('button', { name: 'Изменить бронь 11:00–12:00' })
    edit.focus()

    await user.keyboard('{Enter}')
    const dialog = screen.getByRole('dialog', { name: 'Изменить бронь' })
    await user.type(within(dialog).getByLabelText(/Название/), ' 2{Enter}')

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(edit).toHaveFocus()
    expect(screen.getByText('Бронь 11:00–12:00 сохранена.')).toBeInTheDocument()
  })
})

describe('подписи и связи', () => {
  it('у всех полей страницы и формы есть доступное имя', async () => {
    renderPage()
    await userEvent.click(await screen.findByRole('button', { name: '12:00–12:30, свободно' }))

    const controls = document.querySelectorAll('input, select, textarea')
    expect(controls.length).toBe(4)
    for (const control of controls) {
      expect(control).toHaveAccessibleName()
    }
  })

  it('ошибка поля связана с полем и объявляется через aria-live', async () => {
    renderPage()
    await userEvent.click(await screen.findByRole('button', { name: '12:00–12:30, свободно' }))
    const title = screen.getByLabelText(/Название/)

    await userEvent.click(title)
    await userEvent.paste('a'.repeat(101))

    await waitFor(() =>
      expect(title).toHaveAccessibleDescription('Название не длиннее 100 символов.'),
    )
    const error = screen.getByText('Название не длиннее 100 символов.')
    expect(error).toHaveAttribute('aria-live', 'polite')
  })
})
