import { useEffect, useRef, useState } from 'react'
import { collection, doc, getDocFromServer, onSnapshot, query, where } from 'firebase/firestore'
import { lostAccess, makeCan, RULES, withSteps, withVo } from '../logic/access.js'
import { db } from './firebase.js'

export const SEEN = 'np_access' // what this device was allowed to see last time
const usedBefore = !!localStorage.getItem('np_was_in') // before this page opened

/** `sure`: the server has answered. `failed`: it refused. */
export function useRoles() {
  const [got, setGot] = useState({ sure: false })
  useEffect(
    () =>
      onSnapshot(
        collection(db, 'roles'),
        { includeMetadataChanges: true },
        (snap) => setGot((old) => ({ roles: snap.docs.map((d) => ({ id: d.id, ...d.data(), rules: withVo(withSteps(d.data().rules)) })), sure: old.sure || !snap.metadata.fromCache })),
        () => setGot((old) => ({ ...old, failed: true })),
      ),
    [],
  )
  return got
}

export const projectsFor = (member, all) =>
  all ? collection(db, 'projects') : query(collection(db, 'projects'), where('people', 'array-contains', member.id))

const isRefused = (id) => getDocFromServer(doc(db, 'projects', id)).then(() => false, (e) => {
  if (e.code === 'permission-denied') return true
  throw e
})

/** Calls onLost when something could be seen here before and no longer can, also if that changed while the app was closed. */
export function useLostAccess({ member, roles, sure, onLost }) {
  const can = makeCan(member, roles ?? [], [])
  const known = can.admin || !!roles?.some((r) => r.id === member.role)
  const all = can.may('allProjects')
  const query = sure && (known ? (all ? 'all' : 'mine') : 'none')
  const [seen, setSeen] = useState({}) // the projects the server lists for this query
  useEffect(() => {
    if (!query) return
    if (query === 'none') return setSeen({ query, ids: [] })
    return onSnapshot(projectsFor(member, all), { includeMetadataChanges: true }, (snap) => {
      if (!snap.metadata.fromCache) setSeen({ query, ids: snap.docs.map((d) => d.id).sort() })
    }, () => {})
  }, [query, member.id]) // eslint-disable-line react-hooks/exhaustive-deps

  const ready = query && seen.query === query
  const now = ready && JSON.stringify({ id: member.id, rules: RULES.filter((r) => can.may(r.key)).map((r) => r.key), projects: seen.ids })
  const lost = useRef(onLost)
  lost.current = onLost
  useEffect(() => {
    if (!now) return
    let stopped = false
    const compare = async () => {
      const before = JSON.parse(localStorage.getItem(SEEN))
      let gone
      if (before?.id === member.id) {
        const { rules, projects } = lostAccess(before, JSON.parse(now))
        gone = rules.length > 0 || (await Promise.all(projects.map(isRefused))).includes(true)
      } else gone = usedBefore && !can.admin // from a version where everyone saw everything
      if (stopped) return
      localStorage.setItem(SEEN, now)
      if (gone) lost.current()
    }
    compare().catch(() => {}) // no answer: compared again at the next change or start
    return () => void (stopped = true)
  }, [now]) // eslint-disable-line react-hooks/exhaustive-deps
}
