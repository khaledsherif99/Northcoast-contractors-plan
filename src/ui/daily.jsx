import { useEffect, useState, useSyncExternalStore } from 'react'
import { useData, useToast } from '../data/contexts.js'
import { isOn, keepOn, supported, turnOff, turnOn } from '../data/push.js'
import { installed } from './install.jsx'

const listeners = new Set()
const tell = () => listeners.forEach((fn) => fn())
const useOn = () => useSyncExternalStore((fn) => (listeners.add(fn), () => listeners.delete(fn)), isOn)

const iPhone = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1)
const blocked = () => supported() && Notification.permission === 'denied'

function useSwitch() {
  const { member } = useData()
  const toast = useToast()
  const on = useOn()
  const [busy, setBusy] = useState(false)
  const change = async () => {
    setBusy(true)
    try {
      if (on) await turnOff()
      else if (await turnOn(member.id)) toast('You will get a notification every day at about 10:00')
      else toast('Notifications are not allowed on this device')
    } catch (e) {
      toast(e.message)
    }
    setBusy(false)
    tell()
  }
  return { on, busy, change }
}

/** In the account menu: says why when it cannot be switched on. */
export function DailyItem() {
  const { on, busy, change } = useSwitch()
  if (!supported()) return <p className="hint">{iPhone() && !installed() ? 'For a daily notification: in Safari tap Share, then Add to Home Screen, and open the app from there.' : 'This browser cannot show a daily notification.'}</p>
  if (blocked()) return <p className="hint">Notifications are blocked for this app. Allow them in the settings of the phone or the browser.</p>
  return <button className="mi" type="button" role="switch" aria-checked={on} aria-label="Daily notification" disabled={busy} onClick={change}>Daily notification<span>{busy ? 'One moment…' : on ? 'On, at about 10:00' : 'Off. What is late or due, at about 10:00'}</span></button>
}

/** On Home until the person has answered once. */
export function DailyChip() {
  const { on, busy, change } = useSwitch()
  if (!supported() || on || Notification.permission !== 'default') return null
  return <button className="chip inst" type="button" disabled={busy} onClick={change}>Turn on daily notification</button>
}

export function useKeepDaily() {
  const { member } = useData()
  useEffect(() => void keepOn(member.id), [member.id])
}
