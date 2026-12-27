import { useEffect, useMemo, useRef, useState } from 'react'
import { collection, doc, getDocFromServer, limit, onSnapshot, orderBy, query, waitForPendingWrites, where } from 'firebase/firestore'
import { db } from './firebase.js'
import { announce } from './announce.js'
import { makeActions } from './actions.js'
import { useFresh } from './fresh.js'
import { listen, toList } from './live.js'
import { createOutbox, settleOutbox } from './outbox.js'
import { DataContext, useData, useSession, useToast } from './contexts.js'
import { makeCan } from '../logic/access.js'
import { withSubs } from '../logic/progress.js'
import { REPORT_TEXTS } from '../logic/report.js'
import { setupAccess } from './setupAccess.js'
import { projectsFor, useLostAccess, useRoles } from './useAccess.js'

const byName = (a, b) => (a.name ?? '').localeCompare(b.name ?? '')
const outbox = createOutbox(localStorage)
const LIVE = ['units', 'works', 'trades']

/** Live list while mounted. `key` names the query; a null key listens to nothing. */
function useLive(key, makeQuery) {
  const [got, setGot] = useState({})
  useEffect(() => {
    if (!key) return
    return listen(makeQuery(), (snap) => setGot({ key, list: toList(snap) }), () => setGot({ key, list: [] }))
  }, [key]) // eslint-disable-line react-hooks/exhaustive-deps
  return got.key === key ? got.list : undefined
}

function useProjectParts(ids) {
  const [parts, setParts] = useState({ units: {}, works: {}, trades: {} })
  const key = ids.join()
  useEffect(() => {
    const stops = ids.flatMap((id) =>
      LIVE.map((part) =>
        listen(
          collection(db, 'projects', id, part),
          (snap) => {
            const list = part === 'works' ? toList(snap).map(withSubs) : toList(snap)
            if (part === 'trades') list.sort((a, b) => a.order - b.order)
            if (part === 'units') list.sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true }))
            setParts((old) => ({ ...old, [part]: { ...old[part], [id]: list } }))
          },
        ),
      ),
    )
    return () => stops.forEach((stop) => stop())
  }, [key]) // eslint-disable-line react-hooks/exhaustive-deps
  return parts
}

/** Whether the server is really answering, which a Wi-Fi connection alone does not say. null: not known yet. */
function useServer(email) {
  const [answers, setAnswers] = useState(null)
  useEffect(() => {
    const timer = setTimeout(() => setAnswers((old) => old ?? false), 10_000)
    const stop = onSnapshot(
      doc(db, 'members', email),
      { includeMetadataChanges: true },
      (snap) => setAnswers((old) => (snap.metadata.fromCache ? old && false : true)),
      () => {},
    )
    return () => {
      clearTimeout(timer)
      stop()
    }
  }, [])
  return answers
}

export const readyProjects = (projects, parts) => projects.filter(({ id }) => LIVE.every((part) => parts[part][id]))

const Notice = ({ text, button, onClick }) => (
  <div className="empty loading" role="alert">
    <p>{text}</p>
    <button className="ghost" type="button" onClick={onClick}>{button}</button>
  </div>
)

/** Waits until it is known what this person may do. */
export function DataProvider({ member, children }) {
  const { roles, sure, failed } = useRoles()
  const { refresh, signOut, notice } = useSession()
  const toast = useToast()
  const said = useRef(false)
  useEffect(() => {
    if (!notice?.startsWith('Not saved') || said.current) return
    said.current = true
    toast(notice)
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  useLostAccess({ member, roles, sure, onLost: refresh })
  const admin = member.role === 'admin'
  const isSetUp = roles?.some((r) => r.id === 'admin')
  const [tries, setTries] = useState(0)
  const [setup, setSetup] = useState('')
  const setUpNow = admin && sure && !isSetUp
  useEffect(() => {
    if (!setUpNow) return
    setSetup('')
    setupAccess(db, member).catch(() => setSetup('failed'))
  }, [setUpNow, tries]) // eslint-disable-line react-hooks/exhaustive-deps

  if (isSetUp && (admin || roles.some((r) => r.id === member.role))) return <Loaded member={member} roles={roles}>{children}</Loaded>
  if (admin && setup) return <Notice text="Could not prepare roles. Check the connection and try again." button="Try again" onClick={() => setTries(tries + 1)} />
  if (failed || (sure && !isSetUp && !admin)) return <Notice text="The app is being updated. Try again in a few minutes." button="Try again" onClick={() => location.reload()} />
  if (sure && isSetUp) return <Notice text="Your role was removed. Ask an admin to give you a new one." button="Sign out" onClick={signOut} />
  return <p className="empty loading">Loading…</p>
}

function Loaded({ member, roles, children }) {
  const toast = useToast()
  const sees = makeCan(member, roles, [])
  const all = sees.may('allProjects')
  const projects = useLive('projects/' + all, () => projectsFor(member, all))
  const contractors = useLive(sees.may('seeContractors') && 'contractors', () => collection(db, 'contractors'))
  const ids = (projects ?? []).map((p) => p.id)
  const parts = useProjectParts(ids)
  const [network, setNetwork] = useState(navigator.onLine)
  const server = useServer(member.id)
  const online = network && server
  const [waiting, setWaiting] = useState(true)
  const round = useRef(0)
  const current = useRef(null)

  const settle = useRef(() => {
    const mine = ++round.current
    setWaiting(true)
    waitForPendingWrites(db).then(() => mine === round.current && setWaiting(false), () => {})
  }).current

  useEffect(() => {
    const update = () => setNetwork(navigator.onLine)
    addEventListener('online', update)
    addEventListener('offline', update)
    return () => {
      removeEventListener('online', update)
      removeEventListener('offline', update)
    }
  }, [])

  // changes left from the last time the app was open; tried again whenever the connection returns
  const left = useRef(null)
  left.current ??= { items: outbox.list(), busy: false }
  useEffect(() => void settle(), []) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const job = left.current
    if (!online || job.busy || !job.items.length) return
    job.busy = true
    waitForPendingWrites(db)
      .then(() => settleOutbox(outbox, async (path) => (await getDocFromServer(doc(db, path))).exists(), job.items))
      .then((refused) => refused.forEach((label) => toast(`Not saved: ${label}`)), () => {})
      .finally(() => {
        const still = new Set(outbox.list().map((i) => i.checkPath))
        job.items = job.items.filter((i) => still.has(i.checkPath))
        job.busy = false
      })
  }, [online]) // eslint-disable-line react-hooks/exhaustive-deps

  current.current = { projects: projects ?? [], contractors: contractors ?? [], roles, ...parts }
  const actions = useMemo(
    () =>
      makeActions({
        db,
        member,
        data: () => current.current,
        onCommit({ checkPath, label, promise, tell }) {
          outbox.add({ checkPath, label })
          settle()
          promise.then(
            () => {
              outbox.done(checkPath)
              if (tell) announce(tell)
            },
            () => {
              outbox.refuse({ checkPath, label })
              toast(`Not saved: ${label}`)
            },
          )
        },
      }),
    [member.id, member.name, member.role], // eslint-disable-line react-hooks/exhaustive-deps
  )

  // wait for everything once; a project added later joins when it is complete, without resetting the screen
  const shown = readyProjects(projects ?? [], parts)
  const started = useRef(false)
  if (projects && (contractors || !sees.may('seeContractors')) && shown.length === projects.length) started.current = true
  const can = makeCan(member, roles, projects ?? [])
  const commentsOf = (p) => `projects/${p}/comments`
  const { fresh, markSeen } = useFresh(member.id, [can.may('chat') && 'chat', ...(projects ?? []).filter((p) => can.may('seeComments', p.id)).map((p) => commentsOf(p.id))].filter(Boolean))
  // a comment on a unit or work that is gone cannot be opened, so it is not counted
  const reachable = (p) => (c) => parts.units[p].some((u) => u.id === c.unitId) && (!c.tradeId || parts.works[p].some((w) => w.unitId === c.unitId && w.tradeId === c.tradeId))
  const value = {
    ...parts,
    newChat: fresh('chat'),
    newComments: Object.fromEntries(shown.map(({ id }) => [id, fresh(commentsOf(id)).filter(reachable(id))])),
    markSeen,
    member,
    projects: shown.sort(byName),
    contractors: [...(contractors ?? [])].sort(byName),
    roles: [...roles].sort((a, b) => a.order - b.order),
    can,
    actions,
    online,
    waiting,
    useComments,
    useChat,
    useLog,
    useLogSince,
    useInvoices,
    useVo,
    useGmails,
    useMembers,
    useImage,
  }
  return started.current ? <DataContext value={value}>{children}</DataContext> : <p className="empty loading">Loading projects…</p>
}

const useAllowed = (rule, key) => useData().can.may(rule) && key // null or false: nothing is asked for

const useComments = (projectId, unitId) =>
  useLive(useAllowed('seeComments', `comments/${projectId}/${unitId}`), () => query(collection(db, 'projects', projectId, 'comments'), where('unitId', '==', unitId)))?.sort((a, b) => a.at - b.at)

const useChat = () => useLive(useAllowed('chat', 'chat'), () => query(collection(db, 'chat'), orderBy('at', 'desc'), limit(100)))?.toReversed()

/** The newest `max` changes; undefined while loading */
const useLog = (max) => useLive(useAllowed('history', 'log/' + max), () => query(collection(db, 'log'), orderBy('at', 'desc'), limit(max)))

/** What the report needs of the history from the start of a YYYY-MM-DD day on, the newest first; undefined while loading, null when refused. */
function useLogSince(day, projectId) {
  const { can } = useData()
  const all = can.may('history')
  const [got, setGot] = useState({})
  const key = can.may('report', projectId) && `${all}/${projectId}/${day}`
  useEffect(() => {
    if (!key) return
    const since = where('at', '>=', new Date(day + 'T00:00')), log = collection(db, 'log')
    // who may not see the whole history can only ask for these entries, of one project
    const queries = all ? [query(log, since, orderBy('at', 'desc'))] : REPORT_TEXTS.map(([from, to]) => query(log, where('projectId', '==', projectId), where('text', '>=', from), where('text', '<', to), since))
    const put = (i, list) => setGot((old) => ({ key, lists: { ...(old.key === key && old.lists), [i]: list } }))
    const stops = queries.map((q, i) => listen(q, (snap) => put(i, toList(snap)), () => put(i, null)))
    return () => stops.forEach((stop) => stop())
  }, [key]) // eslint-disable-line react-hooks/exhaustive-deps
  const lists = got.key === key ? Object.values(got.lists) : []
  if (lists.includes(null)) return null
  if (lists.length < (all ? 1 : REPORT_TEXTS.length)) return undefined
  return lists.flat().sort((a, b) => b.at - a.at)
}

/** undefined while loading, and for anyone who may not see them */
const useInvoices = (projectId) =>
  useLive(useData().can.may('seeInvoices', projectId) && 'invoices/' + projectId, () => collection(db, 'projects', projectId, 'invoices'))
    ?.sort((a, b) => a.code.localeCompare(b.code, undefined, { numeric: true }))

/** Oldest first; those from before the dates first, as they came earlier. undefined while loading, and for anyone who may not see them */
const useVo = (projectId) =>
  useLive(useData().can.may('seeVo', projectId) && 'vo/' + projectId, () => collection(db, 'projects', projectId, 'vo'))
    ?.sort((a, b) => (a.addedOn ?? '').localeCompare(b.addedOn ?? '') || a.text.localeCompare(b.text))

/** {person or contractor id: address}, for admins */
const useGmails = () => Object.fromEntries((useLive(useData().can.admin && 'gmails', () => collection(db, 'gmails')) ?? []).map((g) => [g.id, g.gmail]))

const useMembers = () => useLive('members', () => collection(db, 'members'))?.sort(byName)

/** A picture as a data URL; null when there is none, undefined while loading. */
function useImage(projectId, slot) {
  const [got, setGot] = useState({})
  const key = `${projectId}/${slot}`
  useEffect(
    () => listen(doc(db, 'projects', projectId, 'images', slot), (s) => setGot({ key, data: s.data()?.data ?? null })),
    [key], // eslint-disable-line react-hooks/exhaustive-deps
  )
  return got.key === key ? got.data : undefined
}
