import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import { afterEach } from 'vitest'

// Без globals: true Testing Library не чистит DOM сама, делаем это явно.
afterEach(() => {
  cleanup()
})

// jsdom не реализует <dialog>.showModal() и close(). Минимальный полифил:
// открытие с фокусом на первый доступный элемент (как в браузере) и закрытие с событием close.
// Ловушку фокуса и inert фона jsdom не проверит.
const FOCUSABLE = ['button', 'input', 'select', 'textarea', '[href]', '[tabindex]']
  .map((selector) => `${selector}:not([disabled]):not([tabindex="-1"])`)
  .join(', ')

if (typeof HTMLDialogElement.prototype.showModal !== 'function') {
  HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
    this.open = true
    this.querySelector<HTMLElement>(FOCUSABLE)?.focus()
  }
}
if (typeof HTMLDialogElement.prototype.close !== 'function') {
  HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
    if (!this.open) return
    this.open = false
    this.dispatchEvent(new Event('close'))
  }
}
