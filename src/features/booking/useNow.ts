import { useEffect, useState } from 'react'
import { getNow } from '../../clock'
import type { Now } from '../../domain/types'

const TICK_MS = 60_000

/** «Сейчас» из clock, обновляется раз в минуту: метки и статусы меняются без перезагрузки. */
export function useNow(): Now {
  const [now, setNow] = useState(getNow)

  useEffect(() => {
    const id = setInterval(() => setNow(getNow()), TICK_MS)
    return () => clearInterval(id)
  }, [])

  return now
}
