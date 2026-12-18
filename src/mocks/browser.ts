import { setupWorker } from 'msw/browser'
import { getNow } from '../clock'
import { createHandlers, mockModeFromSearch } from './handlers'

const MOCK_DELAY_MS = 400

/** Запускает mock API в service worker. Режим ?mock= читается один раз при загрузке страницы. */
export async function startMockWorker(): Promise<void> {
  const worker = setupWorker(
    ...createHandlers({
      now: getNow,
      delayMs: MOCK_DELAY_MS,
      mode: mockModeFromSearch(window.location.search),
    }),
  )
  // Всё, что не /api (ассеты Vite, favicon), идёт мимо мока.
  await worker.start({ onUnhandledFrame: 'bypass' })
}
