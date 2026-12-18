import { type QueryClient, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { bookingsApi } from '../../api/client'
import { ConflictError, NotFoundError, ValidationError } from '../../api/errors'
import type { Booking, BookingInput } from '../../domain/types'

export const bookingKeys = {
  all: ['bookings'] as const,
  byDate: (date: string) => ['bookings', date] as const,
}

function sortByStart(bookings: Booking[]): Booking[] {
  // HH:mm с ведущими нулями сортируется как строка.
  return [...bookings].sort((a, b) => a.start.localeCompare(b.start))
}

export function useBookings(date: string) {
  return useQuery({
    queryKey: bookingKeys.byDate(date),
    queryFn: () => bookingsApi.list(date),
    select: sortByStart,
  })
}

/**
 * После успеха и после 404/409/422 данные на сервере могли измениться (в том числе чужими
 * руками), поэтому перезапрашиваем список. При сбое сети или 5xx перезапрос ничего не даст.
 * Инвалидируем весь префикс: обновятся только активные запросы, то есть выбранная дата.
 */
function refreshAfter(queryClient: QueryClient, error: Error | null) {
  const listMayHaveChanged =
    error === null ||
    error instanceof ConflictError ||
    error instanceof ValidationError ||
    error instanceof NotFoundError
  if (listMayHaveChanged) {
    return queryClient.invalidateQueries({ queryKey: bookingKeys.all })
  }
}

export function useCreateBooking() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: BookingInput) => bookingsApi.create(input),
    onSettled: (_data, error) => refreshAfter(queryClient, error),
  })
}

export function useUpdateBooking() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: Partial<BookingInput> }) =>
      bookingsApi.update(id, patch),
    onSettled: (_data, error) => refreshAfter(queryClient, error),
  })
}

export function useDeleteBooking() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => bookingsApi.remove(id),
    onSettled: (_data, error) => refreshAfter(queryClient, error),
  })
}
