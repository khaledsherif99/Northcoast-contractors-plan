import { useEffect, useRef } from 'react'
import { clearUnread } from '../data/unread.js'

/** Opens what a tapped notification is about: 'chat', or 'projectId/unitId' (public/push.js). */
export function useNotified(onOpen) {
  const latest = useRef(onOpen)
  latest.current = onOpen
  useEffect(() => {
    const link = new URLSearchParams(location.search).get('open') // the tap started the app
    if (link) {
      history.replaceState(history.state, '', location.pathname + location.hash)
      latest.current(link)
    }
    const heard = (e) => e.data?.open && latest.current(e.data.open)
    const worker = navigator.serviceWorker
    worker?.addEventListener?.('message', heard)
    clearUnread()
    document.addEventListener('visibilitychange', clearUnread)
    return () => {
      worker?.removeEventListener?.('message', heard)
      document.removeEventListener('visibilitychange', clearUnread)
    }
  }, [])
}
