import type { Booking, RuleCode } from '../../domain/types'

/** Тексты для кодов правил из domain. Общие для формы и ответов сервера. */
export const RULE_MESSAGES: Record<RuleCode, string> = {
  OUTSIDE_WORKDAY: 'Время должно быть в пределах 09:00–18:00.',
  START_NOT_BEFORE_END: 'Конец должен быть позже начала.',
  TOO_SHORT: 'Бронь не короче 30 минут.',
  TOO_LONG: 'Бронь не длиннее 2 часов.',
  IN_PAST: 'Это время уже прошло.',
  OVERLAP: 'Время пересекается с другой бронью.',
}

export function conflictMessage(conflictWith: Booking): string {
  const title = conflictWith.title ? ` «${conflictWith.title}»` : ''
  return `Время пересекается с бронью ${conflictWith.start}–${conflictWith.end}${title}.`
}
