import { NetworkError } from '../../api/errors'
import { canDelete, canEdit, getBookingStatus } from '../../domain/status'
import type { Booking, BookingStatus, Now } from '../../domain/types'
import styles from './BookingPage.module.css'
import { useBookings } from './useBookings'

type Props = {
  date: string
  now: Now
  onEdit: (booking: Booking) => void
  onDelete: (booking: Booking) => void
}

const STATUS_LABELS: Record<BookingStatus, string | null> = {
  past: 'прошла',
  ongoing: 'идёт сейчас',
  upcoming: null,
}

export function BookingList({ date, now, onEdit, onDelete }: Props) {
  const { data, error, isError, refetch } = useBookings(date)
  const retry = () => void refetch()

  if (data === undefined) {
    return isError ? (
      <div role="alert" className={styles.error}>
        <p>
          {error instanceof NetworkError
            ? 'Нет связи с сервером. Проверьте подключение.'
            : 'Не удалось загрузить брони.'}
        </p>
        <button type="button" onClick={retry}>
          Повторить
        </button>
      </div>
    ) : (
      <p role="status" className={styles.state}>
        Загрузка…
      </p>
    )
  }

  // Перезапрос упал, но прошлые данные есть: показываем их и предупреждаем, что они могли устареть.
  const staleWarning = isError && (
    <div role="alert" className={styles.error}>
      <p>Не удалось обновить список, показаны прежние данные.</p>
      <button type="button" onClick={retry}>
        Повторить
      </button>
    </div>
  )

  if (data.length === 0) {
    return (
      <>
        {staleWarning}
        <p className={styles.state}>На эту дату броней нет.</p>
      </>
    )
  }

  return (
    <>
      {staleWarning}
      <ul className={styles.list} aria-label="Брони на выбранную дату">
        {data.map((booking) => (
          <BookingItem
            key={booking.id}
            booking={booking}
            now={now}
            onEdit={onEdit}
            onDelete={onDelete}
          />
        ))}
      </ul>
    </>
  )
}

type ItemProps = Omit<Props, 'date'> & { booking: Booking }

function BookingItem({ booking, now, onEdit, onDelete }: ItemProps) {
  const status = getBookingStatus(booking, now)
  const label = STATUS_LABELS[status]
  // Будущую можно менять и удалять, идущую только удалять, прошедшую никак (правила в domain).
  const editable = canEdit(booking, now)
  const deletable = canDelete(booking, now)
  const range = `${booking.start}–${booking.end}`

  return (
    <li className={`${styles.item} ${status === 'past' ? styles.itemPast : ''}`}>
      <span className={styles.time}>
        {booking.start}–{booking.end}
      </span>
      <span className={styles.title}>{booking.title ?? 'Без названия'}</span>
      {label && <span className={`${styles.badge} ${styles[status]}`}>{label}</span>}
      {(editable || deletable) && (
        <span className={styles.actions}>
          {editable && (
            <button
              type="button"
              aria-label={`Изменить бронь ${range}`}
              onClick={() => onEdit(booking)}
            >
              Изменить
            </button>
          )}
          {deletable && (
            <button
              type="button"
              aria-label={`Удалить бронь ${range}`}
              onClick={() => onDelete(booking)}
            >
              Удалить
            </button>
          )}
        </span>
      )}
    </li>
  )
}
