// Строгий формат HH:mm, 00:00–23:59.
export const TIME_PATTERN = /^([01]\d|2[0-3]):([0-5]\d)$/

/** "09:30" -> 570. Формат должен быть проверен заранее (zod), иначе бросает Error. */
export function parseTime(value: string): number {
  const match = TIME_PATTERN.exec(value)
  if (!match) {
    throw new Error(`Invalid time format: "${value}", expected HH:mm`)
  }
  return Number(match[1]) * 60 + Number(match[2])
}

/** 570 -> "09:30". */
export function formatTime(minutes: number): string {
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  return `${String(hours).padStart(2, '0')}:${String(rest).padStart(2, '0')}`
}

/** Пересечение полуоткрытых интервалов [start, end): касание не считается. */
export function rangesOverlap(aStart: number, aEnd: number, bStart: number, bEnd: number): boolean {
  return aStart < bEnd && bStart < aEnd
}
