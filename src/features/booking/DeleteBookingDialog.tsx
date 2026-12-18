import { type RefObject, useState } from 'react'
import type { Booking } from '../../domain/types'
import styles from './Dialog.module.css'
import { formatDate } from './formatDate'
import { describeMutationError } from './serverErrors'
import { useDeleteBooking } from './useBookings'
import { useModalDialog } from './useModalDialog'

type Props = {
  booking: Booking
  fallbackFocus: RefObject<HTMLElement | null>
  onDone: (message: string) => void
  onClose: () => void
}

/** Подтверждение удаления. Фокус при открытии на «Отмена»: первая кнопка в диалоге. */
export function DeleteBookingDialog({ booking, fallbackFocus, onDone, onClose }: Props) {
  const dialogRef = useModalDialog(fallbackFocus)
  const deleteBooking = useDeleteBooking()
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const isDeleting = deleteBooking.isPending

  async function handleDelete() {
    setErrorMessage(null)
    try {
      await deleteBooking.mutateAsync(booking.id)
      onDone(`Бронь ${booking.start}–${booking.end} удалена.`)
    } catch (error) {
      setErrorMessage(describeMutationError(error, 'delete').message)
    }
  }

  return (
    <dialog
      ref={dialogRef}
      className={styles.dialog}
      aria-labelledby="delete-booking-title"
      aria-describedby="delete-booking-description"
      onClose={onClose}
      onCancel={(event) => isDeleting && event.preventDefault()}
    >
      <div className={styles.form}>
        <h2 id="delete-booking-title">Удалить бронь?</h2>
        <p id="delete-booking-description" className={styles.date}>
          {booking.start}–{booking.end}
          {booking.title && ` «${booking.title}»`}, {formatDate(booking.date)}
        </p>

        {errorMessage && (
          <p role="alert" className={styles.formError}>
            {errorMessage}
          </p>
        )}

        <div className={styles.actions}>
          <button type="button" onClick={() => dialogRef.current?.close()} disabled={isDeleting}>
            Отмена
          </button>
          <button
            type="button"
            className={styles.danger}
            onClick={() => void handleDelete()}
            disabled={isDeleting}
          >
            {isDeleting ? 'Удаление…' : 'Удалить'}
          </button>
        </div>
      </div>
    </dialog>
  )
}
