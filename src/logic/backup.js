import { Timestamp } from 'firebase/firestore'
import { peopleOf } from './access.js'

const VERSION = 1
const MAX_BYTES = 1_040_000 // Firestore refuses a document over 1 MiB
const PATH = /^(?:projects\/([^/]+)\/(images|units|trades|works|comments|invoices|vo)|(roles|members|contractors|gmails|projects|log|chat))\/([^/]+)$/
const isObject = (x) => typeof x === 'object' && x !== null && !Array.isArray(x)

const text = (x) => typeof x === 'string'
const number = Number.isFinite
const flag = (x) => typeof x === 'boolean'
const time = (x) => isObject(x) && number(x.$ts)
const texts = (x) => Array.isArray(x) && x.every(text)
const optional = (check) => (x) => x === undefined || check(x)
const positive = (x) => number(x) && x > 0
const orNull = (check) => (x) => x === null || check(x)
const isoDay = (x) => text(x) && /^\d{4}-\d\d-\d\d$/.test(x) && !Number.isNaN(Date.parse(x))
const day = orNull(isoDay)
const words = { by: text, name: text, text, at: time }

// what the screens rely on; a document without these could stop the app for everyone
const FIELDS = {
  roles: { name: text, order: number, rules: (x) => isObject(x) && Object.values(x).every(flag) },
  members: { uid: text, name: text, role: text, active: flag },
  contractors: { name: text, scope: optional(text), deleted: optional(flag) },
  gmails: { kind: (x) => x === 'person' || x === 'contractor', gmail: text },
  projects: { name: text, description: text, unitWord: text, people: texts, planWidth: positive, planHeight: positive },
  images: { data: text },
  units: { label: text, title: text, building: text, mock: flag, pm: texts, sup: texts, rect: (r) => isObject(r) && [r.x, r.y, r.w, r.h].every(number) },
  trades: { name: text, order: number, weight: (x) => number(x) && x >= 0, contractorIds: optional(texts) },
  works: {
    unitId: text, tradeId: text, step: text, order: number, contractorIds: texts, done: flag, start: optional(day), deadline: day,
    postponed: (x) => number(x) && x >= 0, note: text, irSubmitted: optional(flag), irApproved: optional(flag),
    subs: optional((x) => isObject(x) && Object.values(x).every((s) => isObject(s) && optional(text)(s.name) && optional(number)(s.order))), subDone: optional(texts),
  },
  // an invoice from before the checklist has only a status; addedOn is missing on those added before the dates
  invoices: {
    code: text, name: text, status: optional((x) => ['finished', 'submitted', 'approved'].includes(x)),
    head: optional(flag), prep: optional(flag), sub: optional(flag), appr: optional(flag),
    prepOn: optional(isoDay), subOn: optional(isoDay), apprOn: optional(isoDay), addedOn: optional(isoDay),
  },
  vo: {
    text, site: flag, sd: flag, qs: flag, approved: flag,
    siteOn: optional(isoDay), sdOn: optional(isoDay), qsOn: optional(isoDay), approvedOn: optional(isoDay), addedOn: optional(isoDay),
    no: optional(positive), // missing on a VO from before the numbers
    // missing until they are ticked, and on a VO from before them
    sdSite: optional(flag), qsSite: optional(flag), sdSiteOn: optional(isoDay), qsSiteOn: optional(isoDay),
    sdSub: optional(flag), sdAppr: optional(flag), qsSub: optional(flag), qsAppr: optional(flag), sub: optional(flag),
    sdSubOn: optional(isoDay), sdApprOn: optional(isoDay), qsSubOn: optional(isoDay), qsApprOn: optional(isoDay), subOn: optional(isoDay),
  },
  comments: { ...words, unitId: text, tradeId: orNull(text) },
  log: { ...words, projectId: orNull(text) },
  chat: words,
}

const reserved = (name) => name === '' || /^__.*__$/.test(name)
// Firestore cannot store a list directly inside a list
const storable = (x, inList = false) =>
  Array.isArray(x) ? !inList && x.every((y) => storable(y, true)) : !isObject(x) || Object.entries(x).every(([k, v]) => !reserved(k) && storable(v))

function good(d) {
  const match = isObject(d) && text(d.path) && isObject(d.data) && d.path.match(PATH)
  if (!match) return false
  const [, project = 'p', inside, top, id] = match
  return (
    [project, id].every((name) => !reserved(name) && name !== '.' && name !== '..') &&
    Object.entries(FIELDS[inside ?? top]).every(([field, check]) => check(d.data[field])) &&
    storable(d.data) &&
    new TextEncoder().encode(JSON.stringify(d.data)).length <= MAX_BYTES
  )
}

// Only top-level fields can hold a time in our documents
const mapFields = (data, fn) => Object.fromEntries(Object.entries(data).map(([k, v]) => [k, fn(v)]))

export const encodeDocs = (docs) => ({
  version: VERSION,
  exportedAt: new Date().toISOString(),
  docs: docs.map(({ path, data }) => ({ path, data: mapFields(data, (v) => (v instanceof Timestamp ? { $ts: v.toMillis() } : v)) })),
})

export const decodeDocs = (backup) =>
  backup.docs.map(({ path, data }) => ({ path, data: mapFields(data, (v) => (time(v) ? Timestamp.fromMillis(v.$ts) : v)) }))

/** A file from before roles existed lists managers and supervisors in each project. */
function convertOld(docs) {
  const members = docs.filter((d) => /^members\//.test(d?.path) && isObject(d.data)).map((d) => ({ id: d.path.slice('members/'.length), role: d.data.role }))
  return docs.map((d) => {
    if (!/^projects\/[^/]+$/.test(d?.path) || !isObject(d.data) || !texts(d.data.managers) || !texts(d.data.supervisors)) return d
    const { managers, supervisors, ...data } = d.data
    return { ...d, data: { ...data, people: peopleOf(d.data, members) } }
  })
}

/** Checks the whole file before anything is written. */
export function checkBackup(content) {
  const refuse = (error) => ({ ok: false, error })
  let backup
  try {
    backup = JSON.parse(content)
  } catch {
    return refuse('This file is not a backup, or it is damaged.')
  }
  if (!isObject(backup) || backup.version !== VERSION || !Array.isArray(backup.docs)) return refuse('This is not a SCAS Residential backup file.')
  if (!backup.docs.length) return refuse('This backup is empty.')
  backup = { ...backup, docs: convertOld(backup.docs) }
  const bad = backup.docs.find((d) => !good(d))
  if (bad !== undefined) return refuse(`This backup has a damaged item (${bad?.path ?? 'without a name'}), so nothing was restored.`)
  return { ok: true, backup }
}
