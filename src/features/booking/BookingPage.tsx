import { useState } from 'react'
import { isPastDate } from '../../domain/status'
import { BookingList } from './BookingList'
import styles from './BookingPage.module.css'
import { DatePicker } from './DatePicker'
import { useNow } from './useNow'

export function BookingPage() {
  const now = useNow()
  const [date, setDate] = useState(now.date)

  return (
    <main className={styles.page}>
      <h1>Бронирование переговорной</h1>
      <p className={styles.hint}>Рабочий день 09:00–18:00</p>

      <DatePicker value={date} onChange={setDate} />

      {isPastDate(date, now) && <p className={styles.banner}>Прошедшая дата: только просмотр.</p>}

      <section aria-labelledby="bookings-heading">
        <h2 id="bookings-heading">Брони</h2>
        <BookingList date={date} now={now} />
      </section>
    </main>
  )
}
