import { useEffect, useState } from 'react'
import { onAuthStateChanged, sendPasswordResetEmail, signInWithEmailAndPassword, signOut } from 'firebase/auth'
import { clearIndexedDbPersistence, doc, getDocFromServer, onSnapshot, terminate, waitForPendingWrites } from 'firebase/firestore'
import { auth, db } from './firebase.js'
import { createOutbox, settleOutbox } from './outbox.js'
import { SEEN } from './useAccess.js'
import { turnOff } from './push.js'
import { SessionContext } from './contexts.js'

const NOTICE = 'np_notice'
const WAS_IN = 'np_was_in'
// The data stored here must go; stays until that has worked. 'send': changes may be waiting. 'now': nothing is.
const CLEAR = 'np_clear'

// Signs out and removes the project data stored on this device
async function leave(notice) {
  if (notice) sessionStorage.setItem(NOTICE, notice)
  await turnOff()
  localStorage.removeItem(WAS_IN)
  localStorage.removeItem('np_outbox')
  localStorage.removeItem(SEEN)
  await signOut(auth)
  await terminate(db)
  await clearIndexedDbPersistence(db).catch(() => {}) // another open tab still holds it; that tab clears it too
  location.reload()
}

const clear = () => clearIndexedDbPersistence(db).then(() => localStorage.removeItem(CLEAR), () => {})

// Removes the project data stored on this device and loads what the person may still see.
// Waiting changes are sent first, for as long as it takes: only the person may give them up.
let refreshing = false
let skip
const skipped = new Promise((done) => (skip = () => done(true)))
async function refresh(onSending) {
  if (refreshing) return
  refreshing = true
  onSending(true)
  localStorage.setItem(CLEAR, 'send') // other open tabs hear this and let go of the data too
  const outbox = createOutbox(localStorage)
  const send = async () => {
    await auth.authStateReady()
    await waitForPendingWrites(db).catch(() => {})
    await new Promise((done) => setTimeout(done, 100)) // the outbox hears of each change just after
    const missing = await settleOutbox(outbox, async (path) => (await getDocFromServer(doc(db, path))).exists())
    return [...outbox.refused(), ...missing]
  }
  let lost = await Promise.race([send(), skipped])
  if (lost === true) {
    lost = outbox.lost()
    outbox.list().forEach((i) => outbox.done(i.checkPath))
  }
  if (lost.length) sessionStorage.setItem(NOTICE, 'Not saved: ' + lost.join('; '))
  if (localStorage.getItem(CLEAR)) localStorage.setItem(CLEAR, 'now')
  await terminate(db)
  await clear()
  location.reload()
}

export function SessionProvider({ children }) {
  const [user, setUser] = useState(undefined) // undefined: not known yet
  const [member, setMember] = useState(undefined) // null: the server says there is no access
  const [sending, setSending] = useState(false)
  const [notice] = useState(() => {
    const text = sessionStorage.getItem(NOTICE)
    sessionStorage.removeItem(NOTICE)
    return text
  })

  useEffect(() => {
    let stop
    let left = false
    const start = () => {
      if (left) return
      stop = onAuthStateChanged(auth, (u) => {
        setUser(u)
        setMember(undefined)
      })
    }
    // only possible before anything reads the database
    const asked = localStorage.getItem(CLEAR)
    if (asked === 'send' && createOutbox(localStorage).list().length) refresh(setSending) // closed while sending
    else if (asked) clear().then(start)
    else start()
    const heard = (e) => e.key === CLEAR && e.newValue === 'send' && refresh(setSending)
    addEventListener('storage', heard)
    return () => {
      left = true
      stop?.()
      removeEventListener('storage', heard)
    }
  }, [])

  const email = user?.email?.toLowerCase()
  useEffect(() => {
    if (!email) return
    return onSnapshot(
      doc(db, 'members', email),
      { includeMetadataChanges: true },
      (snap) => {
        if (snap.exists() && snap.data().active) {
          localStorage.setItem(WAS_IN, '1')
          setMember({ id: email, ...snap.data() })
        } else if (!snap.metadata.fromCache) {
          if (!localStorage.getItem(WAS_IN)) return setMember(null)
          const lost = createOutbox(localStorage).lost()
          leave('Your access was switched off.' + (lost.length ? ` Not saved: ${lost.join('; ')}.` : ''))
        }
      },
      () => setMember(null),
    )
  }, [email])

  const state =
    sending ? 'sending' : user === undefined ? 'loading' : !user ? 'signedOut' : member === undefined ? 'loading' : member ? 'ready' : 'noAccess'

  const value = {
    state,
    member,
    email,
    notice,
    signIn: (mail, password) => signInWithEmailAndPassword(auth, mail, password),
    reset: (mail) => sendPasswordResetEmail(auth, mail),
    signOut: () => leave(),
    refresh: () => refresh(setSending),
    skipSending: () => skip(),
  }
  return <SessionContext value={value}>{children}</SessionContext>
}
