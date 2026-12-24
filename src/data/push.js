import { deleteDoc, doc, serverTimestamp, setDoc } from 'firebase/firestore'
import { app, db, local } from './firebase.js'
import { todayIso } from '../logic/dates.js'

// This device's address for notifications and the day it was last saved: {token, day}. notify/Code.gs sends to the saved ones.
const KEPT = 'np_push'
const kept = () => JSON.parse(localStorage.getItem(KEPT) ?? 'null')

/** On iPhone only in the app opened from the Home Screen. */
export const supported = () => 'Notification' in globalThis && 'PushManager' in globalThis && 'serviceWorker' in globalThis.navigator
export const isOn = () => supported() && Notification.permission === 'granted' && Boolean(kept())

const within = (ms, promise, text) => Promise.race([promise, new Promise((_, no) => setTimeout(() => no(new Error(text)), ms))])

const messaging = async () => {
  const m = await import('firebase/messaging') // only for those who use it
  return { ...m, box: m.getMessaging(app) }
}

async function save(email) {
  let token = 'local-device'
  if (!local) {
    const { getToken, box } = await messaging()
    token = await getToken(box, { serviceWorkerRegistration: await navigator.serviceWorker.ready })
  }
  const old = kept()?.token
  await setDoc(doc(db, 'devices', token), { by: email, at: serverTimestamp() })
  localStorage.setItem(KEPT, JSON.stringify({ token, day: todayIso() }))
  if (old && old !== token) await deleteDoc(doc(db, 'devices', old))
}

/** Call from a tap: browsers ask the person only then. Returns whether it is on now. */
export async function turnOn(email) {
  if ((await Notification.requestPermission()) !== 'granted') return false
  await within(20_000, save(email), 'Could not turn it on. Check the connection and try again')
  return true
}

/** The address of a device may change, so it is saved again once a day. */
export const keepOn = (email) => (isOn() && kept().day !== todayIso() ? save(email).catch(() => {}) : undefined)

/** Also when signing out: the next person on this device must not get these. */
export async function turnOff() {
  const { token } = kept() ?? {}
  if (!token) return
  localStorage.removeItem(KEPT)
  const forget = async () => {
    if (!local) {
      const { getToken, deleteToken, box } = await messaging()
      await getToken(box, { serviceWorkerRegistration: await navigator.serviceWorker.ready }) // tells Firebase which service worker is ours
      await deleteToken(box)
    }
  }
  // one is enough to stop them, so one that fails does not matter
  await within(5000, Promise.allSettled([deleteDoc(doc(db, 'devices', token)), forget()]), '').catch(() => {})
}
