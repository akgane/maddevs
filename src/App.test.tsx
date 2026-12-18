import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import App from './App'

// Smoke-тест каркаса: проверяет, что jsdom, Testing Library и jest-dom настроены.
describe('App', () => {
  it('рендерит заголовок', () => {
    render(<App />)
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Бронирование переговорной')
  })
})
