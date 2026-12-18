import type { Booking, BookingInput, BookingIssue } from '../domain/types'
import {
  type ApiError,
  ConflictError,
  NetworkError,
  NotFoundError,
  ServerError,
  ValidationError,
} from './errors'

export type BookingsApiConfig = {
  /** Например '/api' в браузере или абсолютный URL в тестах под Node. */
  baseUrl: string
  fetchFn?: typeof fetch
}

export type BookingsApi = {
  list(date: string): Promise<Booking[]>
  create(input: BookingInput): Promise<Booking>
  update(id: string, patch: Partial<BookingInput>): Promise<Booking>
  remove(id: string): Promise<void>
}

export function createBookingsApi({
  baseUrl,
  // Глобальный fetch берём в момент вызова, а не при создании клиента:
  // MSW подменяет его уже после импорта модулей, и так нет "Illegal invocation".
  fetchFn = (input, init) => fetch(input, init),
}: BookingsApiConfig): BookingsApi {
  async function request(path: string, init?: RequestInit): Promise<Response> {
    let response: Response
    try {
      response = await fetchFn(`${baseUrl}${path}`, init)
    } catch (error) {
      throw new NetworkError(error)
    }
    if (!response.ok) {
      throw await toApiError(response)
    }
    return response
  }

  async function requestJson<T>(path: string, init?: RequestInit): Promise<T> {
    const response = await request(path, init)
    // Форму успешного тела не проверяем (мок наш собственный), но тело должно быть JSON:
    // если MSW не запустился, Vite отдаст index.html со статусом 200.
    const body = await readJsonOrUndefined(response)
    if (body === undefined) {
      throw new ServerError(response.status)
    }
    return body as T
  }

  function jsonInit(method: string, body: unknown): RequestInit {
    return {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }
  }

  return {
    list: (date) => requestJson<Booking[]>(`/bookings?date=${encodeURIComponent(date)}`),
    create: (input) => requestJson<Booking>('/bookings', jsonInit('POST', input)),
    update: (id, patch) =>
      requestJson<Booking>(`/bookings/${encodeURIComponent(id)}`, jsonInit('PATCH', patch)),
    remove: async (id) => {
      await request(`/bookings/${encodeURIComponent(id)}`, { method: 'DELETE' })
    },
  }
}

export const bookingsApi = createBookingsApi({ baseUrl: '/api' })

/** Неуспешный ответ -> типизированная ошибка. Тело не той формы -> ServerError. */
async function toApiError(response: Response): Promise<ApiError> {
  const body = await readJsonOrUndefined(response)

  if (response.status === 404) {
    return new NotFoundError()
  }
  if (response.status === 409 && isConflictBody(body)) {
    return new ConflictError(body.conflictWith)
  }
  if ((response.status === 400 || response.status === 422) && isValidationBody(body)) {
    return new ValidationError(body.issues)
  }
  return new ServerError(response.status)
}

async function readJsonOrUndefined(response: Response): Promise<unknown> {
  try {
    return await response.json()
  } catch {
    // Тело не JSON: вызывающий код получит undefined и вернёт ServerError.
    return undefined
  }
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function isConflictBody(body: unknown): body is { conflictWith: Booking } {
  return isObject(body) && isObject(body.conflictWith)
}

function isValidationBody(body: unknown): body is { issues: BookingIssue[] } {
  return isObject(body) && Array.isArray(body.issues)
}
