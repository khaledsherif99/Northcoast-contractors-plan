import { onSnapshot } from 'firebase/firestore'

const RETRY_MS = 2000

export const toList = (snap) => snap.docs.map((d) => ({ id: d.id, ...d.data({ serverTimestamps: 'estimate' }) }))

/** Keeps asking when refused: a project just added is on the screen before the server knows it. */
export function listen(target, next, refused) {
  let stop
  let timer
  const start = () => (stop = onSnapshot(target, next, () => {
    refused?.()
    timer = setTimeout(start, RETRY_MS)
  }))
  start()
  return () => {
    clearTimeout(timer)
    stop()
  }
}
