import {
  ConflictError,
  NetworkError,
  NotFoundError,
  ServerError,
  ValidationError,
} from '../../api/errors'
import type { BookingIssue } from '../../domain/types'
import { RULE_MESSAGES, conflictMessage } from './messages'

/** Поле формы, на которое можно повесить ошибку сервера. date в форме не редактируется. */
export type FormFieldError = { field: 'start' | 'end'; message: string }

export type MutationErrorView = {
  /** Общее сообщение для role="alert". Есть всегда. */
  message: string
  /** Ошибки по полям из 422. */
  fieldErrors: FormFieldError[]
}

type Action = 'save' | 'delete'

/** Ошибка мутации -> текст для пользователя. Список после 404/409/422 уже перезапрошен хуком. */
export function describeMutationError(error: unknown, action: Action): MutationErrorView {
  if (error instanceof ConflictError) {
    return {
      message: `${conflictMessage(error.conflictWith)} Список обновлён, выберите другое время.`,
      fieldErrors: [],
    }
  }
  if (error instanceof ValidationError) {
    return describeValidation(error.issues, action)
  }
  if (error instanceof NotFoundError) {
    return { message: 'Бронь уже удалена. Список обновлён.', fieldErrors: [] }
  }
  if (error instanceof NetworkError) {
    return {
      message: 'Нет связи с сервером. Проверьте подключение и попробуйте ещё раз.',
      fieldErrors: [],
    }
  }
  if (!(error instanceof ServerError)) {
    // Не ошибка API: это баг, его надо видеть в консоли.
    console.error('Unexpected mutation error', error)
  }
  return {
    message:
      action === 'save'
        ? 'Не удалось сохранить бронь. Попробуйте ещё раз.'
        : 'Не удалось удалить бронь. Попробуйте ещё раз.',
    fieldErrors: [],
  }
}

function describeValidation(issues: BookingIssue[], action: Action): MutationErrorView {
  if (action === 'delete') {
    // Сервер отказывает в удалении только прошедшей брони.
    return { message: 'Бронь уже закончилась, удалить её нельзя.', fieldErrors: [] }
  }
  if (issues.length === 0) {
    // 400: формат не прошёл на сервере (в обход UI такое возможно).
    return { message: 'Сервер не принял данные формы. Проверьте поля.', fieldErrors: [] }
  }

  const messages = [...new Set(issues.map((issue) => RULE_MESSAGES[issue.code]))]
  return {
    message: `Сервер не принял бронь: ${messages.join(' ')}`,
    fieldErrors: issues.flatMap((issue) =>
      issue.field === 'date' ? [] : [{ field: issue.field, message: RULE_MESSAGES[issue.code] }],
    ),
  }
}
