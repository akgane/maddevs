import { useEffect, useRef } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { buildSlots, getEndOptions } from '../../domain/slots'
import { formatTime, parseTime } from '../../domain/time'
import type { Booking, BookingInput, Now, ValidationContext } from '../../domain/types'
import { type BookingFormValues, bookingResolver } from './bookingResolver'
import styles from './CreateBookingDialog.module.css'
import { useCreateBooking } from './useBookings'

type Props = {
  date: string
  start: number
  now: Now
  bookings: Booking[]
  onClose: () => void
}

const SLOT_SUFFIX = { free: '', busy: ' (занято)', past: ' (прошло)' } as const

export function CreateBookingDialog({ date, start, now, bookings, onClose }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const createBooking = useCreateBooking()
  const {
    register,
    handleSubmit,
    setValue,
    getValues,
    setError,
    trigger,
    control,
    formState: { errors, isSubmitting },
  } = useForm<BookingFormValues, ValidationContext, BookingInput>({
    resolver: bookingResolver,
    // Контекст читается при каждой проверке: свежие брони и «сейчас».
    context: { now, existing: bookings },
    mode: 'onChange',
    defaultValues: {
      date,
      start: formatTime(start),
      // Свободный слот гарантирует, что 30 минут от его начала свободны.
      end: formatTime(start + 30),
      title: '',
    },
  })

  // Модальное открытие и возврат фокуса на элемент, с которого открыли (слот).
  useEffect(() => {
    const opener = document.activeElement
    dialogRef.current?.showModal()
    return () => {
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus()
    }
  }, [])

  // Список обновился или прошла минута: перепроверяем, чтобы пересечение и прошлое
  // были видны до отправки.
  useEffect(() => {
    void trigger()
  }, [trigger, now, bookings])

  const slots = buildSlots(date, bookings, now)
  const endOptions = getEndOptions(parseTime(useWatch({ control, name: 'start' })))

  function handleStartChange(nextStart: string) {
    // Конец, который не подходит новому старту, сдвигаем на минимальную длительность.
    const allowedEnds = getEndOptions(parseTime(nextStart)).map(formatTime)
    if (!allowedEnds.includes(getValues('end'))) {
      setValue('end', allowedEnds[0], { shouldValidate: true })
    }
  }

  async function onValid(input: BookingInput) {
    try {
      await createBooking.mutateAsync(input)
      // Страница размонтирует диалог, cleanup эффекта вернёт фокус.
      onClose()
    } catch (error) {
      // Подробная обработка 409/422/404/сети будет на шаге 9.
      console.error('Create booking failed', error)
      setError('root.server', { message: 'Не удалось сохранить бронь. Попробуйте ещё раз.' })
    }
  }

  return (
    <dialog
      ref={dialogRef}
      className={styles.dialog}
      aria-labelledby="create-booking-title"
      onClose={onClose}
      // Пока идёт отправка, Esc не закрывает диалог.
      onCancel={(event) => isSubmitting && event.preventDefault()}
    >
      <form className={styles.form} noValidate onSubmit={handleSubmit(onValid)}>
        <h2 id="create-booking-title">Новая бронь</h2>
        <p className={styles.date}>{formatDate(date)}</p>

        <div className={styles.row}>
          <div className={styles.field}>
            <label htmlFor="booking-start">Начало</label>
            <select
              id="booking-start"
              aria-invalid={Boolean(errors.start)}
              aria-describedby="booking-start-error"
              {...register('start', {
                // Ошибки интервала domain вешает и на start, и на end: проверяем оба поля.
                deps: 'end',
                onChange: (event) => handleStartChange(event.target.value),
              })}
            >
              {slots.map((slot) => (
                <option
                  key={slot.start}
                  value={formatTime(slot.start)}
                  disabled={slot.status !== 'free'}
                >
                  {formatTime(slot.start)}
                  {SLOT_SUFFIX[slot.status]}
                </option>
              ))}
            </select>
            <p id="booking-start-error" className={styles.error} aria-live="polite">
              {errors.start?.message}
            </p>
          </div>

          <div className={styles.field}>
            <label htmlFor="booking-end">Конец</label>
            <select
              id="booking-end"
              aria-invalid={Boolean(errors.end)}
              aria-describedby="booking-end-error"
              {...register('end', { deps: 'start' })}
            >
              {endOptions.map((end) => (
                <option key={end} value={formatTime(end)}>
                  {formatTime(end)}
                </option>
              ))}
            </select>
            <p id="booking-end-error" className={styles.error} aria-live="polite">
              {errors.end?.message}
            </p>
          </div>
        </div>

        <div className={styles.field}>
          <label htmlFor="booking-title">Название (необязательно)</label>
          <input
            id="booking-title"
            type="text"
            autoComplete="off"
            aria-invalid={Boolean(errors.title)}
            aria-describedby="booking-title-error"
            {...register('title')}
          />
          <p id="booking-title-error" className={styles.error} aria-live="polite">
            {errors.title?.message}
          </p>
        </div>

        {(errors.date || errors.root?.server) && (
          <p role="alert" className={styles.formError}>
            {errors.date?.message ?? errors.root?.server?.message}
          </p>
        )}

        <div className={styles.actions}>
          <button type="button" onClick={() => dialogRef.current?.close()} disabled={isSubmitting}>
            Отмена
          </button>
          <button type="submit" className={styles.primary} disabled={isSubmitting}>
            {isSubmitting ? 'Сохранение…' : 'Создать'}
          </button>
        </div>
      </form>
    </dialog>
  )
}

/** 2026-12-21 -> 21.12.2026, без new Date (см. AGENTS.md). */
function formatDate(date: string): string {
  const [year, month, day] = date.split('-')
  return `${day}.${month}.${year}`
}
