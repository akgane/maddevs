import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, renderHook, waitFor } from '@testing-library/react'
import { HttpResponse, http } from 'msw'
import { setupServer } from 'msw/node'
import type { ReactNode } from 'react'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { ConflictError, NetworkError, NotFoundError } from '../../api/errors'
import type { Booking, BookingInput, Now } from '../../domain/types'
import { type MockMode, createHandlers } from '../../mocks/handlers'
import { STORAGE_KEY } from '../../mocks/store'
import { useBookings, useCreateBooking, useDeleteBooking } from './useBookings'

const TODAY = '2026-12-21'
const NOW: Now = { date: TODAY, minutes: 10 * 60 }
const server = setupServer()

function mock(mode: MockMode = 'normal') {
  server.resetHandlers(...createHandlers({ now: () => NOW, delayMs: 0, mode }))
}

function seed(...bookings: Booking[]) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(bookings))
}

/** Список на сегодня и мутации в одном хуке, с отдельным QueryClient на тест. */
function renderBookings() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  )
  return renderHook(
    () => ({ list: useBookings(TODAY), create: useCreateBooking(), remove: useDeleteBooking() }),
    { wrapper },
  )
}

const input: BookingInput = { date: TODAY, start: '12:00', end: '13:00' }
// Появляется в хранилище «в обход» UI: так видно, был ли перезапрос списка.
const external: Booking = { id: 'ext', date: TODAY, start: '15:00', end: '16:00' }

beforeAll(() => server.listen({ onUnhandledFrame: 'error' }))
beforeEach(() => {
  localStorage.clear()
  mock()
})
afterEach(() => server.resetHandlers())
afterAll(() => server.close())

describe('мутации обновляют список', () => {
  it('после успешного создания', async () => {
    const { result } = renderBookings()
    await waitFor(() => expect(result.current.list.data).toEqual([]))

    await act(() => result.current.create.mutateAsync(input))
    await waitFor(() => expect(result.current.list.data).toMatchObject([input]))
  })

  it('после 409: в списке появляется бронь, с которой конфликт', async () => {
    mock('conflict')
    const { result } = renderBookings()
    await waitFor(() => expect(result.current.list.data).toEqual([]))

    await act(async () => {
      await expect(result.current.create.mutateAsync(input)).rejects.toBeInstanceOf(ConflictError)
    })
    await waitFor(() =>
      expect(result.current.list.data).toMatchObject([{ ...input, title: 'Другой пользователь' }]),
    )
  })

  it('после 404', async () => {
    const { result } = renderBookings()
    await waitFor(() => expect(result.current.list.data).toEqual([]))
    seed(external)

    await act(async () => {
      await expect(result.current.remove.mutateAsync('missing')).rejects.toBeInstanceOf(
        NotFoundError,
      )
    })
    await waitFor(() => expect(result.current.list.data).toEqual([external]))
  })

  it('после сбоя сети список не перезапрашивается', async () => {
    const { result } = renderBookings()
    await waitFor(() => expect(result.current.list.data).toEqual([]))
    server.use(http.post('*/api/bookings', () => HttpResponse.error()))
    seed(external)

    await act(async () => {
      await expect(result.current.create.mutateAsync(input)).rejects.toBeInstanceOf(NetworkError)
    })
    expect(result.current.list.data).toEqual([])
    expect(result.current.list.isFetching).toBe(false)
  })
})
