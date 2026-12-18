import { QueryClient } from '@tanstack/react-query'
import { NetworkError, ServerError } from './api/errors'

/** Запрос повторяем один раз и только при временных сбоях: сеть или 5xx. 4xx не повторяем. */
export function shouldRetry(failureCount: number, error: Error): boolean {
  return failureCount < 1 && (error instanceof NetworkError || error instanceof ServerError)
}

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: { retry: shouldRetry },
  },
})
