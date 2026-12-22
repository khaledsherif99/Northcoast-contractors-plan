// @vitest-environment node
import { afterAll, beforeAll, beforeEach, expect, test } from 'vitest'
import { collection, doc, getDoc, getDocs, setDoc, updateDoc, writeBatch } from 'firebase/firestore'
import { makeActions } from '../../src/data/actions.js'
import { addItem, changesOf, masterOf, moveItem, pickContractor, removeItem, renameItem, wordsOf } from '../../src/logic/master.js'
import { planMaster } from '../../src/logic/masterPlan.js'
import { subsOf, withSubs } from '../../src/logic/progress.js'
import { dbFor, people, seed, startEnv } from './env.js'

let env
beforeAll(async () => (env = await startEnv()))
afterAll(() => env.cleanup())

const blank = { contractorIds: [], done: false, start: null, deadline: null, postponed: 0, note: '' }
/** p1: three villas with Electric (First fix with sub-steps, Second fix) and Plastering. p2: Plastering only. */
beforeEach(async () => {
  await seed(env)
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore()
    const batch = writeBatch(db)
    const put = (path, data) => batch.set(doc(db, path), data)
    put('projects/p1/trades/el', { name: 'Electric', weight: 4, order: 1 })
    for (const u of ['u1', 'u2', 'u3']) {
      put('projects/p1/units/' + u, { label: u, title: u, building: '', mock: false, pm: [], sup: [], rect: { x: 0, y: 0, w: 9, h: 9 } })
      put(`projects/p1/works/${u}a`, { ...blank, unitId: u, tradeId: 'el', step: 'First fix', order: 0, contractorIds: ['c1'], start: '2026-12-01', deadline: '2026-12-30', postponed: 2, subs: { s: { name: 'Pipes', order: 0 }, t: { name: 'Wires', order: 1 } }, subDone: ['s'] })
      put(`projects/p1/works/${u}b`, { ...blank, unitId: u, tradeId: 'el', step: 'Second fix', order: 1, done: true })
    }
    await batch.commit()
  })
})

async function open() {
  const db = dbFor(env, people.admin)
  const list = async (path) => (await getDocs(collection(db, path))).docs.map((d) => ({ id: d.id, ...d.data() }))
  const state = {}
  const commits = []
  const load = async () => {
    await Promise.all(commits.map((c) => c.promise))
    state.projects = await list('projects')
    state.contractors = await list('contractors')
    for (const part of ['units', 'trades', 'works']) state[part] = { p1: await list('projects/p1/' + part), p2: await list('projects/p2/' + part) }
    for (const p of ['p1', 'p2']) {
      state.works[p] = state.works[p].map(withSubs)
      state.trades[p].sort((a, b) => a.order - b.order)
    }
  }
  await load()
  const actions = makeActions({ db, member: { id: people.admin, name: 'Admin', role: 'admin' }, data: () => state, onCommit: (c) => commits.push(c) })
  /** Everything in both projects, without who wrote it. */
  const all = () => JSON.parse(JSON.stringify({ trades: state.trades, works: state.works }, (k, v) => (k.startsWith('updated') ? undefined : v)))
  const apply = async (edit, targets, yes) => {
    const before = masterOf(state)
    const after = edit(before)
    const make = (choices) => planMaster({ before, after, data: state, targets: new Set(targets), choices })
    const plan = make(yes && Object.fromEntries(make().notes.map((n) => [n.key, true])))
    const items = JSON.parse(JSON.stringify(actions.applyMaster(plan, wordsOf(changesOf(before, after))))) // as the device stores it
    await load()
    return items
  }
  const undo = async (items) => {
    const result = actions.undoMaster(items, 'x')
    await load()
    return result
  }
  const work = (id, p = 'p1') => state.works[p].find((w) => w.id === id)
  return { db, state, actions, commits, all, apply, undo, work, load }
}
const EVERY = ['p1/u1', 'p1/u2', 'p1/u3', 'p2/u1']
const el = ['electric']
const first = [...el, 'first fix']

test('every kind of change at once is saved, writes History, and Undo puts everything back', async () => {
  const s = await open()
  const start = s.all()
  const items = await s.apply((m) => {
    let x = addItem(m, first, 'اختبار')
    x = renameItem(removeItem(x, first, 'pipes'), first, 'wires', 'Cables')
    x = renameItem(removeItem(x, el, 'second fix'), el, 'first fix', 'Rough in')
    x = addItem(addItem(x, el, 'Final'), [], 'Tiles')
    x = renameItem(x, [], 'plastering', 'Plaster')
    return moveItem(x, [], 'electric', -1)
  }, EVERY, true)
  expect(s.work('u1a')).toMatchObject({ step: 'Rough in', done: false, contractorIds: ['c1'], start: '2026-12-01', deadline: '2026-12-30', postponed: 2, subDone: [] })
  expect(subsOf(s.work('u1a')).map((x) => [x.name, x.done])).toEqual([['Cables', false], ['اختبار', false]])
  expect(s.work('u1b')).toBeUndefined()
  expect(s.work('w1')).toMatchObject({ step: '', deadline: '2026-12-20', contractorIds: ['c1'] })
  expect(s.state.trades.p1.map((t) => [t.name, t.weight])).toEqual([['Electric', 4], ['Plaster', 1], ['Tiles', 1]])
  expect(s.state.trades.p2.map((t) => t.name)).toContain('Plaster')
  const entry = (await getDoc(doc(s.db, s.commits[0].checkPath))).data()
  expect(entry).toMatchObject({ projectId: null, by: people.admin })
  expect(entry.text).toContain('Master Plan: ')
  expect(await s.undo(items)).toMatchObject({ kept: 0, names: [] })
  expect(s.all()).toEqual(start)
})
test('units that were not chosen, and steps that were not touched, stay exactly as they were', async () => {
  const s = await open()
  const start = s.all()
  await s.apply((m) => addItem(m, el, 'Final'), ['p1/u1'])
  const now = s.all()
  const added = now.works.p1.filter((w) => w.step === 'Final')
  expect(added).toMatchObject([{ unitId: 'u1', done: false, tradeId: 'el' }])
  expect(now.works.p1.filter((w) => w.step !== 'Final')).toEqual(start.works.p1)
  expect([now.trades, now.works.p2]).toEqual([start.trades, start.works.p2])
})
test('a work deleted everywhere comes back with its id, weight, ticks and dates', async () => {
  const s = await open()
  const start = s.all()
  const items = await s.apply((m) => removeItem(m, [], 'electric'), EVERY)
  expect(s.state.trades.p1.map((t) => t.id)).toEqual(['t1'])
  expect(s.state.works.p1.map((w) => w.id)).toEqual(['w1'])
  expect(await s.undo(items)).toMatchObject({ units: 3, kept: 0 })
  expect(s.all()).toEqual(start)
})
test('Undo leaves what a colleague changed since, and takes back the rest', async () => {
  const s = await open()
  const items = await s.apply((m) => addItem(addItem(m, first, 'New'), el, 'Final'), EVERY)
  await updateDoc(doc(s.db, 'projects/p1/works/u1a'), { subDone: ['s', 't'] })
  await updateDoc(doc(s.db, 'projects/p1/works/' + s.state.works.p1.find((w) => w.unitId === 'u2' && w.step === 'Final').id), { deadline: '2027-01-05' })
  await s.load()
  expect(await s.undo(items)).toMatchObject({ units: 3, kept: 2 })
  expect(subsOf(s.work('u1a')).map((x) => [x.name, x.done])).toEqual([['Pipes', true], ['Wires', true], ['New', false]])
  expect(subsOf(s.work('u2a')).map((x) => x.name)).toEqual(['Pipes', 'Wires'])
  expect(s.state.works.p1.filter((w) => w.step === 'Final').map((w) => [w.unitId, w.deadline])).toEqual([['u2', '2027-01-05']])
})
test('Undo never leaves a work half without steps: ticked new steps keep the split', async () => {
  const s = await open()
  const items = await s.apply((m) => addItem(addItem(m, ['plastering'], 'One'), ['plastering'], 'Two'), ['p1/u1', 'p2/u1'])
  expect(s.work('w1')).toMatchObject({ step: 'One', deadline: '2026-12-20' })
  await updateDoc(doc(s.db, 'projects/p1/works/' + s.state.works.p1.find((w) => w.step === 'Two').id), { done: true })
  await s.load()
  expect(await s.undo(items)).toMatchObject({ units: 1, kept: 1 })
  expect(s.state.works.p1.filter((w) => w.tradeId === 't1').map((w) => w.step).sort()).toEqual(['One', 'Two'])
  expect(s.state.works.p2).toMatchObject([{ step: '', deadline: '2026-12-20' }])
})
test('a name changed again since stays, and a new work someone uses is not removed', async () => {
  const s = await open()
  const items = await s.apply((m) => addItem(renameItem(m, [], 'electric', 'Power'), [], 'Tiles'), ['p1/u1'])
  await updateDoc(doc(s.db, 'projects/p1/trades/el'), { name: 'Electricity' })
  const tiles = s.state.trades.p1.find((t) => t.name === 'Tiles')
  await setDoc(doc(s.db, 'projects/p1/works/mine'), { ...blank, unitId: 'u3', tradeId: tiles.id, step: '', order: 0 })
  await s.load()
  expect(await s.undo(items)).toMatchObject({ names: ['Electricity'] })
  expect(s.state.trades.p1.map((t) => t.name).sort()).toEqual(['Electricity', 'Plastering', 'Tiles'])
  expect(s.state.works.p1.filter((w) => w.tradeId === tiles.id).map((w) => w.id)).toEqual(['mine'])
})
test('more changes than one write can hold still all go through', async () => {
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore()
    const batch = writeBatch(db)
    for (let i = 0; i < 230; i++) {
      batch.set(doc(db, 'projects/p1/units/x' + i), { label: 'x' + i, title: 'x' + i, building: '', mock: false, pm: [], sup: [], rect: { x: 0, y: 0, w: 9, h: 9 } })
      batch.set(doc(db, 'projects/p1/works/x' + i), { ...blank, unitId: 'x' + i, tradeId: 't1', step: '', order: 0 })
    }
    await batch.commit()
  })
  const s = await open()
  const start = s.all()
  const items = await s.apply((m) => addItem(addItem(m, ['plastering'], 'One'), ['plastering'], 'Two'), s.state.units.p1.map((u) => 'p1/' + u.id), false)
  expect(s.commits.length).toBeGreaterThan(1)
  expect(s.state.works.p1.filter((w) => w.step === 'Two')).toHaveLength(231)
  await s.undo(items)
  expect(s.all()).toEqual(start)
}, 30_000)

test('a contractor for every unit: finished steps stay, the default is saved, and Undo puts both back', async () => {
  const s = await open()
  await setDoc(doc(s.db, 'contractors/c2'), { name: 'Bob' })
  await s.load()
  const start = s.all()
  const items = await s.apply((m) => pickContractor(m, 'electric', ['c2']), EVERY, true)
  expect(s.work('u1a')).toMatchObject({ contractorIds: ['c2'], subDone: ['s'], deadline: '2026-12-30', postponed: 2 })
  expect(s.work('u1b')).toMatchObject({ contractorIds: [], done: true })
  expect(s.state.trades.p1.find((t) => t.id === 'el')).toMatchObject({ name: 'Electric', weight: 4, contractorIds: ['c2'] })
  await updateDoc(doc(s.db, 'projects/p1/works/u3a'), { note: 'seen' })
  await s.load()
  expect(await s.undo(items)).toMatchObject({ units: 2, kept: 1 })
  expect(s.work('u1a')).toEqual(expect.objectContaining({ contractorIds: ['c1'] }))
  expect(s.work('u3a').contractorIds).toEqual(['c2'])
  expect(s.state.trades.p1.find((t) => t.id === 'el').contractorIds).toEqual([])
  expect(s.all().trades.p2).toEqual(start.trades.p2)
})
test('deleting a contractor hands over what is open, keeps the name for what is finished, and undo never brings it back', async () => {
  const s = await open()
  await setDoc(doc(s.db, 'contractors/c2'), { name: 'Bob' })
  await setDoc(doc(s.db, 'gmails/c1'), { kind: 'contractor', gmail: 'a@gmail.com' })
  await updateDoc(doc(s.db, 'projects/p1/works/u1b'), { contractorIds: ['c1'] })
  await s.load()
  const items = await s.apply((m) => pickContractor(m, 'electric', ['c2']), ['p1/u1'], true)
  s.actions.removeContractor(s.state.contractors.find((c) => c.id === 'c1'), 'c2')
  await s.load()
  expect(s.work('u2a').contractorIds).toEqual(['c2'])
  expect(s.work('u1b').contractorIds).toEqual(['c1'])
  expect(s.state.contractors.find((c) => c.id === 'c1')).toMatchObject({ name: 'Ann', deleted: true })
  expect((await getDoc(doc(s.db, 'gmails/c1'))).exists()).toBe(false)
  await s.undo(items)
  expect(s.work('u1a').contractorIds).toEqual([])
  await expect(s.apply((m) => pickContractor(m, 'electric', ['c1']), EVERY, true)).rejects.toThrow('deleted')
})
