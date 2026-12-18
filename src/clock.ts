import type { Now } from './domain/types'

function pad(value: number): string {
  return String(value).padStart(2, '0')
}

/** Date -> Now по локальному часовому поясу браузера. */
export function toNow(date: Date): Now {
  return {
    date: `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`,
    minutes: date.getHours() * 60 + date.getMinutes(),
  }
}

/** Единственное место в приложении, где берётся текущее время. */
export function getNow(): Now {
  return toNow(new Date())
}
