// @vitest-environment node
import { readFileSync } from 'node:fs'
import { beforeEach, describe, expect, test } from 'vitest'
import { dueStatus } from '../src/logic/dates.js'
import { withSubs } from '../src/logic/progress.js'

const SOURCE = readFileSync('notify/Code.gs', 'utf8')
const TODAY = '2026-12-24'

const value = (x) =>
  x === null ? { nullValue: null } : typeof x === 'string' ? { stringValue: x } : typeof x === 'boolean' ? { booleanValue: x }
    : Array.isArray(x) ? { arrayValue: x.length ? { values: x.map(value) } : {} } : { mapValue: { fields: fields(x) } }
const fields = (data) => Object.fromEntries(Object.entries(data).map(([k, v]) => [k, value(v)]))

/** A small Google: the database, the sender of notifications, and what Apps Script offers. */
function google(db) {
  const g = { db, sent: [], deleted: [], triggers: [], fail: null, logs: [] }
  const docsOf = (path) => Object.entries(db[path] ?? {}).map(([id, data]) => ({ name: `projects/x/databases/(default)/documents/${path}/${encodeURIComponent(id)}`, fields: fields(data) }))
  function answer(method, address, body) {
    const url = new URL(address)
    if (url.host === 'fcm.googleapis.com') {
      if (db.gone?.includes(body.message.token)) return [404, { error: { details: [{ errorCode: 'UNREGISTERED' }] } }]
      g.sent.push(body.message)
      return [200, {}]
    }
    const at = decodeURIComponent(url.pathname).split('/documents/')[1]
    if (method === 'delete') return g.deleted.push(at), [200, {}]
    if (at.endsWith(':runQuery')) {
      const docs = docsOf(at.slice(0, -':runQuery'.length) + '/works').filter((d) => d.fields.deadline.stringValue > '')
      return [200, docs.length ? docs.map((document) => ({ document })) : [{ readTime: 'now' }]]
    }
    const from = Number(url.searchParams.get('pageToken') ?? 0)
    const docs = docsOf(at)
    if (!docs.length) return [200, {}]
    return [200, { documents: docs.slice(from, from + 2), ...(docs.length > from + 2 && { nextPageToken: String(from + 2) }) }]
  }
  const globals = {
    Utilities: { sleep() {}, formatDate: () => TODAY },
    console: { log: (x) => g.logs.push(x) },
    ScriptApp: {
      getOAuthToken: () => 't',
      getProjectTriggers: () => [...g.triggers],
      deleteTrigger: (t) => void g.triggers.splice(g.triggers.indexOf(t), 1),
      newTrigger: (name) => {
        const t = { set: {}, getHandlerFunction: () => name, create: () => g.triggers.push(t) }
        for (const k of ['timeBased', 'everyDays', 'atHour', 'nearMinute', 'inTimezone']) t[k] = (x) => ((t.set[k] = x), t)
        return t
      },
    },
    UrlFetchApp: {
      fetch(url, { method, payload }) {
        const [code, data] = g.fail?.(url) ?? answer(method, url, payload && JSON.parse(payload))
        return { getResponseCode: () => code, getContentText: () => JSON.stringify(data) }
      },
    },
  }
  return Object.assign(g, new Function(...Object.keys(globals), SOURCE + '; return { daily, install, remove, statusOf }')(...Object.values(globals)))
}

const work = (more) => ({ unitId: 'u1', done: false, start: null, deadline: null, ...more })
let g
beforeEach(() => {
  g = google({
    devices: { 'boss:1': { by: 'boss@x.co' }, 'mia:1': { by: 'mia@x.co' }, 'mia:2': { by: 'mia@x.co' }, 'all:1': { by: 'all@x.co' } },
    members: {
      'boss@x.co': { role: 'admin', active: true }, 'mia@x.co': { role: 'manager', active: true },
      'all@x.co': { role: 'everywhere', active: true }, 'none@x.co': { role: 'manager', active: true },
    },
    roles: { admin: { rules: {} }, manager: { rules: { tick: true } }, everywhere: { rules: { allProjects: true } } },
    projects: { p1: { name: 'Sea', people: ['mia@x.co'] }, p2: { name: 'Hill', people: [] } },
    'projects/p1/units': { u1: { label: '1' } },
    'projects/p2/units': { u1: { label: '1' } },
    'projects/p1/works': {
      late: work({ deadline: '2026-12-20' }), now: work({ deadline: TODAY }), soon: work({ deadline: '2026-12-27' }), far: work({ deadline: '2026-12-28' }),
      done: work({ deadline: '2026-12-01', done: true }), ahead: work({ start: '2026-12-25', deadline: '2026-12-26' }), none: work(), gone: work({ unitId: 'old', deadline: '2026-12-01' }),
    },
    'projects/p2/works': { late: work({ deadline: '2026-12-23' }) },
  })
})
const bodies = () => Object.fromEntries(g.sent.map((m) => [m.token, m.data.body]))
const SEA = 'Sea: 1 late, 1 due today, 1 due within 3 days'

describe('what is sent', () => {
  test('each device gets the counts of the projects its person may see', () => {
    g.daily()
    expect(bodies()).toEqual({ 'boss:1': SEA + '\nHill: 1 late', 'mia:1': SEA, 'mia:2': SEA, 'all:1': SEA + '\nHill: 1 late' })
  })
  test('nobody who was switched off, removed or without a role or project', () => {
    g.db.members['boss@x.co'].active = false
    delete g.db.members['mia@x.co']
    g.db.members['all@x.co'].role = 'gone'
    g.db.devices['none:1'] = { by: 'none@x.co' }
    g.daily()
    expect(g.sent).toEqual([])
  })
  test('it also comes on a day with nothing late or due', () => {
    g.db['projects/p1/works'] = {}
    g.daily()
    expect(bodies()['mia:1']).toBe('Nothing is late or due in the next 3 days.')
  })
  test('late and due are the same as in the app', () => {
    const subs = { a: { name: 'A' }, b: { name: 'B' }, c: { order: 1 } }
    for (const deadline of [null, '2026-12-23', TODAY, '2026-12-27', '2026-12-28'])
      for (const start of [null, '2026-12-01', TODAY, '2026-12-25'])
        for (const more of [{}, { done: true }, { subs, subDone: ['a'], done: true }, { subs, subDone: ['a', 'b'] }]) {
          const w = work({ start, deadline, ...more })
          const here = g.statusOf(w, TODAY)
          expect(here === 'today' ? 'soon' : here, JSON.stringify(w)).toBe(dueStatus(withSubs(w), TODAY))
        }
  })
})

describe('when something is wrong', () => {
  test('a device that no longer exists is removed, and the others still get theirs', () => {
    g.db.gone = ['mia:1']
    g.daily()
    expect(g.deleted).toEqual(['devices/mia:1'])
    expect(g.sent).toHaveLength(3)
  })
  test('a refused message does not stop the others or remove the device, and the owner is told', () => {
    let n = 0
    g.fail = (url) => (url.includes('fcm.') && ++n === 1 ? [403, { error: 'no' }] : null)
    expect(() => g.daily()).toThrow('Google refused')
    expect(g.sent).toHaveLength(3)
    expect(g.deleted).toEqual([])
  })
  test('nothing is sent when the database does not answer well', () => {
    g.fail = (url) => (url.includes(':runQuery') ? [500, {}] : null)
    expect(() => g.daily()).toThrow('Reading works')
    expect(g.sent).toEqual([])
  })
  test('nobody has turned it on', () => {
    g.db.devices = {}
    g.daily()
    expect(g.logs).toEqual(['Nobody has turned it on yet.'])
  })
})

test('installed twice, it still runs once a day at 10 in Cairo; remove stops it', () => {
  g.install()
  g.install()
  expect(g.triggers.map((t) => t.set)).toEqual([{ timeBased: undefined, everyDays: 1, atHour: 10, nearMinute: 0, inTimezone: 'Africa/Cairo' }])
  g.remove()
  expect(g.triggers).toEqual([])
})
