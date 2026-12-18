import { type HttpHandler, HttpResponse, delay, http } from 'msw'
import { validateBooking } from '../domain/rules'
import { bookingInputSchema, dateSchema } from '../domain/schema'
import { canDelete } from '../domain/status'
import type { Booking, BookingInput, BookingIssue, Now } from '../domain/types'
import { readBookings, writeBookings } from './store'

/** normal: обычный сервер; fail: GET списка отдаёт 500; conflict: первая запись получает 409. */
export type MockMode = 'normal' | 'fail' | 'conflict'

export type HandlersOptions = {
  now: () => Now
  delayMs: number
  mode: MockMode
}

const COMPETITOR_TITLE = 'Другой пользователь'

/** ?mock=fail | ?mock=conflict, всё остальное normal. */
export function mockModeFromSearch(search: string): MockMode {
  const value = new URLSearchParams(search).get('mock')
  return value === 'fail' || value === 'conflict' ? value : 'normal'
}

/**
 * Handler'ы mock API. Порядок проверок: 404, затем формат (400), затем 422, затем 409.
 * Один вызов createHandlers это одна загрузка страницы.
 */
export function createHandlers({ now, delayMs, mode }: HandlersOptions): HttpHandler[] {
  // ?mock=conflict: соперник срабатывает один раз, на первой записи, прошедшей 404 и 422.
  let competitorPending = mode === 'conflict'

  async function wait() {
    if (delayMs > 0) {
      await delay(delayMs)
    }
  }

  /** 422 или 409 по правилам domain, либо null, если запись можно сохранить. */
  function rejectByRules(input: BookingInput, bookings: Booking[], editingId?: string) {
    const result = validateBooking(input, { now: now(), existing: bookings, editingId })
    if (!result.ok) {
      const issues = result.issues.filter((issue) => issue.code !== 'OVERLAP')
      if (issues.length > 0 || !result.conflictWith) {
        return validationError(issues)
      }
      return conflictError(result.conflictWith)
    }

    if (competitorPending) {
      competitorPending = false
      const competitor: Booking = {
        id: crypto.randomUUID(),
        date: input.date,
        start: input.start,
        end: input.end,
        title: COMPETITOR_TITLE,
      }
      writeBookings([...bookings, competitor])
      return conflictError(competitor)
    }
    return null
  }

  return [
    http.get('*/api/bookings', async ({ request }) => {
      await wait()
      if (mode === 'fail') {
        return HttpResponse.json({ message: 'Mock failure (?mock=fail)' }, { status: 500 })
      }

      const date = new URL(request.url).searchParams.get('date')
      if (!dateSchema.safeParse(date).success) {
        return badFormat()
      }
      return HttpResponse.json(readBookings().filter((booking) => booking.date === date))
    }),

    http.post('*/api/bookings', async ({ request }) => {
      await wait()
      const parsed = bookingInputSchema.safeParse(await readJsonBody(request))
      if (!parsed.success) {
        return badFormat()
      }

      const bookings = readBookings()
      const rejection = rejectByRules(parsed.data, bookings)
      if (rejection) {
        return rejection
      }

      const booking: Booking = { id: crypto.randomUUID(), ...parsed.data }
      writeBookings([...bookings, booking])
      return HttpResponse.json(booking, { status: 201 })
    }),

    http.patch<{ id: string }>('*/api/bookings/:id', async ({ request, params }) => {
      await wait()
      const bookings = readBookings()
      const current = bookings.find((booking) => booking.id === params.id)
      if (!current) {
        return notFound()
      }

      // PATCH частичный: склеиваем с текущей бронью и проверяем результат целиком.
      const patch = await readJsonBody(request)
      const parsed = bookingInputSchema.safeParse(
        isObject(patch) ? { ...current, ...patch } : patch,
      )
      if (!parsed.success) {
        return badFormat()
      }

      const rejection = rejectByRules(parsed.data, bookings, current.id)
      if (rejection) {
        return rejection
      }

      const updated: Booking = { id: current.id, ...parsed.data }
      writeBookings(bookings.map((booking) => (booking.id === current.id ? updated : booking)))
      return HttpResponse.json(updated)
    }),

    http.delete<{ id: string }>('*/api/bookings/:id', async ({ params }) => {
      await wait()
      const bookings = readBookings()
      const booking = bookings.find((item) => item.id === params.id)
      if (!booking) {
        return notFound()
      }
      if (!canDelete(booking, now())) {
        return validationError([{ field: 'start', code: 'IN_PAST' }])
      }

      writeBookings(bookings.filter((item) => item.id !== booking.id))
      return new HttpResponse(null, { status: 204 })
    }),
  ]
}

/** Тело запроса как unknown. Не JSON -> undefined, и схема ответит 400. */
function readJsonBody(request: Request): Promise<unknown> {
  return request.json().catch(() => undefined)
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function validationError(issues: BookingIssue[]) {
  return HttpResponse.json({ code: 'VALIDATION', issues }, { status: 422 })
}

/** Ошибка формата (в обход UI): 400 без подробностей, решение шага 4. */
function badFormat() {
  return HttpResponse.json({ code: 'VALIDATION', issues: [] }, { status: 400 })
}

function conflictError(conflictWith: Booking) {
  return HttpResponse.json({ code: 'CONFLICT', conflictWith }, { status: 409 })
}

function notFound() {
  return HttpResponse.json({ code: 'NOT_FOUND' }, { status: 404 })
}
