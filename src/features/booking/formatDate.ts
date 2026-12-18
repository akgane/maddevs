/** 2026-12-21 -> 21.12.2026, без new Date (см. AGENTS.md). */
export function formatDate(date: string): string {
  const [year, month, day] = date.split('-')
  return `${day}.${month}.${year}`
}
