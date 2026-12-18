import { type RefObject, useEffect, useState } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { buildSlots, getEndOptions } from '../../domain/slots'
import { formatTime, parseTime } from '../../domain/time'
import type { Booking, BookingInput, Now, ValidationContext } from '../../domain/types'
import { type BookingFormValues, bookingResolver } from './bookingResolver'
import { formatDate } from './formatDate'
import { describeMutationError } from './serverErrors'
import styles from './Dialog.module.css'
import { useCreateBooking, useUpdateBooking } from './useBookings'
import { useModalDialog } from './useModalDialog'

type Props = {
  date: string
  /** Старт для новой брони (из слота). При редактировании берётся из editing. */
  start: number
  now: Now
  bookings: Booking[]
  /** Бронь, которую редактируем. Без неё форма создаёт новую. */
  editing?: Booking
  /** Куда вернуть фокус, если элемент, с которого открыли форму, стал недоступен. */
  fallbackFocus: RefObject<HTMLElement | null>
  /** Успешное сохранение: сообщение для области статуса. Страница закрывает диалог. */
  onDone: (message: string) => void
  onClose: () => void
}

const SLOT_SUFFIX = { free: '', busy: ' (занято)', past: ' (прошло)' } as const

export function BookingFormDialog({
  date,
  start,
  now,
  bookings,
  editing,
  fallbackFocus,
  onDone,
  onClose,
}: Props) {
  const dialogRef = useModalDialog(fallbackFocus)
  const createBooking = useCreateBooking()
  const updateBooking = useUpdateBooking()
  // Сообщение об ошибке сервера живёт вне errors react-hook-form: полный trigger() после
  // перезапроса списка заменяет errors целиком и стёр бы его.
  const [serverError, setServerError] = useState<string | null>(null)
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
    // editingId: при редактировании бронь не конфликтует сама с собой.
    context: { now, existing: bookings, editingId: editing?.id },
    mode: 'onChange',
    defaultValues: editing
      ? { date, start: editing.start, end: editing.end, title: editing.title ?? '' }
      : {
          date,
          start: formatTime(start),
          // Свободный слот гарантирует, что 30 минут от его начала свободны.
          end: formatTime(start + 30),
          title: '',
        },
  })

  // Список обновился или прошла минута: перепроверяем, чтобы пересечение и прошлое
  // были видны до отправки.
  useEffect(() => {
    void trigger()
  }, [trigger, now, bookings])

  // Своя бронь не делает свои слоты занятыми: внутри своего интервала двигаться можно.
  const slots = buildSlots(
    date,
    bookings.filter((booking) => booking.id !== editing?.id),
    now,
  )
  const endOptions = getEndOptions(parseTime(useWatch({ control, name: 'start' })))

  function handleStartChange(nextStart: string) {
    // Конец, который не подходит новому старту, сдвигаем на минимальную длительность.
    const allowedEnds = getEndOptions(parseTime(nextStart)).map(formatTime)
    if (!allowedEnds.includes(getValues('end'))) {
      setValue('end', allowedEnds[0], { shouldValidate: true })
    }
  }

  async function onValid(input: BookingInput) {
    setServerError(null)
    try {
      if (editing) {
        // Пустой title схема убирает, а PATCH склеивается с текущей бронью. Чтобы стереть
        // название, отправляем его явно пустой строкой.
        await updateBooking.mutateAsync({
          id: editing.id,
          patch: { ...input, title: input.title ?? '' },
        })
      } else {
        await createBooking.mutateAsync(input)
      }
      const range = `${input.start}–${input.end}`
      onDone(editing ? `Бронь ${range} сохранена.` : `Бронь ${range} создана.`)
    } catch (error) {
      // Форма остаётся открытой со всем, что ввёл пользователь. Список после 404/409/422
      // перезапрошен хуком, а эффект с trigger() перепроверит форму на свежих данных.
      const view = describeMutationError(error, 'save')
      for (const { field, message } of view.fieldErrors) {
        setError(field, { type: 'server', message })
      }
      // Общее сообщение показываем всегда: ошибки полей может стереть повторная проверка
      // на клиенте (например, гонка «слот стал прошлым», пока клиентское «сейчас» не дотикало).
      setServerError(view.message)
    }
  }

  return (
    <dialog
      ref={dialogRef}
      className={styles.dialog}
      aria-labelledby="booking-form-title"
      onClose={onClose}
      // Пока идёт отправка, Esc не закрывает диалог.
      onCancel={(event) => isSubmitting && event.preventDefault()}
    >
      <form className={styles.form} noValidate onSubmit={handleSubmit(onValid)}>
        <h2 id="booking-form-title">{editing ? 'Изменить бронь' : 'Новая бронь'}</h2>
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

        {(errors.date || serverError) && (
          <p role="alert" className={styles.formError}>
            {serverError ?? errors.date?.message}
          </p>
        )}

        <div className={styles.actions}>
          <button type="button" onClick={() => dialogRef.current?.close()} disabled={isSubmitting}>
            Отмена
          </button>
          <button type="submit" className={styles.primary} disabled={isSubmitting}>
            {isSubmitting ? 'Сохранение…' : editing ? 'Сохранить' : 'Создать'}
          </button>
        </div>
      </form>
    </dialog>
  )
}
