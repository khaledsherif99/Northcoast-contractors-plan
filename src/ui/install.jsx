import { useSyncExternalStore } from 'react'

// Android Chrome offers to install by sending this event once, often before the page has drawn: it is kept from the start.
// iPhone has no such event; there it is Share → Add to Home Screen.
let offer = null
const listeners = new Set()
const tell = () => listeners.forEach((fn) => fn())

export const installed = () =>
  globalThis.matchMedia?.('(display-mode: standalone)').matches === true || globalThis.navigator?.standalone === true

addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault() // our own button asks instead of the browser's banner
  offer = e
  tell()
})
addEventListener('appinstalled', () => {
  offer = null
  tell()
})

const useOffer = () => useSyncExternalStore((fn) => (listeners.add(fn), () => listeners.delete(fn)), () => offer)

/** Shown only when the browser can install the app and it is not opened from the Home Screen already. */
export function InstallButton({ className = 'chip' }) {
  const now = useOffer()
  if (!now || installed()) return null
  const install = async () => {
    now.prompt()
    await now.userChoice.catch(() => null)
    offer = null // Chrome lets each offer be used once; a new one arrives if the person said no
    tell()
  }
  return <button className={className + ' inst'} type="button" onClick={install}>⤓ Add to Home Screen</button>
}
