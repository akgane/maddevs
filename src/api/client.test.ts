import { describe, expect, it, vi } from 'vitest'
import type { Booking, BookingInput } from '../domain/types'
import { createBookingsApi } from './client'
import {
  ApiError,
  ConflictError,
  NetworkError,
  NotFoundError,
  ServerError,
  ValidationError,
} from './errors'

const BASE_URL = 'http://test.local/api'

const booking: Booking = {
  id: 'b1',
  date: '2026-12-21',
  start: '10:00',
  end: '11:00',
  title: 'Планёрка',
}
const input: BookingInput = { date: '2026-12-21', start: '10:00', end: '11:00' }

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

/** Подставной fetch: каждый вызов возвращает ответ или бросает ошибку. */
function fakeFetch(result: Response | Error) {
  return vi.fn<typeof fetch>(async () => {
    if (result instanceof Error) throw result
    return result
  })
}

function setup(result: Response | Error) {
  const fetchFn = fakeFetch(result)
  return { fetchFn, api: createBookingsApi({ baseUrl: BASE_URL, fetchFn }) }
}

/** Первый вызов fetch: URL и параметры запроса. */
function firstCall(fetchFn: ReturnType<typeof fakeFetch>) {
  const [url, init] = fetchFn.mock.calls[0]
  return {
    url,
    method: init?.method ?? 'GET',
    contentType: new Headers(init?.headers).get('Content-Type'),
    body: typeof init?.body === 'string' ? (JSON.parse(init.body) as unknown) : undefined,
  }
}

/** Ждёт отклонения промиса и возвращает ошибку. */
async function rejectionOf(promise: Promise<unknown>): Promise<unknown> {
  try {
    await promise
  } catch (error) {
    return error
  }
  throw new Error('Expected the promise to reject')
}

describe('bookings api: успешные запросы', () => {
  it('list: GET /bookings?date= и массив броней', async () => {
    const { api, fetchFn } = setup(json([booking]))

    await expect(api.list('2026-12-21')).resolves.toEqual([booking])
    expect(firstCall(fetchFn)).toMatchObject({
      url: `${BASE_URL}/bookings?date=2026-12-21`,
      method: 'GET',
    })
  })

  it('create: POST /bookings с JSON-телом и созданная бронь', async () => {
    const { api, fetchFn } = setup(json(booking, 201))

    await expect(api.create(input)).resolves.toEqual(booking)
    expect(firstCall(fetchFn)).toEqual({
      url: `${BASE_URL}/bookings`,
      method: 'POST',
      contentType: 'application/json',
      body: input,
    })
  })

  it('update: PATCH /bookings/:id только с переданными полями', async () => {
    const updated = { ...booking, title: 'Ретро' }
    const { api, fetchFn } = setup(json(updated))

    await expect(api.update('b1', { title: 'Ретро' })).resolves.toEqual(updated)
    expect(firstCall(fetchFn)).toEqual({
      url: `${BASE_URL}/bookings/b1`,
      method: 'PATCH',
      contentType: 'application/json',
      body: { title: 'Ретро' },
    })
  })

  it('remove: DELETE /bookings/:id, ответ 204 без тела', async () => {
    const { api, fetchFn } = setup(new Response(null, { status: 204 }))

    await expect(api.remove('b1')).resolves.toBeUndefined()
    expect(firstCall(fetchFn)).toMatchObject({ url: `${BASE_URL}/bookings/b1`, method: 'DELETE' })
  })

  it('id кодируется в URL', async () => {
    const { api, fetchFn } = setup(new Response(null, { status: 204 }))

    await api.remove('a/b c')
    expect(firstCall(fetchFn).url).toBe(`${BASE_URL}/bookings/a%2Fb%20c`)
  })
})

describe('bookings api: типизированные ошибки', () => {
  it('409 -> ConflictError с conflictWith', async () => {
    const { api } = setup(json({ code: 'CONFLICT', conflictWith: booking }, 409))

    const error = await rejectionOf(api.create(input))
    expect(error).toBeInstanceOf(ApiError)
    expect(error).toBeInstanceOf(ConflictError)
    expect(error).toMatchObject({ conflictWith: booking })
  })

  it.each([422, 400])('%i -> ValidationError с issues', async (status) => {
    const issues = [{ field: 'start', code: 'IN_PAST' }]
    const { api } = setup(json({ code: 'VALIDATION', issues }, status))

    const error = await rejectionOf(api.create(input))
    expect(error).toBeInstanceOf(ApiError)
    expect(error).toBeInstanceOf(ValidationError)
    expect(error).toMatchObject({ issues })
  })

  it('422 на удалении -> ValidationError', async () => {
    const issues = [{ field: 'date', code: 'IN_PAST' }]
    const { api } = setup(json({ code: 'VALIDATION', issues }, 422))

    expect(await rejectionOf(api.remove('b1'))).toBeInstanceOf(ValidationError)
  })

  it.each([
    ['update', (api: ReturnType<typeof createBookingsApi>) => api.update('b1', { title: 'x' })],
    ['remove', (api: ReturnType<typeof createBookingsApi>) => api.remove('b1')],
  ])('404 на %s -> NotFoundError', async (_name, call) => {
    const { api } = setup(json({ code: 'NOT_FOUND' }, 404))

    const error = await rejectionOf(call(api))
    expect(error).toBeInstanceOf(ApiError)
    expect(error).toBeInstanceOf(NotFoundError)
  })

  it('fetch бросает -> NetworkError с исходной ошибкой в cause', async () => {
    const cause = new TypeError('Failed to fetch')
    const { api } = setup(cause)

    const error = await rejectionOf(api.list('2026-12-21'))
    expect(error).toBeInstanceOf(ApiError)
    expect(error).toBeInstanceOf(NetworkError)
    expect(error).toMatchObject({ cause })
  })

  it('500 -> ServerError со status', async () => {
    const { api } = setup(json({ message: 'boom' }, 500))

    const error = await rejectionOf(api.list('2026-12-21'))
    expect(error).toBeInstanceOf(ApiError)
    expect(error).toBeInstanceOf(ServerError)
    expect(error).toMatchObject({ status: 500 })
  })
})

describe('bookings api: тело ошибки не той формы -> ServerError', () => {
  it.each([
    ['409 без conflictWith', json({ code: 'CONFLICT' }, 409), 409],
    ['422 без issues', json({ code: 'VALIDATION' }, 422), 422],
    ['422 не JSON', new Response('oops', { status: 422 }), 422],
  ])('%s', async (_name, response, status) => {
    const { api } = setup(response)

    const error = await rejectionOf(api.create(input))
    expect(error).toBeInstanceOf(ServerError)
    expect(error).toMatchObject({ status })
  })

  it('200 не JSON (index.html вместо API, если MSW не запустился) -> ServerError', async () => {
    const html = new Response('<!doctype html><html></html>', {
      status: 200,
      headers: { 'Content-Type': 'text/html' },
    })
    const { api } = setup(html)

    const error = await rejectionOf(api.list('2026-12-21'))
    expect(error).toBeInstanceOf(ServerError)
    expect(error).toMatchObject({ status: 200 })
  })
})
