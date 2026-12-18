import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { startMockWorker } from './mocks/browser'

const root = createRoot(document.getElementById('root')!)

// Mock API работает и в production: приложение рендерится только после старта worker'а.
let mockStarted = true
try {
  await startMockWorker()
} catch (error) {
  console.error('Mock API (MSW) failed to start', error)
  mockStarted = false
}

root.render(
  <StrictMode>
    {mockStarted ? (
      <App />
    ) : (
      <main>
        <h1>Бронирование переговорной</h1>
        <p role="alert">
          Не удалось запустить mock API: приложение работает без бэкенда, через service worker.
          Обновите страницу. Если не помогло, откройте сайт в обычном (не приватном) окне
          современного браузера.
        </p>
      </main>
    )}
  </StrictMode>,
)
