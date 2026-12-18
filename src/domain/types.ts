/** Бронь. Даты `YYYY-MM-DD`, время `HH:mm` (формат API и хранилища). */
export type Booking = {
  id: string
  date: string
  start: string
  end: string
  title?: string
}

export type BookingInput = Omit<Booking, 'id'>

/** «Сейчас» в локальном часовом поясе: дата и минуты от полуночи. */
export type Now = {
  date: string
  minutes: number
}

export type ValidationContext = {
  now: Now
  existing: Booking[]
  editingId?: string
}

export type RuleCode =
  'OUTSIDE_WORKDAY' | 'START_NOT_BEFORE_END' | 'TOO_SHORT' | 'TOO_LONG' | 'IN_PAST' | 'OVERLAP'

export type BookingIssue = {
  field: 'date' | 'start' | 'end'
  code: RuleCode
}

export type ValidationResult =
  { ok: true } | { ok: false; issues: BookingIssue[]; conflictWith?: Booking }

export type BookingStatus = 'past' | 'ongoing' | 'upcoming'

export type SlotStatus = 'free' | 'busy' | 'past'

/** Слот сетки. Время в минутах от полуночи. */
export type Slot = {
  start: number
  end: number
  status: SlotStatus
}
