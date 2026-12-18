import { z } from 'zod'
import { TIME_PATTERN } from './time'

export const TITLE_MAX_LENGTH = 100

/** Реальная дата в формате YYYY-MM-DD (2026-02-30 не пройдёт). */
export const dateSchema = z.iso.date()

/**
 * Только формат: дата, HH:mm, title. Бизнес-правила в validateBooking.
 * Лишние поля отбрасываются, пустой title после trim убирается совсем.
 */
export const bookingInputSchema = z
  .object({
    date: dateSchema,
    start: z.string().regex(TIME_PATTERN),
    end: z.string().regex(TIME_PATTERN),
    title: z.string().trim().max(TITLE_MAX_LENGTH).optional(),
  })
  .transform(({ title, ...rest }) => (title ? { ...rest, title } : rest))
