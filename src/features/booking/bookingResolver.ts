import type { FieldErrors, Resolver } from 'react-hook-form'
import type { z } from 'zod'
import { validateBooking } from '../../domain/rules'
import { TITLE_MAX_LENGTH, bookingInputSchema } from '../../domain/schema'
import type { BookingInput, ValidationContext } from '../../domain/types'
import { RULE_MESSAGES, conflictMessage } from './messages'

/** Значения полей формы. date не редактируется в форме, но входит в бронь. */
export type BookingFormValues = {
  date: string
  start: string
  end: string
  title: string
}

const FORMAT_MESSAGES: Record<keyof BookingFormValues, string> = {
  date: 'Некорректная дата.',
  start: 'Выберите время начала.',
  end: 'Выберите время конца.',
  title: `Название не длиннее ${TITLE_MAX_LENGTH} символов.`,
}

/**
 * Resolver формы: zod проверяет только формат, бизнес-правила проверяет validateBooking
 * из domain (тот же, что на сервере). Контекст (now, existing, editingId) приходит из useForm.
 */
export const bookingResolver: Resolver<BookingFormValues, ValidationContext, BookingInput> = (
  values,
  context,
) => {
  const parsed = bookingInputSchema.safeParse(values)
  if (!parsed.success) {
    return { values: {}, errors: formatErrors(parsed.error) }
  }
  if (!context) {
    throw new Error('bookingResolver: useForm({ context }) is required')
  }

  const result = validateBooking(parsed.data, context)
  if (result.ok) {
    return { values: parsed.data, errors: {} }
  }

  const errors: FieldErrors<BookingFormValues> = {}
  for (const issue of result.issues) {
    // На поле показываем первое нарушение, остальные проявятся после исправления.
    if (errors[issue.field]) continue
    const message =
      issue.code === 'OVERLAP' && result.conflictWith
        ? conflictMessage(result.conflictWith)
        : RULE_MESSAGES[issue.code]
    errors[issue.field] = { type: issue.code, message }
  }
  return { values: {}, errors }
}

function formatErrors(error: z.ZodError): FieldErrors<BookingFormValues> {
  const errors: FieldErrors<BookingFormValues> = {}
  for (const issue of error.issues) {
    const field = issue.path[0]
    if (isFormField(field) && !errors[field]) {
      errors[field] = { type: 'format', message: FORMAT_MESSAGES[field] }
    }
  }
  return errors
}

function isFormField(value: unknown): value is keyof BookingFormValues {
  return typeof value === 'string' && value in FORMAT_MESSAGES
}
