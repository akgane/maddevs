import { describe, expect, it } from 'vitest'
import { ConflictError, NetworkError, NotFoundError, ServerError } from './api/errors'
import { shouldRetry } from './queryClient'

describe('shouldRetry', () => {
  it.each([
    ['NetworkError, первая неудача', 0, new NetworkError(new TypeError('x')), true],
    ['ServerError, первая неудача', 0, new ServerError(500), true],
    ['ServerError, уже повторяли', 1, new ServerError(500), false],
    ['NotFoundError', 0, new NotFoundError(), false],
    [
      'ConflictError',
      0,
      new ConflictError({ id: 'b', date: '2026-12-21', start: '10:00', end: '11:00' }),
      false,
    ],
  ])('%s -> %s', (_name, failureCount, error, expected) => {
    expect(shouldRetry(failureCount, error)).toBe(expected)
  })
})
