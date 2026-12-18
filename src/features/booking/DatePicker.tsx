import styles from './BookingPage.module.css'

type Props = {
  value: string
  onChange: (date: string) => void
}

export function DatePicker({ value, onChange }: Props) {
  return (
    <div className={styles.field}>
      <label htmlFor="booking-date">Дата</label>
      <input
        id="booking-date"
        type="date"
        value={value}
        required
        // Пустое значение (очистка поля) игнорируем: без даты списка нет.
        onChange={(event) => event.target.value && onChange(event.target.value)}
      />
    </div>
  )
}
