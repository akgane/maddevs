import { formatTime } from '../../domain/time'
import type { Slot, SlotStatus } from '../../domain/types'
import styles from './SlotGrid.module.css'

type Props = {
  slots: Slot[]
  selectedStart: number | null
  onSelect: (start: number) => void
}

const STATUS_LABELS: Record<SlotStatus, string> = {
  free: 'свободно',
  busy: 'занято',
  past: 'прошло',
}

/** Сетка слотов по 30 минут. Выбрать можно только свободный слот. */
export function SlotGrid({ slots, selectedStart, onSelect }: Props) {
  return (
    <ul className={styles.grid}>
      {slots.map((slot) => {
        const range = `${formatTime(slot.start)}–${formatTime(slot.end)}`
        const statusLabel = STATUS_LABELS[slot.status]

        return (
          <li key={slot.start}>
            <button
              type="button"
              className={`${styles.slot} ${styles[slot.status]}`}
              disabled={slot.status !== 'free'}
              aria-pressed={slot.start === selectedStart}
              aria-label={`${range}, ${statusLabel}`}
              onClick={() => onSelect(slot.start)}
            >
              <span className={styles.time}>{formatTime(slot.start)}</span>
              <span className={styles.status}>{statusLabel}</span>
            </button>
          </li>
        )
      })}
    </ul>
  )
}
