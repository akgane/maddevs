import type { Booking, BookingIssue } from '../domain/types'

// name задаём строкой явно: имена классов в production-сборке минифицируются.

/** Базовый класс всех ошибок API. */
export class ApiError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options)
    this.name = 'ApiError'
  }
}

/** 409: слот уже занят другой бронью. */
export class ConflictError extends ApiError {
  readonly conflictWith: Booking

  constructor(conflictWith: Booking) {
    super('Booking overlaps an existing booking')
    this.name = 'ConflictError'
    this.conflictWith = conflictWith
  }
}

/** 400 / 422: нарушены правила брони. */
export class ValidationError extends ApiError {
  readonly issues: BookingIssue[]

  constructor(issues: BookingIssue[]) {
    super('Booking validation failed')
    this.name = 'ValidationError'
    this.issues = issues
  }
}

/** 404: брони больше нет. */
export class NotFoundError extends ApiError {
  constructor() {
    super('Booking not found')
    this.name = 'NotFoundError'
  }
}

/** fetch не получил ответа (нет сети, CORS). */
export class NetworkError extends ApiError {
  constructor(cause: unknown) {
    super('Network request failed', { cause })
    this.name = 'NetworkError'
  }
}

/** Любой другой неуспешный ответ или тело ошибки не той формы. */
export class ServerError extends ApiError {
  readonly status: number

  constructor(status: number) {
    super(`Unexpected response with status ${status}`)
    this.name = 'ServerError'
    this.status = status
  }
}
