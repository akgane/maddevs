import { useState } from 'react'
import { buildSlots } from '../../domain/slots'
import { isPastDate } from '../../domain/status'
import { BookingList } from './BookingList'
import { CreateBookingDialog } from './CreateBookingDialog'
import styles from './BookingPage.module.css'
import { DatePicker } from './DatePicker'
import { SlotGrid } from './SlotGrid'
import { useBookings } from './useBookings'
import { useNow } from './useNow'

export function BookingPage() {
  const now = useNow()
  const [date, setDate] = useState(now.date)
  // Выбранный старт слота в минутах: пока он задан, открыта форма создания.
  const [selectedStart, setSelectedStart] = useState<number | null>(null)
  // Тот же запрос, что и в BookingList: TanStack Query отдаст его из кеша, без второго GET.
  const { data: bookings } = useBookings(date)

  function handleDateChange(nextDate: string) {
    setDate(nextDate)
    setSelectedStart(null)
  }

  return (
    <main className={styles.page}>
      <h1>Бронирование переговорной</h1>
      <p className={styles.hint}>Рабочий день 09:00–18:00</p>

      <DatePicker value={date} onChange={handleDateChange} />

      {isPastDate(date, now) && <p className={styles.banner}>Прошедшая дата: только просмотр.</p>}

      {bookings && (
        <section aria-labelledby="slots-heading">
          <h2 id="slots-heading">Время</h2>
          <SlotGrid
            slots={buildSlots(date, bookings, now)}
            selectedStart={selectedStart}
            onSelect={setSelectedStart}
          />
        </section>
      )}

      {bookings && selectedStart !== null && (
        <CreateBookingDialog
          // Новый слот или дата: новая форма с чистыми значениями.
          key={`${date}-${selectedStart}`}
          date={date}
          start={selectedStart}
          now={now}
          bookings={bookings}
          onClose={() => setSelectedStart(null)}
        />
      )}

      <section aria-labelledby="bookings-heading">
        <h2 id="bookings-heading">Брони</h2>
        <BookingList date={date} now={now} />
      </section>
    </main>
  )
}
