import { setupServer } from 'msw/node'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { createBookingsApi } from '../api/client'
import { ConflictError, NotFoundError, ServerError, ValidationError } from '../api/errors'
import type { Booking, BookingInput, Now } from '../domain/types'
import { type MockMode, createHandlers, mockModeFromSearch } from './handlers'
import { STORAGE_KEY } from './store'

const TODAY = '2026-12-21'
const TOMORROW = '2026-12-22'
const YESTERDAY = '2026-12-20'

// «Сейчас» сегодня 10:00.
const NOW: Now = { date: TODAY, minutes: 10 * 60 }

const server = setupServer()
const api = createBookingsApi({ baseUrl: 'http://localhost/api' })

/** Новый набор handler'ов: как перезагрузка страницы с ?mock=<mode>. */
function mock(mode: MockMode = 'normal') {
  server.resetHandlers(...createHandlers({ now: () => NOW, delayMs: 0, mode }))
}

/** Кладёт брони прямо в localStorage, минуя API. */
function seed(...bookings: Booking[]) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(bookings))
}

function input(start: string, end: string, date = TODAY): BookingInput {
  return { date, start, end }
}

async function rejectionOf(promise: Promise<unknown>): Promise<unknown> {
  try {
    await promise
  } catch (error) {
    return error
  }
  throw new Error('Expected the promise to reject')
}

const upcoming: Booking = { id: 'up', date: TODAY, start: '11:00', end: '12:00', title: 'Планёрка' }
const ongoing: Booking = { id: 'on', date: TODAY, start: '09:30', end: '10:30' }
const past: Booking = { id: 'past', date: YESTERDAY, start: '10:00', end: '11:00' }

beforeAll(() => server.listen({ onUnhandledFrame: 'error' }))
beforeEach(() => {
  localStorage.clear()
  mock()
})
afterAll(() => server.close())
afterEach(() => server.resetHandlers())

describe('GET /bookings', () => {
  it('отдаёт брони только на запрошенную дату', async () => {
    const tomorrow: Booking = { ...upcoming, id: 'tm', date: TOMORROW }
    seed(upcoming, tomorrow)

    await expect(api.list(TODAY)).resolves.toEqual([upcoming])
  })

  it('читает localStorage на каждый запрос', async () => {
    await expect(api.list(TODAY)).resolves.toEqual([])
    seed(upcoming)
    await expect(api.list(TODAY)).resolves.toEqual([upcoming])
  })

  it('неверная дата -> 400 VALIDATION с пустым issues', async () => {
    const error = await rejectionOf(api.list('21.12.2026'))
    expect(error).toBeInstanceOf(ValidationError)
    expect(error).toMatchObject({ issues: [] })
  })
})

describe('POST /bookings', () => {
  it('создаёт бронь: id, обрезанный title, сохраняется в хранилище', async () => {
    const created = await api.create({ ...input('12:00', '13:00'), title: '  Ретро  ' })

    expect(created).toMatchObject({ date: TODAY, start: '12:00', end: '13:00', title: 'Ретро' })
    expect(created.id).toEqual(expect.any(String))
    await expect(api.list(TODAY)).resolves.toEqual([created])
  })

  it('касание границ с соседними бронями допустимо', async () => {
    seed(upcoming)

    await expect(api.create(input('10:00', '11:00'))).resolves.toMatchObject({ start: '10:00' })
    await expect(api.create(input('12:00', '13:00'))).resolves.toMatchObject({ start: '12:00' })
  })

  it('пересечение -> 409 ConflictError с conflictWith, бронь не создаётся', async () => {
    seed(upcoming)

    const error = await rejectionOf(api.create(input('11:30', '12:30')))
    expect(error).toBeInstanceOf(ConflictError)
    expect(error).toMatchObject({ conflictWith: upcoming })
    await expect(api.list(TODAY)).resolves.toEqual([upcoming])
  })

  it('прошедшее время -> 422 IN_PAST', async () => {
    const error = await rejectionOf(api.create(input('09:30', '10:30')))
    expect(error).toBeInstanceOf(ValidationError)
    expect(error).toMatchObject({ issues: [{ field: 'start', code: 'IN_PAST' }] })
  })

  it('422 раньше 409: в issues нет OVERLAP', async () => {
    seed(ongoing)

    const error = await rejectionOf(api.create(input('09:00', '10:30')))
    expect(error).toBeInstanceOf(ValidationError)
    expect(error).toMatchObject({ issues: [{ field: 'start', code: 'IN_PAST' }] })
  })

  it.each([
    ['время не HH:mm', input('9:00', '10:00')],
    ['title длиннее 100', { ...input('12:00', '13:00'), title: 'a'.repeat(101) }],
  ])('неверный формат (%s) -> 400 VALIDATION с пустым issues', async (_name, body) => {
    const error = await rejectionOf(api.create(body))
    expect(error).toBeInstanceOf(ValidationError)
    expect(error).toMatchObject({ issues: [] })
  })
})

describe('PATCH /bookings/:id', () => {
  it('сдвиг внутри собственного интервала не конфликтует сам с собой', async () => {
    seed(upcoming)

    const updated = await api.update(upcoming.id, { start: '11:30', end: '12:30' })
    expect(updated).toEqual({ ...upcoming, start: '11:30', end: '12:30' })
    await expect(api.list(TODAY)).resolves.toEqual([updated])
  })

  it('частичный: меняется только title, время остаётся', async () => {
    seed(upcoming)

    await expect(api.update(upcoming.id, { title: 'Ретро' })).resolves.toEqual({
      ...upcoming,
      title: 'Ретро',
    })
  })

  it('пересечение с другой бронью -> 409', async () => {
    const other: Booking = { id: 'other', date: TODAY, start: '12:00', end: '13:00' }
    seed(upcoming, other)

    const error = await rejectionOf(api.update(upcoming.id, { end: '12:30' }))
    expect(error).toBeInstanceOf(ConflictError)
    expect(error).toMatchObject({ conflictWith: other })
  })

  it('идущую бронь нельзя изменить даже только title -> 422 IN_PAST', async () => {
    seed(ongoing)

    const error = await rejectionOf(api.update(ongoing.id, { title: 'Ретро' }))
    expect(error).toBeInstanceOf(ValidationError)
    expect(error).toMatchObject({ issues: [{ field: 'start', code: 'IN_PAST' }] })
  })

  it('несуществующая бронь -> 404, даже если тело неверное (404 раньше 422)', async () => {
    const error = await rejectionOf(api.update('missing', { start: '9:00' }))
    expect(error).toBeInstanceOf(NotFoundError)
  })
})

describe('DELETE /bookings/:id', () => {
  it.each([
    ['будущую', upcoming],
    ['идущую', ongoing],
  ])('%s бронь можно удалить', async (_name, booking) => {
    seed(booking)

    await expect(api.remove(booking.id)).resolves.toBeUndefined()
    await expect(api.list(booking.date)).resolves.toEqual([])
  })

  it('прошедшую бронь удалить нельзя -> 422 IN_PAST', async () => {
    seed(past)

    const error = await rejectionOf(api.remove(past.id))
    expect(error).toBeInstanceOf(ValidationError)
    expect(error).toMatchObject({ issues: [{ field: 'start', code: 'IN_PAST' }] })
    await expect(api.list(YESTERDAY)).resolves.toEqual([past])
  })

  it('несуществующая бронь -> 404', async () => {
    expect(await rejectionOf(api.remove('missing'))).toBeInstanceOf(NotFoundError)
  })
})

describe('?mock=fail', () => {
  it('GET списка -> 500 ServerError', async () => {
    mock('fail')

    const error = await rejectionOf(api.list(TODAY))
    expect(error).toBeInstanceOf(ServerError)
    expect(error).toMatchObject({ status: 500 })
  })
})

describe('?mock=conflict', () => {
  it('первый POST получает 409: соперник занял этот же интервал и виден в списке', async () => {
    mock('conflict')

    const error = await rejectionOf(api.create(input('12:00', '13:00')))
    expect(error).toBeInstanceOf(ConflictError)
    expect(error).toMatchObject({
      conflictWith: { date: TODAY, start: '12:00', end: '13:00', title: 'Другой пользователь' },
    })
    await expect(api.list(TODAY)).resolves.toEqual([(error as ConflictError).conflictWith])
  })

  it('после первого 409 сервер ведёт себя как обычно', async () => {
    mock('conflict')
    await rejectionOf(api.create(input('12:00', '13:00')))

    await expect(api.create(input('14:00', '15:00'))).resolves.toMatchObject({ start: '14:00' })
  })

  it('первый PATCH тоже получает 409, а не конфликт с самим собой', async () => {
    seed(upcoming)
    mock('conflict')

    const error = await rejectionOf(api.update(upcoming.id, { start: '13:00', end: '14:00' }))
    expect(error).toBeInstanceOf(ConflictError)
    expect(error).toMatchObject({ conflictWith: { start: '13:00', end: '14:00' } })
    expect((error as ConflictError).conflictWith.id).not.toBe(upcoming.id)
  })

  it('запись, отклонённая с 422, не расходует соперника', async () => {
    mock('conflict')

    expect(await rejectionOf(api.create(input('09:00', '09:30')))).toBeInstanceOf(ValidationError)
    expect(await rejectionOf(api.create(input('12:00', '13:00')))).toBeInstanceOf(ConflictError)
  })
})

describe('mockModeFromSearch', () => {
  it.each([
    ['?mock=fail', 'fail'],
    ['?mock=conflict', 'conflict'],
    ['?date=2026-12-21&mock=conflict', 'conflict'],
    ['', 'normal'],
    ['?mock=unknown', 'normal'],
  ])('%j -> %s', (search, mode) => {
    expect(mockModeFromSearch(search)).toBe(mode)
  })
})
