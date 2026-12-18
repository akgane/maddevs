import { useRef, useState } from 'react'
import { buildSlots } from '../../domain/slots'
import { isPastDate } from '../../domain/status'
import { parseTime } from '../../domain/time'
import type { Booking } from '../../domain/types'
import { BookingFormDialog } from './BookingFormDialog'
import { BookingList } from './BookingList'
import styles from './BookingPage.module.css'
import { DatePicker } from './DatePicker'
import { DeleteBookingDialog } from './DeleteBookingDialog'
import { SlotGrid } from './SlotGrid'
import { useBookings } from './useBookings'
import { useNow } from './useNow'

/** Какой диалог открыт. Одновременно открыт не больше одного. */
type DialogState =
  | { kind: 'create'; start: number }
  | { kind: 'edit'; booking: Booking }
  | { kind: 'delete'; booking: Booking }

export function BookingPage() {
  const now = useNow()
  const [date, setDate] = useState(now.date)
  const [dialog, setDialog] = useState<DialogState | null>(null)
  // Результат последнего действия для aria-live: после закрытия диалога иначе тишина.
  const [announcement, setAnnouncement] = useState('')
  // Сюда уходит фокус, если кнопка, открывшая диалог, исчезла или стала недоступна.
  const bookingsHeadingRef = useRef<HTMLHeadingElement>(null)
  // Тот же запрос, что и в BookingList: TanStack Query отдаст его из кеша, без второго GET.
  const { data: bookings } = useBookings(date)

  function handleDateChange(nextDate: string) {
    setDate(nextDate)
    setDialog(null)
    setAnnouncement('')
  }

  const closeDialog = () => setDialog(null)
  const finishDialog = (message: string) => {
    setAnnouncement(message)
    setDialog(null)
  }

  return (
    <main className={styles.page}>
      <h1>Бронирование переговорной</h1>
      <p className={styles.hint}>Рабочий день 09:00–18:00</p>

      <DatePicker value={date} onChange={handleDateChange} />

      {isPastDate(date, now) && <p className={styles.banner}>Прошедшая дата: только просмотр.</p>}

      {/* Область есть всегда, иначе скринридер может не озвучить первое сообщение. */}
      <p aria-live="polite" className={styles.announcement}>
        {announcement}
      </p>

      {bookings && (
        <section aria-labelledby="slots-heading">
          <h2 id="slots-heading">Время</h2>
          <SlotGrid
            slots={buildSlots(date, bookings, now)}
            selectedStart={dialog?.kind === 'create' ? dialog.start : null}
            onSelect={(start) => setDialog({ kind: 'create', start })}
          />
        </section>
      )}

      <section aria-labelledby="bookings-heading">
        <h2 id="bookings-heading" ref={bookingsHeadingRef} tabIndex={-1}>
          Брони
        </h2>
        <BookingList
          date={date}
          now={now}
          onEdit={(booking) => setDialog({ kind: 'edit', booking })}
          onDelete={(booking) => setDialog({ kind: 'delete', booking })}
        />
      </section>

      {bookings && dialog?.kind === 'create' && (
        <BookingFormDialog
          // Новый слот или дата: новая форма с чистыми значениями.
          key={`create-${date}-${dialog.start}`}
          date={date}
          start={dialog.start}
          now={now}
          bookings={bookings}
          fallbackFocus={bookingsHeadingRef}
          onDone={finishDialog}
          onClose={closeDialog}
        />
      )}

      {bookings && dialog?.kind === 'edit' && (
        <BookingFormDialog
          key={`edit-${dialog.booking.id}`}
          date={date}
          start={parseTime(dialog.booking.start)}
          now={now}
          bookings={bookings}
          editing={dialog.booking}
          fallbackFocus={bookingsHeadingRef}
          onDone={finishDialog}
          onClose={closeDialog}
        />
      )}

      {dialog?.kind === 'delete' && (
        <DeleteBookingDialog
          key={`delete-${dialog.booking.id}`}
          booking={dialog.booking}
          fallbackFocus={bookingsHeadingRef}
          onDone={finishDialog}
          onClose={closeDialog}
        />
      )}
    </main>
  )
}
