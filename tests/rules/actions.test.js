// @vitest-environment node
import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vitest'
import { collection, doc, getDoc, getDocs, query, setDoc, where, writeBatch, updateDoc } from 'firebase/firestore'
import { makeActions } from '../../src/data/actions.js'
import { subsOf, withSubs } from '../../src/logic/progress.js'
import { todayIso } from '../../src/logic/dates.js'
import { dbFor, people, seed, setRole, startEnv } from './env.js'

let env
beforeAll(async () => (env = await startEnv()))
beforeEach(() => seed(env))
afterAll(() => env.cleanup())

const list = async (db, path) => (await getDocs(collection(db, path))).docs.map((d) => ({ id: d.id, ...d.data() }))

// signs in as `who`, loads what the app would have on screen, and waits for each write
async function open(who = 'manager', name = 'Manager') {
  const db = dbFor(env, people[who])
  const role = who === 'admin' ? 'admin' : who === 'supervisor' ? 'supervisor' : 'manager'
  const mine = async () => (await getDocs(query(collection(db, 'projects'), where('people', 'array-contains', people[who])))).docs.map((d) => ({ id: d.id, ...d.data() }))
  const state = {}
  const commits = []
  const load = async () => {
    const part = async (x) => ({ p1: await list(db, 'projects/p1/' + x) })
    Object.assign(state, {
      projects: role === 'admin' ? await list(db, 'projects') : await mine(), contractors: await list(db, 'contractors'),
      units: await part('units'), works: { p1: (await part('works')).p1.map(withSubs) }, trades: await part('trades'),
    })
  }
  await load()
  const actions = makeActions({ db, member: { id: people[who], name, role }, data: () => state, onCommit: (c) => commits.push(c) })
  const settle = async () => { await Promise.all(commits.map((c) => c.promise)); await load() }
  const row = () => ({ tradeId: 't1', name: 'Plastering', steps: state.works.p1.filter((w) => w.tradeId === 't1'), hasSteps: state.works.p1.some((w) => w.step) })
  return { db, state, actions, commits, settle, row, unit: state.units.p1[0] }
}

test('a supervisor’s tick is saved together with one history entry', async () => {
  const s = await open('supervisor', 'Super')
  s.actions.setDone('p1', s.state.works.p1[0], true)
  await s.settle()
  expect(s.state.works.p1[0]).toMatchObject({ done: true, updatedBy: people.supervisor })
  const entry = (await getDoc(doc(s.db, s.commits[0].checkPath))).data()
  expect(entry).toMatchObject({ projectId: 'p1', by: people.supervisor, text: 'marked done: Plastering · 1A' })
})
test('a later deadline raises the postponed count', async () => {
  const s = await open()
  s.actions.setDeadline('p1', s.state.works.p1[0], '2026-12-25')
  await s.settle()
  expect(s.state.works.p1[0]).toMatchObject({ deadline: '2026-12-25', postponed: 1 })
  const items = s.actions.clearDates('p1', s.state.works.p1)
  await s.settle()
  expect(s.state.works.p1[0]).toMatchObject({ deadline: null, start: null, postponed: 0 })
  expect(s.actions.restoreDates('p1', items)).toBe(1)
  await s.settle()
  expect(s.state.works.p1[0]).toMatchObject({ deadline: '2026-12-25', start: null, postponed: 1 })
})
test('the first new step keeps the contractor and dates, and reopens the category', async () => {
  const s = await open()
  s.actions.setDone('p1', s.state.works.p1[0], true)
  await s.settle()
  s.actions.addSteps('p1', s.unit, s.row(), ['First fix', 'Final fix'])
  await s.settle()
  const steps = s.state.works.p1.sort((a, b) => a.order - b.order)
  expect(steps.map((w) => [w.step, w.done, w.deadline, w.contractorIds])).toEqual([
    ['First fix', false, '2026-12-20', ['c1']], ['Final fix', false, null, []],
  ])
  s.actions.addSteps('p1', s.unit, s.row(), ['Paint prep'])
  await s.settle()
  expect(s.state.works.p1).toHaveLength(3)
  expect(() => s.actions.addSteps('p1', s.unit, s.row(), ['first FIX'])).toThrow('already')
})
test('removing the last step leaves one plain open work', async () => {
  const s = await open()
  s.actions.addSteps('p1', s.unit, s.row(), ['First fix', 'Final fix'])
  await s.settle()
  s.actions.removeStep('p1', s.state.works.p1[1])
  await s.settle()
  s.actions.removeStep('p1', s.state.works.p1[0])
  await s.settle()
  expect(s.state.works.p1).toHaveLength(1)
  expect(s.state.works.p1[0]).toMatchObject({ step: '', done: false })
})
test('adding a work reuses the category and refuses a second one in the same unit', async () => {
  const s = await open()
  expect(() => s.actions.addWork('p1', s.unit, 'plastering')).toThrow('This work already exists')
  s.actions.addWork('p1', { id: 'u2', title: '2A' }, 'PLASTERING')
  s.actions.addWork('p1', s.unit, 'Waterproofing')
  await s.settle()
  expect(s.state.trades.p1.map((t) => [t.name, t.weight]).sort()).toEqual([['Plastering', 1], ['Waterproofing', 1]])
  expect(s.state.works.p1.filter((w) => w.unitId === 'u2')).toMatchObject([{ tradeId: 't1', done: false, postponed: 0 }])
  s.actions.removeCategory('p1', s.unit, s.row())
  await s.settle()
  expect(s.state.works.p1.filter((w) => w.unitId === 'u1' && w.tradeId === 't1')).toEqual([])
})
test('names already in use are refused, ignoring capitals', async () => {
  const s = await open()
  s.actions.addWork('p1', s.unit, 'Painting')
  const bob = s.actions.addContractor('Bob')
  await s.settle()
  expect(s.state.contractors.find((c) => c.id === bob).name).toBe('Bob')
  const painting = s.state.trades.p1.find((t) => t.name === 'Painting')
  expect(() => s.actions.renameTrade('p1', painting, 'PLASTERING')).toThrow('already used')
  expect(() => s.actions.addContractor(' ann ')).toThrow('already used')
  expect(() => s.actions.renameContractor({ id: bob, name: 'Bob' }, 'ANN')).toThrow('already used')
  s.actions.renameContractor({ id: bob, name: 'Bob' }, 'BOB')
  await s.settle()
  expect(s.state.contractors.find((c) => c.id === bob).name).toBe('BOB')
})
test('a weight must be 0 or more', async () => {
  const s = await open()
  const t = s.state.trades.p1[0]
  for (const bad of [-1, NaN, '', 'x', Infinity]) expect(() => s.actions.setWeight('p1', t, bad)).toThrow('0 or more')
  s.actions.setWeight('p1', t, '2.5')
  await s.settle()
  expect(s.state.trades.p1[0].weight).toBe(2.5)
})
test('chat, comments and team names', async () => {
  const s = await open('supervisor', 'Super')
  s.actions.sendChat('hello')
  s.actions.addComment('p1', { unitId: 'u1', tradeId: null, text: 'note' })
  await s.settle()
  expect((await getDoc(doc(s.db, s.commits[0].checkPath))).data().text).toBe('hello')
  expect((await list(s.db, 'projects/p1/comments')).map((c) => c.text).sort()).toEqual(['hi', 'note'])
  const m = await open()
  m.actions.addTeamName('p1', m.unit, 'pm', 'Zed')
  await m.settle()
  expect(m.state.units.p1[0].pm).toEqual(['Zed'])
})
test('a new project starts with its works at weight 1, even when large', async () => {
  const s = await open('admin', 'Admin')
  const units = Array.from({ length: 130 }, (_, i) => ({ label: 'V' + i, rect: { x: 0, y: 0, w: 9, h: 9 } }))
  const id = s.actions.createProject({
    project: { name: 'Big', description: '', unitWord: 'villa', planWidth: 700, planHeight: 300 },
    image: 'data:x', units, tradeNames: ['A', 'B', 'C', 'D'],
  })
  await s.settle()
  expect(await list(s.db, `projects/${id}/works`)).toHaveLength(520)
  expect((await list(s.db, `projects/${id}/trades`)).map((t) => t.weight)).toEqual([1, 1, 1, 1])
  expect((await getDoc(doc(s.db, `projects/${id}/images/plan`))).data().data).toBe('data:x')
})
test('deleting a project removes everything in it', async () => {
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore()
    for (const from of [0, 300]) {
      const b = writeBatch(db)
      for (let i = from; i < from + 300; i++) b.set(doc(db, 'projects/p1/works/x' + i), { unitId: 'u1', tradeId: 't1' })
      await b.commit()
    }
  })
  const s = await open('admin', 'Admin')
  await s.actions.deleteProject(s.state.projects.find((p) => p.id === 'p1'))
  for (const part of ['images', 'units', 'trades', 'works', 'comments', 'invoices', 'vo']) expect(await list(s.db, 'projects/p1/' + part)).toEqual([])
  expect((await getDoc(doc(s.db, 'projects/p1'))).exists()).toBe(false)
  expect((await list(s.db, 'log')).map((l) => l.text)).toContain('deleted project One')
})

test('a role change sent late does not switch a removed person back on', async () => {
  const s = await open('admin', 'Admin')
  const seen = { id: people.otherManager, name: 'Other', role: 'manager', active: true }
  s.actions.updateMember(seen, { active: false })
  await s.settle()
  s.actions.updateMember(seen, { role: 'supervisor' }) // from a phone that still shows them as active
  await s.settle()
  expect((await getDoc(doc(s.db, 'members', seen.id))).data()).toEqual({ uid: 'uid-' + people.otherManager, name: 'Other', role: 'supervisor', active: false })
})
test('clearing a deadline starts the postponed count again', async () => {
  const s = await open()
  s.actions.setDeadline('p1', s.state.works.p1[0], '2026-12-25')
  await s.settle()
  s.actions.setDeadline('p1', s.state.works.p1[0], null)
  await s.settle()
  expect(s.state.works.p1[0]).toMatchObject({ deadline: null, postponed: 0 })
})

const everyWork = { unitId: 'u1', tradeId: 't1', step: '', order: 0, contractorIds: [], done: false, start: null, deadline: '2026-12-20', postponed: 0, note: '' }
test('someone allowed to add projects creates a large one, with themselves on it', async () => {
  await setRole(env, 'manager', { addProjects: true })
  const db = dbFor(env, people.manager)
  const commits = []
  const actions = makeActions({ db, member: { id: people.manager, name: 'Manager', role: 'manager' }, data: () => ({ trades: {}, works: {}, units: {} }), onCommit: (c) => commits.push(c.promise) })
  const units = Array.from({ length: 100 }, (_, i) => ({ label: 'V' + i, rect: { x: 0, y: 0, w: 9, h: 9 } }))
  const id = actions.createProject({
    project: { name: 'Big', description: '', unitWord: 'villa', planWidth: 700, planHeight: 300 },
    image: 'data:image/jpeg;base64,eA==', units, tradeNames: ['A', 'B', 'C', 'D', 'E'],
  })
  await Promise.all(commits)
  expect((await getDoc(doc(db, 'projects', id))).data()).toMatchObject({ createdBy: people.manager, people: [people.manager] })
  expect(await list(db, `projects/${id}/works`)).toHaveLength(500)
  expect(await list(db, `projects/${id}/units`)).toHaveLength(100)
})
test('dates of 400 works are cleared in one write', async () => {
  await env.withSecurityRulesDisabled(async (ctx) => {
    const b = writeBatch(ctx.firestore())
    for (let i = 0; i < 400; i++) b.set(doc(ctx.firestore(), 'projects/p1/works/x' + i), everyWork)
    await b.commit()
  })
  await setRole(env, 'manager', { dates: true, seeContractors: true })
  const s = await open()
  s.actions.clearDates('p1', s.state.works.p1)
  await s.settle()
  expect(s.commits).toHaveLength(1)
  expect(s.state.works.p1.filter((w) => w.deadline)).toEqual([])
})
test('someone allowed to delete projects removes everything, other people’s comments too', async () => {
  await setRole(env, 'manager', { deleteProjects: true, seeComments: true, seeInvoices: true, seeVo: true, seeContractors: true })
  const s = await open()
  await s.actions.deleteProject(s.state.projects[0])
  await env.withSecurityRulesDisabled(async (ctx) => {
    for (const part of ['images', 'units', 'trades', 'works', 'comments', 'invoices', 'vo']) expect(await list(ctx.firestore(), 'projects/p1/' + part)).toEqual([])
    expect((await getDoc(doc(ctx.firestore(), 'projects/p1'))).exists()).toBe(false)
  })
})
test('invoices are added with today’s date, corrected, ticked and removed', async () => {
  await setRole(env, 'manager', { seeInvoices: true, invoices: true, seeContractors: true })
  const s = await open()
  const db = dbFor(env, people.manager)
  const all = async () => (await list(db, 'projects/p1/invoices')).map(({ code, name, prep, sub, appr, addedOn }) => [code, name, prep, sub, appr, addedOn]).sort()
  const now = await list(db, 'projects/p1/invoices')
  expect(() => s.actions.addInvoice('p1', { code: ' a-1 ', name: 'Other' }, now)).toThrow('This code is already used')
  for (const empty of [{ code: ' ', name: 'x' }, { code: 'x', name: '' }]) expect(() => s.actions.addInvoice('p1', empty, now)).toThrow('Enter a code and a name')
  s.actions.addInvoice('p1', { code: ' B-2 ', name: ' Paint ' }, now)
  await s.settle()
  const today = todayIso()
  // A-1 is from before the checklist and the dates: it keeps its status until a stage is ticked
  expect(await all()).toEqual([['A-1', 'Cement', undefined, undefined, undefined, undefined], ['B-2', 'Paint', false, false, false, today]])
  const [a, b] = (await list(db, 'projects/p1/invoices')).sort((x, y) => (x.code < y.code ? -1 : 1))
  expect(() => s.actions.saveInvoice('p1', b, { code: 'A-1' }, [a, b])).toThrow('This code is already used')
  s.actions.setInvoiceStage('p1', b, 'prep', true)
  s.actions.setInvoiceStage('p1', a, 'sub', true) // finished stays as Preparation On Site done
  s.actions.saveInvoice('p1', a, { code: 'a-1' }, [a, b])
  await s.settle()
  expect(await all()).toEqual([['B-2', 'Paint', true, false, false, today], ['a-1', 'Cement', true, true, false, undefined]])
  const old = (await list(db, 'projects/p1/invoices')).find((i) => i.code === 'a-1')
  expect(old.status).toBe('finished') // nothing is lost
  expect(old.subOn).toBe(today)
  expect(old).not.toHaveProperty('prepOn') // nobody knows the day
  s.actions.setInvoiceStage('p1', old, 'sub', false)
  await s.settle()
  expect((await list(db, 'projects/p1/invoices')).find((i) => i.code === 'a-1')).not.toHaveProperty('subOn')
  s.actions.removeInvoice('p1', a)
  await s.settle()
  expect((await all()).map(([code]) => code)).toEqual(['B-2'])
  const log = (await list(dbFor(env, people.admin), 'log')).map((l) => l.text)
  expect(log).toContain('invoice B-2: Preparation On Site done')
})
test('two people ticking other stages of one invoice both keep their tick', async () => {
  await setRole(env, 'manager', { seeInvoices: true, invoices: true, seeContractors: true })
  const s = await open()
  const read = async () => (await list(s.db, 'projects/p1/invoices')).find((i) => i.code === 'B-2')
  s.actions.addInvoice('p1', { code: 'B-2', name: 'Paint' }, [])
  await s.settle()
  const seen = await read() // what both have on screen
  s.actions.setInvoiceStage('p1', seen, 'prep', true)
  await s.settle()
  s.actions.setInvoiceStage('p1', seen, 'sub', true)
  await s.settle()
  expect(await read()).toMatchObject({ prep: true, prepOn: todayIso(), sub: true, subOn: todayIso(), appr: false })
})
test('a start after the deadline is refused, from either side; the same day is fine', async () => {
  const s = await open()
  const w = () => s.state.works.p1[0]
  expect(() => s.actions.setStart('p1', w(), '2026-12-21')).toThrow('the start is after the deadline')
  s.actions.setStart('p1', w(), '2026-12-20')
  await s.settle()
  expect(w()).toMatchObject({ start: '2026-12-20', deadline: '2026-12-20' })
  expect(() => s.actions.setDeadline('p1', w(), '2026-12-19')).toThrow('the deadline is before the start')
  s.actions.setDeadline('p1', w(), null)
  await s.settle()
  s.actions.setStart('p1', w(), '2027-03-01') // without a deadline any start is fine
  await s.settle()
  expect(w()).toMatchObject({ start: '2027-03-01', deadline: null })
})
test('a VO is added with today’s date, ticked, corrected and removed', async () => {
  await setRole(env, 'manager', { seeVo: true, vo: true, seeContractors: true })
  const s = await open()
  const db = dbFor(env, people.manager)
  const mine = async () => (await list(db, 'projects/p1/vo')).filter((v) => v.id !== 'v1')
  expect(() => s.actions.addVo('p1', '   ')).toThrow('Type the VO text first')
  s.actions.addVo('p1', ' تعديل المطبخ ', 2)
  await s.settle()
  const [v] = await mine()
  expect(v).toMatchObject({ text: 'تعديل المطبخ', no: 2, site: false, sd: false, qs: false, approved: false, addedOn: todayIso(), updatedBy: people.manager })
  s.actions.setVoCheck('p1', v, 'sub', true)
  s.actions.saveVoText('p1', v, 'Kitchen change')
  await s.settle()
  expect((await mine())[0]).toMatchObject({ text: 'Kitchen change', sub: true, subOn: todayIso(), addedOn: todayIso() })
  expect((await mine())[0]).not.toHaveProperty('siteOn')
  s.actions.setVoCheck('p1', (await mine())[0], 'sub', false)
  await s.settle()
  expect((await mine())[0]).toMatchObject({ sub: false })
  expect((await mine())[0]).not.toHaveProperty('subOn')
  for (const [box, value, sd] of [['sdSub', true, false], ['sdAppr', true, false], ['sdSite', true, true], ['sdSub', false, false]]) {
    s.actions.setVoCheck('p1', (await mine())[0], box, value)
    await s.settle()
    expect((await mine())[0]).toMatchObject({ [box]: value, sd, qs: false })
    expect('sdSubOn' in (await mine())[0]).toBe(value)
  }
  expect((await list(dbFor(env, people.admin), 'log')).map((x) => x.text)).toEqual(expect.arrayContaining(['VO Kitchen change: S.D Approve done', 'VO Kitchen change: S.D Sent to site done']))
  const [old] = await list(db, 'projects/p1/vo').then((l) => l.filter((x) => x.id === 'v1'))
  s.actions.setVoCheck('p1', old, 'approved', true) // ticked before the dates: the others stay without a day
  await s.settle()
  const after = (await list(db, 'projects/p1/vo')).find((x) => x.id === 'v1')
  expect(after).toMatchObject({ site: true, approved: true, approvedOn: todayIso() })
  expect(after).not.toHaveProperty('siteOn')
  // S.D was ticked before it had boxes: taking back one keeps the other
  await env.withSecurityRulesDisabled((ctx) => updateDoc(doc(ctx.firestore(), 'projects/p1/vo/v1'), { sd: true }))
  s.actions.setVoCheck('p1', { ...after, sd: true }, 'sdAppr', false)
  await s.settle()
  expect((await list(db, 'projects/p1/vo')).find((x) => x.id === 'v1')).toMatchObject({ sd: false, sdSite: false, sdSub: true, sdAppr: false })
  s.actions.removeVo('p1', v)
  await s.settle()
  expect(await mine()).toEqual([])
})
test('a supervisor submits an IR and takes it back', async () => {
  const s = await open('supervisor', 'Super')
  const ir = () => s.state.works.p1.find((w) => w.id === 'w1')
  for (const value of [true, false]) {
    s.actions.setIr('p1', ir(), 'irSubmitted', value)
    await s.settle()
    expect(ir().irSubmitted).toBe(value)
  }
})
test('approving an IR submits it, taking back the submission takes back the approval, and the tick stays', async () => {
  const s = await open()
  const ir = () => s.state.works.p1.find((w) => w.id === 'w1')
  expect(() => s.actions.setIr('p1', ir(), 'irApproved', true)).toThrow('Mark the step done first')
  s.actions.setDone('p1', ir(), true)
  await s.settle()
  s.actions.setIr('p1', ir(), 'irApproved', true)
  await s.settle()
  expect(ir()).toMatchObject({ irSubmitted: true, irApproved: true, done: true })
  s.actions.setIr('p1', ir(), 'irApproved', false)
  await s.settle()
  expect(ir()).toMatchObject({ irSubmitted: true, irApproved: false, done: true })
  s.actions.setIr('p1', ir(), 'irApproved', true)
  await s.settle()
  s.actions.setIr('p1', ir(), 'irSubmitted', false)
  await s.settle()
  expect(ir()).toMatchObject({ irSubmitted: false, irApproved: false, done: true })
})
test('a calendar address is tidied, checked, cleared, and never written in History', async () => {
  const s = await open('admin', 'Admin')
  const db = dbFor(env, people.admin)
  const ann = { id: 'c1', name: 'Ann' }
  for (const bad of ['ann', 'a b@gmail.example', 'a@b']) expect(() => s.actions.setGmail('contractor', ann, bad)).toThrow('Check the Gmail address')
  s.actions.setGmail('contractor', ann, ' Ann@Gmail.Example ')
  s.actions.setGmail('person', { id: people.manager, name: 'Manager' }, 'm@gmail.example')
  await s.settle()
  expect((await getDoc(doc(db, 'gmails/c1'))).data()).toEqual({ kind: 'contractor', gmail: 'ann@gmail.example' })
  expect((await getDoc(doc(db, 'gmails', people.manager))).data()).toEqual({ kind: 'person', gmail: 'm@gmail.example' })
  s.actions.setGmail('contractor', ann, ' ')
  await s.settle()
  expect((await getDoc(doc(db, 'gmails/c1'))).exists()).toBe(false)
  const texts = (await list(db, 'log')).map((l) => l.text)
  expect(texts).toContain('changed the calendar address of Ann')
  expect(texts.join()).not.toMatch(/gmail\.example/)
})
test('removing the only step clears its IR, so a new First fix starts clean', async () => {
  const s = await open()
  s.actions.addSteps('p1', s.unit, s.row(), ['First fix'])
  await s.settle()
  s.actions.setDone('p1', s.state.works.p1[0], true)
  await s.settle()
  s.actions.setIr('p1', s.state.works.p1[0], 'irApproved', true)
  await s.settle()
  s.actions.renameStep('p1', s.state.works.p1[0], 'Fix one')
  await s.settle()
  expect(s.state.works.p1[0]).toMatchObject({ step: 'Fix one', done: true })
  expect(() => s.actions.removeStep('p1', s.state.works.p1[0])).toThrow('Take back the IR approval first')
  s.actions.setIr('p1', s.state.works.p1[0], 'irApproved', false)
  await s.settle()
  s.actions.removeStep('p1', s.state.works.p1[0])
  await s.settle()
  expect(s.state.works.p1[0]).toMatchObject({ step: '', done: false, irSubmitted: false, irApproved: false })
})

describe('sub-steps', () => {
  const w1 = (s) => s.state.works.p1.find((w) => w.id === 'w1')
  const names = (s) => subsOf(w1(s)).map((x) => [x.name, x.done])
  /** Runs changes one after the other, each on what the last one left. */
  async function begin(who, name) {
    const s = await open(who, name)
    s.do = async (change) => { change(s.actions, w1(s)); await s.settle() }
    return s
  }
  const withTwo = async () => {
    const s = await begin()
    await s.do((a) => a.addSteps('p1', s.unit, s.row(), ['First fix']))
    await s.do((a, w) => a.addSubs('p1', w, ['Pipes', 'Wires']))
    return s
  }

  test('ticking all finishes the step, a new one reopens it, removing the open one finishes it', async () => {
    const s = await withTwo()
    expect(names(s)).toEqual([['Pipes', false], ['Wires', false]])
    const sup = await begin('supervisor', 'Super')
    await sup.do((a, w) => a.setSubDone('p1', w, subsOf(w)[0], true))
    expect(w1(sup).done).toBe(false)
    await sup.do((a, w) => a.setSubDone('p1', w, subsOf(w)[1], true))
    expect((await list(sup.db, 'projects/p1/works'))[0].done).toBe(true) // stored too: the calendar reads it
    await s.settle()
    await s.do((a, w) => a.addSubs('p1', w, ['Boxes']))
    expect(w1(s).done).toBe(false)
    await s.do((a, w) => a.removeSub('p1', w, subsOf(w)[2]))
    expect(names(s)).toEqual([['Pipes', true], ['Wires', true]])
    expect((await list(s.db, 'projects/p1/works'))[0].done).toBe(true)
  })
  test('the IR neither finishes nor reopens a step, also when it is added, ticked or left alone', async () => {
    const s = await begin()
    s.actions.addSteps('p1', s.unit, s.row(), ['First fix'])
    await s.settle()
    const stored = async () => (await list(s.db, 'projects/p1/works'))[0].done
    const both = async (who) => [w1(who).done, await stored()]
    await s.do((a, w) => a.addSubs('p1', w, ['IR Submit', 'IR Approve']))
    const sup = await begin('supervisor', 'Super')
    // a supervisor may submit, a manager also approves
    const irTicks = async (value) => {
      for (const [i, who] of [sup, s].entries()) {
        await who.settle()
        await who.do((a, w) => a.setSubDone('p1', w, subsOf(w)[i], value))
      }
      await sup.settle()
    }
    await irTicks(true)
    expect(subsOf(w1(sup)).map((x) => x.done)).toEqual([true, true])
    expect(await both(sup)).toEqual([false, false])
    await sup.do((a, w) => a.setDone('p1', w, true))
    await irTicks(false)
    expect(await both(sup)).toEqual([true, true])
    await s.settle()
    await s.do((a, w) => a.addSubs('p1', w, ['Photos'])) // anything else holds it
    expect(await both(s)).toEqual([false, false])
    await sup.settle()
    await sup.do((a, w) => a.setSubDone('p1', w, subsOf(w)[2], true))
    expect(await both(sup)).toEqual([true, true])
    await s.settle()
    await s.do((a, w) => a.removeSub('p1', w, subsOf(w)[2]))
    expect(await both(s)).toEqual([true, true])
    const items = s.actions.addEverywhere('p1', s.state.trades.p1[0], 'First fix', ['IR Submitted'])
    await s.settle()
    expect(await both(s)).toEqual([true, true])
    expect(s.actions.undoEverywhere('p1', 'First fix', items, true)).toMatchObject({ undone: 1, open: 0 })
    await s.settle()
    expect(await both(s)).toEqual([true, true])
    expect(subsOf(w1(s)).map((x) => x.name)).toEqual(['IR Submit', 'IR Approve'])
  })
  test('renamed, moved, refused twice, and gone with the step', async () => {
    const s = await withTwo()
    expect(() => s.actions.addSubs('p1', w1(s), ['pipes'])).toThrow('already exists')
    expect(() => s.actions.renameSub('p1', w1(s), subsOf(w1(s))[0], 'WIRES')).toThrow('already exists')
    expect(() => s.actions.addSubs('p1', w1(s), Array.from({ length: 49 }, (_, i) => 'n' + i))).toThrow('50')
    await s.do((a, w) => a.moveSub('p1', w, subsOf(w)[1], -1))
    await s.do((a, w) => a.renameSub('p1', w, subsOf(w)[1], 'Conduits'))
    expect(names(s).map(([n]) => n)).toEqual(['Wires', 'Conduits'])
    await s.do((a, w) => a.removeStep('p1', w))
    expect(w1(s)).toMatchObject({ step: '', done: false })
    expect(w1(s)).not.toHaveProperty('subs')
  })
  test('steps move, and stay at the ends', async () => {
    const s = await begin()
    await s.do((a) => a.addSteps('p1', s.unit, s.row(), ['A', 'B', 'C']))
    const row = () => ({ ...s.row(), steps: s.row().steps.sort((a, b) => a.order - b.order) })
    s.actions.moveStep('p1', row(), row().steps[2], -1)
    await s.settle()
    expect(row().steps.map((w) => w.step)).toEqual(['A', 'C', 'B'])
    const before = s.commits.length
    s.actions.moveStep('p1', row(), row().steps[0], -1)
    expect(s.commits).toHaveLength(before)
  })
  test('the IR is approved only after every sub-step, and holds them until taken back', async () => {
    const s = await withTwo()
    expect(() => s.actions.setIr('p1', w1(s), 'irApproved', true)).toThrow('Finish all sub-steps first')
    for (const i of [0, 1]) await s.do((a, w) => a.setSubDone('p1', w, subsOf(w)[i], true))
    await s.do((a, w) => a.setIr('p1', w, 'irApproved', true))
    expect(w1(s)).toMatchObject({ irApproved: true, done: true })
    expect(() => s.actions.setSubDone('p1', w1(s), subsOf(w1(s))[0], false)).toThrow('Take back')
    expect(() => s.actions.addSubs('p1', w1(s), ['Late'])).toThrow('Take back')
    await s.do((a, w) => a.setIr('p1', w, 'irApproved', false))
    expect(w1(s)).toMatchObject({ irApproved: false, done: true })
  })
  test('everywhere: splits, adds and completes, never twice', async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      const put = (id, more) => setDoc(doc(ctx.firestore(), 'projects/p1/works/' + id), { unitId: id, tradeId: 't1', step: '', order: 0, contractorIds: ['c1'], done: false, start: null, deadline: null, postponed: 0, note: '', ...more })
      await put('u2', { step: 'Second fix' })
      await put('u3', { step: 'first FIX', subs: { a: { name: 'Pipes', order: 0 } }, subDone: ['a'], done: true })
    })
    const s = await begin()
    const add = () => s.actions.addEverywhere('p1', s.state.trades.p1[0], 'First fix', ['Pipes', 'Wires'])
    const before = Object.fromEntries((await list(s.db, 'projects/p1/works')).map(({ id, step, done, subs, subDone, contractorIds }) => [id, { step, done, subs: subs ?? {}, subDone: subDone ?? [], contractorIds }]))
    const items = add()
    expect(items).toHaveLength(3)
    await s.settle()
    const got = s.state.works.p1.filter((w) => w.step !== 'Second fix').map((w) => [w.unitId, w.contractorIds, w.done, subsOf(w).map((x) => [x.name, x.done])]).sort()
    expect(got).toEqual([
      ['u1', ['c1'], false, [['Pipes', false], ['Wires', false]]],
      ['u2', [], false, [['Pipes', false], ['Wires', false]]],
      ['u3', ['c1'], false, [['Pipes', true], ['Wires', false]]],
    ])
    expect(add).toThrow('already there')
    expect(s.actions.undoEverywhere('p1', 'First fix', items, true)).toEqual({ undone: 3, kept: 0, open: 0 })
    await s.settle()
    const after = Object.fromEntries((await list(s.db, 'projects/p1/works')).map(({ id, step, done, subs, subDone, contractorIds }) => [id, { step, done, subs: subs ?? {}, subDone: subDone ?? [], contractorIds }]))
    expect(after).toEqual(before)
  })
  test('everywhere works in a large project', async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      const batch = writeBatch(ctx.firestore())
      for (let i = 0; i < 460; i++) batch.set(doc(ctx.firestore(), 'projects/p1/works/x' + i), { unitId: 'x' + i, tradeId: 't1', step: '', order: 0, contractorIds: [], done: false, start: null, deadline: null, postponed: 0, note: '' })
      await batch.commit()
    })
    const s = await begin()
    const items = s.actions.addEverywhere('p1', s.state.trades.p1[0], 'First fix', ['Pipes'])
    expect(items).toHaveLength(461)
    await s.settle()
    expect(s.state.works.p1.every((w) => w.step === 'First fix' && subsOf(w).length === 1)).toBe(true)
    s.actions.undoEverywhere('p1', 'First fix', items, true)
    await s.settle()
    expect(s.state.works.p1.every((w) => w.step === '' && !w.subs)).toBe(true)
  }, 20_000)
  test('undo keeps what was worked on, and finishes again what it had reopened', async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      const put = (id, more) => setDoc(doc(ctx.firestore(), 'projects/p1/works/' + id), { unitId: id, tradeId: 't1', step: '', order: 0, contractorIds: [], done: true, start: null, deadline: null, postponed: 0, note: '', ...more })
      await put('u2')
      await put('u3', { step: 'First fix' })
    })
    const s = await begin()
    const items = s.actions.addEverywhere('p1', s.state.trades.p1[0], 'First fix', ['Pipes', 'Wires'])
    await s.settle()
    expect(s.state.works.p1.some((w) => w.done)).toBe(false)
    await s.do((a, w) => a.setSubDone('p1', w, subsOf(w)[0], true))
    expect(s.actions.undoEverywhere('p1', 'First fix', items, true)).toEqual({ undone: 2, kept: 1, open: 0 })
    await s.settle()
    expect(names(s)).toEqual([['Pipes', true], ['Wires', false]])
    const at = (id) => s.state.works.p1.find((w) => w.id === id)
    expect(at('u2')).toMatchObject({ step: '', done: true })
    expect(at('u3')).toMatchObject({ step: 'First fix', done: true })
    expect(subsOf(at('u3'))).toEqual([])
  })
})

test('a manager gives a whole work to a new contractor; the finished step keeps its own', async () => {
  const s = await open()
  s.actions.addSteps('p1', s.unit, s.row(), ['First fix', 'Final fix'])
  await s.settle()
  s.actions.setDone('p1', s.state.works.p1.find((w) => w.step === 'First fix'), true)
  await s.settle()
  const id = s.actions.addContractor('Zed', ' Tiles ')
  s.actions.setWorkContractors('p1', s.row(), [id])
  await s.settle()
  expect(s.state.contractors.find((c) => c.id === id)).toMatchObject({ name: 'Zed', scope: 'Tiles' })
  expect(s.state.works.p1.find((w) => w.step === 'First fix').contractorIds).toEqual(['c1'])
  expect(s.state.works.p1.find((w) => w.step === 'Final fix').contractorIds).toEqual([id])
  expect((await getDoc(doc(s.db, s.commits.at(-1).checkPath))).data().text).toContain('Zed')
})
test('an admin gives the works a new order', async () => {
  const s = await open('admin', 'Admin')
  const inOrder = () => [...s.state.trades.p1].sort((a, b) => a.order - b.order).map((t) => t.id)
  s.actions.addWork('p1', s.state.units.p1[0], 'Second work')
  await s.settle()
  const next = inOrder().reverse()
  s.actions.orderTrades('p1', next)
  await s.settle()
  expect(next.length).toBeGreaterThan(1)
  expect(inOrder()).toEqual(next)
})
