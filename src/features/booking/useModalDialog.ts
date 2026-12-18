import { type RefObject, useEffect, useRef } from 'react'

/**
 * Открывает <dialog> модально при монтировании (браузер сам ставит фокус на первый
 * доступный элемент). При размонтировании возвращает фокус туда, откуда диалог открыли.
 * Если этого элемента уже нет или он стал недоступен (удалённая строка, занятый слот),
 * фокус уходит на fallback, а не теряется на body.
 */
export function useModalDialog(fallbackFocus: RefObject<HTMLElement | null>) {
  const dialogRef = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    const opener = document.activeElement
    // Запасной элемент (заголовок списка) отрисован раньше диалога, берём его сразу.
    const fallback = fallbackFocus.current
    dialogRef.current?.showModal()
    return () => {
      if (isFocusable(opener)) {
        opener.focus()
      } else {
        fallback?.focus()
      }
    }
  }, [fallbackFocus])

  return dialogRef
}

function isFocusable(element: Element | null): element is HTMLElement {
  return (
    element instanceof HTMLElement &&
    element.isConnected &&
    !(element instanceof HTMLButtonElement && element.disabled)
  )
}
