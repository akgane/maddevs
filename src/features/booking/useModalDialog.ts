import { useEffect, useRef } from 'react'

/**
 * Открывает <dialog> модально при монтировании. При размонтировании возвращает фокус
 * на элемент, с которого диалог открыли (слот, кнопка в списке), если он ещё на странице.
 */
export function useModalDialog() {
  const dialogRef = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    const opener = document.activeElement
    dialogRef.current?.showModal()
    return () => {
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus()
    }
  }, [])

  return dialogRef
}
