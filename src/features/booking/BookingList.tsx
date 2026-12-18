import { NetworkError } from '../../api/errors'
import { getBookingStatus } from '../../domain/status'
import type { Booking, BookingStatus, Now } from '../../domain/types'
import styles from './BookingPage.module.css'
import { useBookings } from './useBookings'

type Props = {
  date: string
  now: Now
}

const STATUS_LABELS: Record<BookingStatus, string | null> = {
  past: 'прошла',
  ongoing: 'идёт сейчас',
  upcoming: null,
}

export function BookingList({ date, now }: Props) {
  const { data, error, isPending, isError, refetch } = useBookings(date)

  if (isPending) {
    return (
      <p role="status" className={styles.state}>
        Загрузка…
      </p>
    )
  }

  if (isError) {
    return (
      <div role="alert" className={styles.error}>
        <p>
          {error instanceof NetworkError
            ? 'Нет связи с сервером. Проверьте подключение.'
            : 'Не удалось загрузить брони.'}
        </p>
        <button type="button" onClick={() => void refetch()}>
          Повторить
        </button>
      </div>
    )
  }

  if (data.length === 0) {
    return <p className={styles.state}>На эту дату броней нет.</p>
  }

  return (
    <ul className={styles.list} aria-label="Брони на выбранную дату">
      {data.map((booking) => (
        <BookingItem key={booking.id} booking={booking} now={now} />
      ))}
    </ul>
  )
}

function BookingItem({ booking, now }: { booking: Booking; now: Now }) {
  const status = getBookingStatus(booking, now)
  const label = STATUS_LABELS[status]

  return (
    <li className={`${styles.item} ${status === 'past' ? styles.itemPast : ''}`}>
      <span className={styles.time}>
        {booking.start}–{booking.end}
      </span>
      <span className={styles.title}>{booking.title ?? 'Без названия'}</span>
      {label && <span className={`${styles.badge} ${styles[status]}`}>{label}</span>}
    </li>
  )
}
