import { useEffect, useState } from 'react'
import { collection, query, where } from 'firebase/firestore'
import { db } from './firebase.js'
import { listen, toList } from './live.js'
import { useData } from './contexts.js'

// What this person has read on this device: {by, since, read: {id: time}}. Nothing written before `since` counts as new.
const KEY = 'np_seen'
const KEEP = 30 * 864e5

export function loadSeen(by, now = Date.now()) {
  const kept = JSON.parse(localStorage.getItem(KEY) ?? 'null')
  if (kept?.by !== by) return { by, since: now, read: {} } // the first time, what is already there is not new
  const since = Math.max(kept.since, now - KEEP)
  return { by, since, read: Object.fromEntries(Object.entries(kept.read).filter(([, at]) => at > since)) }
}
const save = (seen) => localStorage.setItem(KEY, JSON.stringify(seen))
const isNew = (seen) => (m) => m.by !== seen.by && m.at > seen.since && !(m.id in seen.read)
const timed = (list) => list.map((m) => ({ ...m, at: Number(m.at?.toMillis?.() ?? m.at) }))

/** The list of new messages of each place, and markSeen for those now on the screen. Places: 'chat' or 'projects/{id}/comments'. */
export function useFresh(by, places) {
  const [seen, setSeen] = useState(() => {
    const first = loadSeen(by)
    save(first)
    return first
  })
  const [lists, setLists] = useState({})
  const { since } = seen
  useEffect(() => {
    const stops = places.map((place) => listen(
      query(collection(db, place), where('at', '>', new Date(since))),
      (snap) => setLists((old) => ({ ...old, [place]: timed(toList(snap)) })),
      () => setLists((old) => ({ ...old, [place]: [] })),
    ))
    return () => stops.forEach((stop) => stop())
  }, [places.join(), since]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { // read in another tab
    const heard = (e) => e.key === KEY && setSeen(loadSeen(by))
    addEventListener('storage', heard)
    return () => removeEventListener('storage', heard)
  }, [by])

  const markSeen = (list) => {
    const found = timed(list).filter(isNew(seen))
    if (!found.length) return
    const next = { ...seen, read: { ...seen.read, ...Object.fromEntries(found.map((m) => [m.id, m.at])) } }
    save(next)
    setSeen(next)
  }
  return { fresh: (place) => (places.includes(place) ? lists[place] ?? [] : []).filter(isNew(seen)), markSeen }
}

/** These messages are on the screen; they count as read once the app itself is too. */
export function useSeen(list) {
  const { markSeen } = useData()
  useEffect(() => {
    const see = () => document.visibilityState === 'visible' && markSeen(list ?? [])
    see()
    document.addEventListener('visibilitychange', see)
    return () => document.removeEventListener('visibilitychange', see)
  })
}
