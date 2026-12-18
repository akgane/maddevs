import { describe, expect, it, vi } from 'vitest'
import {
  ConflictError,
  NetworkError,
  NotFoundError,
  ServerError,
  ValidationError,
} from '../../api/errors'
import type { Booking } from '../../domain/types'
import { describeMutationError } from './serverErrors'

const planning: Booking = {
  id: 'n',
  date: '2026-12-21',
  start: '13:00',
  end: '14:00',
  title: 'Планёрка',
}

describe('describeMutationError', () => {
  it('409: интервал и название чужой брони', () => {
    expect(describeMutationError(new ConflictError(planning), 'save')).toEqual({
      message:
        'Время пересекается с бронью 13:00–14:00 «Планёрка». Список обновлён, выберите другое время.',
      fieldErrors: [],
    })
  })

  it('422 при сохранении: ошибки полей и общее сообщение', () => {
    const error = new ValidationError([
      { field: 'start', code: 'IN_PAST' },
      { field: 'end', code: 'TOO_LONG' },
    ])
    expect(describeMutationError(error, 'save')).toEqual({
      message: 'Сервер не принял бронь: Это время уже прошло. Бронь не длиннее 2 часов.',
      fieldErrors: [
        { field: 'start', message: 'Это время уже прошло.' },
        { field: 'end', message: 'Бронь не длиннее 2 часов.' },
      ],
    })
  })

  it('422 на date: только общее сообщение', () => {
    const error = new ValidationError([{ field: 'date', code: 'IN_PAST' }])
    expect(describeMutationError(error, 'save')).toEqual({
      message: 'Сервер не принял бронь: Это время уже прошло.',
      fieldErrors: [],
    })
  })

  it('400 (пустой issues): общее сообщение про формат', () => {
    expect(describeMutationError(new ValidationError([]), 'save').message).toBe(
      'Сервер не принял данные формы. Проверьте поля.',
    )
  })

  it('422 при удалении: бронь закончилась', () => {
    const error = new ValidationError([{ field: 'start', code: 'IN_PAST' }])
    expect(describeMutationError(error, 'delete').message).toBe(
      'Бронь уже закончилась, удалить её нельзя.',
    )
  })

  it.each([
    ['404', new NotFoundError(), 'save', 'Бронь уже удалена. Список обновлён.'],
    [
      'сеть',
      new NetworkError(new TypeError('x')),
      'delete',
      'Нет связи с сервером. Проверьте подключение и попробуйте ещё раз.',
    ],
    [
      '500 при сохранении',
      new ServerError(500),
      'save',
      'Не удалось сохранить бронь. Попробуйте ещё раз.',
    ],
    [
      '500 при удалении',
      new ServerError(500),
      'delete',
      'Не удалось удалить бронь. Попробуйте ещё раз.',
    ],
  ] as const)('%s', (_name, error, action, message) => {
    expect(describeMutationError(error, action)).toEqual({ message, fieldErrors: [] })
  })

  it('не ошибка API: общее сообщение и console.error', () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
    expect(describeMutationError(new Error('bug'), 'save').message).toBe(
      'Не удалось сохранить бронь. Попробуйте ещё раз.',
    )
    expect(consoleError).toHaveBeenCalled()
    consoleError.mockRestore()
  })
})
