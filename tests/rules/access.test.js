// @vitest-environment node
import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vitest'
import { assertFails, assertSucceeds } from '@firebase/rules-unit-testing'
import { collection, deleteDoc, doc, getDoc, getDocs, query, serverTimestamp, setDoc, updateDoc, where } from 'firebase/firestore'
import { RULES } from '../../src/logic/access.js'
import { REPORT_TEXTS } from '../../src/logic/report.js'
import { dbFor, people, seed, setRole, startEnv } from './env.js'

let env
beforeAll(async () => (env = await startEnv()))
beforeEach(() => seed(env))
afterAll(() => env.cleanup())

const me = people.manager
const as = (who) => dbFor(env, people[who])
const stamp = () => ({ updatedBy: me, updatedAt: serverTimestamp() })
const words = () => ({ by: me, name: 'Manager', text: 'ok', at: serverTimestamp() })
const blank = { unitId: 'u1', tradeId: 't1', step: '', order: 1, contractorIds: [], done: false, start: null, deadline: null, postponed: 0, note: '' }
const change = (db, p, fields) => updateDoc(doc(db, `projects/${p}/works/w1`), { ...fields, ...stamp() })
const subs = { a: { name: 'Pipes', order: 0 }, b: { name: 'Wires', order: 1 } }
const stored = (fields, p = 'p1') => env.withSecurityRulesDisabled((ctx) => updateDoc(doc(ctx.firestore(), `projects/${p}/works/w1`), fields))
/** Makes w1 a step first. */
const onStep = (act, more) => async (db, p = 'p1') => { await stored({ step: 'First fix', ...more }, p); return act(db, p) }
const invoice = { code: 'B-2', name: 'Paint', head: false, prep: false, sub: false, appr: false, addedOn: '2026-12-20' }
const irSubs = { s: { name: 'IR Submit', order: 0 }, v: { name: ' ir  Approved', order: 1 }, x: { name: 'Pipes', order: 2 } }
const vo = { text: 'Move the door', site: false, sd: false, qs: false, approved: false, addedOn: '2026-12-20' }
const project = { name: 'New', description: '', createdBy: me, people: [me] }

const reportQuery = (db, p, [from, to]) => query(collection(db, 'log'), where('projectId', '==', p), where('text', '>=', from), where('text', '<', to), where('at', '>=', new Date(2020, 0, 1)))

// one real thing that each rule allows; `also`: the rule it needs
const ROWS = [
  ['seeContractors', 'list contractors', (db) => getDocs(collection(db, 'contractors'))],
  ['seeComments', 'list comments', (db, p) => getDocs(collection(db, `projects/${p}/comments`))],
  ['chat', 'read', (db) => getDocs(collection(db, 'chat'))],
  ['chat', 'write', (db) => setDoc(doc(db, 'chat/h2'), words())],
  ['history', 'read all', (db) => getDocs(collection(db, 'log'))],
  ...REPORT_TEXTS.map((range) => ['report', `read “${range[0]}”`, (db, p) => getDocs(reportQuery(db, p, range))]),
  ['tick', 'tick', (db, p) => change(db, p, { done: true })],
  ['comment', 'comment', (db, p) => setDoc(doc(db, `projects/${p}/comments/m2`), { unitId: 'u1', tradeId: null, ...words() })],
  ['works', 'add a work', (db, p) => setDoc(doc(db, `projects/${p}/works/w2`), { ...blank, ...stamp() })],
  ['steps', 'split a work', (db, p) => change(db, p, { step: 'First fix', done: false })],
  ['steps', 'add a step', (db, p) => setDoc(doc(db, `projects/${p}/works/w2`), { ...blank, step: 'Second fix', ...stamp() })],
  ['subSteps', 'add sub-steps', onStep((db, p) => change(db, p, { subs, done: false }))],
  ['subSteps', 'remove one', onStep((db, p) => change(db, p, { subs: { a: subs.a }, subDone: ['a'], done: true }), { subs, subDone: ['a', 'b'] })],
  ['tick', 'tick a sub-step', onStep((db, p) => change(db, p, { subDone: ['a'] }), { subs })],
  ['irSubmit', 'tick IR Submit', onStep((db, p) => change(db, p, { subDone: ['s'] }), { subs: irSubs })],
  ['irApprove', 'tick IR Approve', onStep((db, p) => change(db, p, { subDone: ['v'] }), { subs: irSubs })],
  ['irApprove', 'take IR Approve back', onStep((db, p) => change(db, p, { subDone: ['s'] }), { subs: irSubs, subDone: ['s', 'v'] })],
  ['works', 'delete a work', (db, p) => deleteDoc(doc(db, `projects/${p}/works/w1`))],
  ['works', 'add a category', (db, p) => setDoc(doc(db, `projects/${p}/trades/t2`), { name: 'Painting', weight: 1, order: 1 })],
  ['works', 'rename a category', (db, p) => updateDoc(doc(db, `projects/${p}/trades/t1`), { name: 'Plaster' })],
  ['assign', 'assign', (db, p) => change(db, p, { contractorIds: [] })],
  ['contractorList', 'add a contractor', (db) => setDoc(doc(db, 'contractors/c2'), { name: 'Bob' })],
  ['contractorList', 'rename a contractor', (db) => updateDoc(doc(db, 'contractors/c1'), { name: 'Anna' })],
  ['dates', 'set a deadline', (db, p) => change(db, p, { deadline: '2027-01-01', postponed: 1 })],
  ['weights', 'set a weight', (db, p) => updateDoc(doc(db, `projects/${p}/trades/t1`), { weight: 4 })],
  ['details', 'rename the project', (db, p) => updateDoc(doc(db, 'projects', p), { name: 'Uno' })],
  ['details', 'change a photo', (db, p) => setDoc(doc(db, `projects/${p}/images/photo1`), { data: 'data:image/jpeg;base64,eQ==' })],
  ['details', 'change the team', (db, p) => updateDoc(doc(db, `projects/${p}/units/u1`), { pm: ['Z'] })],
  ['irSubmit', 'mark the IR submitted', (db, p) => change(db, p, { irSubmitted: true })],
  ['irApprove', 'mark the IR approved', (db, p) => change(db, p, { irSubmitted: true, irApproved: true })],
  ['seeInvoices', 'list invoices', (db, p) => getDocs(collection(db, `projects/${p}/invoices`))],
  ['invoices', 'add an invoice', (db, p) => setDoc(doc(db, `projects/${p}/invoices/i2`), { ...invoice, ...stamp() })],
  ['invoices', 'change an invoice', (db, p) => updateDoc(doc(db, `projects/${p}/invoices/i1`), { name: 'Grey cement', ...stamp() })],
  ['invoices', 'tick a stage of an old invoice', (db, p) => updateDoc(doc(db, `projects/${p}/invoices/i1`), { head: true, prep: true, sub: false, appr: false, ...stamp() })],
  ['invoices', 'remove an invoice', (db, p) => deleteDoc(doc(db, `projects/${p}/invoices/i1`))],
  ['seeVo', 'list VO', (db, p) => getDocs(collection(db, `projects/${p}/vo`))],
  ['vo', 'add a VO', (db, p) => setDoc(doc(db, `projects/${p}/vo/v2`), { ...vo, ...stamp() })],
  ['vo', 'add a VO with its number', (db, p) => setDoc(doc(db, `projects/${p}/vo/v2`), { ...vo, no: 2, ...stamp() })],
  ['vo', 'tick a VO', (db, p) => updateDoc(doc(db, `projects/${p}/vo/v1`), { qs: true, ...stamp() })],
  ['vo', 'tick the boxes under a check of a VO', (db, p) => updateDoc(doc(db, `projects/${p}/vo/v1`), { sdSite: true, sdSiteOn: '2026-12-21', qsSite: true, qsSiteOn: '2026-12-21', sdSub: true, sdSubOn: '2026-12-21', sd: false, sub: true, subOn: '2026-12-21', ...stamp() })],
  ['vo', 'change the text of a VO', (db, p) => updateDoc(doc(db, `projects/${p}/vo/v1`), { text: 'تعديل', ...stamp() })],
  ['vo', 'remove a VO', (db, p) => deleteDoc(doc(db, `projects/${p}/vo/v1`))],
  ['addProjects', 'create a project', (db) => setDoc(doc(db, 'projects/p3'), project)],
  ['deleteProjects', 'delete someone’s comment', (db, p) => deleteDoc(doc(db, `projects/${p}/comments/m1`))],
  ['deleteProjects', 'delete the plan', (db, p) => deleteDoc(doc(db, `projects/${p}/images/plan`))],
  ['deleteProjects', 'delete the project', (db, p) => deleteDoc(doc(db, 'projects', p))],
].map(([key, what, act]) => ({ key, what, act, rule: RULES.find((r) => r.key === key) }))
const only = ({ key, rule }, more) => ({ ...Object.fromEntries((rule.needs ?? []).map((n) => [n, true])), [key]: true, ...more })
const all = Object.fromEntries(RULES.map((r) => [r.key, true]))

test('every rule is tried', () => expect(new Set(ROWS.map((r) => r.key))).toEqual(new Set(RULES.map((r) => r.key).filter((k) => k !== 'allProjects'))))

describe.each(ROWS)('$key: $what', (row) => {
  // deleting a work is also part of deleting a project
  const others = ['delete a work', 'remove an invoice', 'remove a VO'].includes(row.what) ? { ...all, deleteProjects: false } : all
  test('on', async () => {
    await setRole(env, 'manager', only(row))
    await assertSucceeds(row.act(as('manager'), 'p1'))
  })
  test('off, with every other rule on', async () => {
    await setRole(env, 'manager', { ...others, [row.key]: false, ...(row.key === 'report' && { history: false }) }) // the whole history has those entries too
    await assertFails(row.act(as('manager'), 'p1'))
  })
  if (!row.rule.project) return
  test('refused on a project they are not on', async () => {
    await setRole(env, 'manager', only(row))
    await assertFails(row.act(as('manager'), 'p2'))
  })
  test('allowed there when the role covers every project', async () => {
    await setRole(env, 'manager', only(row, { allProjects: true }))
    await assertSucceeds(row.act(as('manager'), 'p2'))
  })
})
test.each(RULES.flatMap((r) => (r.needs ?? []).map((n) => [r.key, n])))('%s does nothing without %s', async (key, needs) => {
  await setRole(env, 'manager', { ...all, works: false, steps: false, ...(['invoices', 'vo'].includes(key) && { deleteProjects: false }), [needs]: false })
  for (const row of ROWS.filter((r) => r.key === key)) await assertFails(row.act(as('manager'), 'p1'))
})

const PARTS = ['images', 'units', 'trades', 'works', 'comments', 'invoices', 'vo']
test('only assigned projects can be read', async () => {
  await setRole(env, 'manager', { ...all, allProjects: false })
  const db = as('manager')
  const mine = await assertSucceeds(getDocs(query(collection(db, 'projects'), where('people', 'array-contains', me))))
  expect(mine.docs.map((d) => d.id)).toEqual(['p1'])
  await assertFails(getDocs(collection(db, 'projects')))
  await assertFails(getDoc(doc(db, 'projects/p2')))
  expect((await assertSucceeds(getDoc(doc(db, 'projects/none')))).exists()).toBe(false)
  for (const part of PARTS) await assertFails(getDocs(collection(db, 'projects/p2', part)))
})
test('a role for every project reads them all', async () => {
  await setRole(env, 'manager', { allProjects: true, seeComments: true, seeInvoices: true, seeVo: true })
  const db = as('manager')
  expect((await assertSucceeds(getDocs(collection(db, 'projects')))).size).toBe(2)
  for (const part of PARTS) await assertSucceeds(getDocs(collection(db, 'projects/p2', part)))
})
describe('one rule cannot do another’s job', () => {
  test.each([
    ['tick', 'move the deadline', (db) => change(db, 'p1', { done: true, deadline: '2027-01-01' })],
    ['irSubmit', 'mark the IR and move the deadline', (db) => change(db, 'p1', { irSubmitted: true, deadline: '2027-01-01' })],
    ['irApprove', 'write something else than yes or no in the IR', (db) => change(db, 'p1', { irSubmitted: 'maybe' })],
    ['irApprove', 'approve an IR that is not submitted', (db) => change(db, 'p1', { irApproved: true })],
    ['works', 'add a work with an approved IR', (db) => setDoc(doc(db, 'projects/p1/works/w2'), { ...blank, irApproved: true, ...stamp() })],
    ['invoices', 'use an unknown status', (db) => updateDoc(doc(db, 'projects/p1/invoices/i1'), { status: 'paid', ...stamp() })],
    ['invoices', 'leave the code empty', (db) => setDoc(doc(db, 'projects/p1/invoices/i2'), { ...invoice, code: '', ...stamp() })],
    ['invoices', 'write a very long name', (db) => setDoc(doc(db, 'projects/p1/invoices/i2'), { ...invoice, name: 'x'.repeat(201), ...stamp() })],
    ['invoices', 'store anything else', (db) => setDoc(doc(db, 'projects/p1/invoices/i2'), { ...invoice, amount: 5, ...stamp() })],
    ['invoices', 'sign as someone else', (db) => updateDoc(doc(db, 'projects/p1/invoices/i1'), { status: 'approved', updatedBy: people.admin, updatedAt: serverTimestamp() })],
    ['invoices', 'tick a stage with something else than yes or no', (db) => updateDoc(doc(db, 'projects/p1/invoices/i1'), { sub: 'yes', ...stamp() })],
    ['invoices', 'tick a stage on a day that is no date', (db) => updateDoc(doc(db, 'projects/p1/invoices/i1'), { sub: true, subOn: 'today', ...stamp() })],
    ['invoices', 'add an invoice without the day it was added', (db) => setDoc(doc(db, 'projects/p1/invoices/i2'), { code: 'B-2', name: 'Paint', head: false, ...stamp() })],
    ['invoices', 'add an invoice on a day that is no date', (db) => setDoc(doc(db, 'projects/p1/invoices/i2'), { ...invoice, addedOn: '20/12/2026', ...stamp() })],
    ['invoices', 'change the day an invoice was added', (db) => updateDoc(doc(db, 'projects/p1/invoices/i1'), { addedOn: '2026-01-01', ...stamp() })],
    ['vo', 'add a VO without text', (db) => setDoc(doc(db, 'projects/p1/vo/v2'), { ...vo, text: '', ...stamp() })],
    ['vo', 'add a VO with a check missing', (db) => { const { qs, ...rest } = vo; return setDoc(doc(db, 'projects/p1/vo/v2'), { ...rest, ...stamp() }) }],
    ['vo', 'add a VO without the day it was added', (db) => { const { addedOn, ...rest } = vo; return setDoc(doc(db, 'projects/p1/vo/v2'), { ...rest, ...stamp() }) }],
    ['vo', 'change the day a VO was added', (db) => updateDoc(doc(db, 'projects/p1/vo/v1'), { addedOn: '2026-12-02', ...stamp() })],
    ['vo', 'tick on a day that is no date', (db) => updateDoc(doc(db, 'projects/p1/vo/v1'), { qs: true, qsOn: 'today', ...stamp() })],
    ['vo', 'tick a box under a check with something else', (db) => updateDoc(doc(db, 'projects/p1/vo/v1'), { qsAppr: 'yes', ...stamp() })],
    ['vo', 'say it was sent to site with something else', (db) => updateDoc(doc(db, 'projects/p1/vo/v1'), { sdSite: 'yes', ...stamp() })],
    ['vo', 'say it was sent to site on a day that is no date', (db) => updateDoc(doc(db, 'projects/p1/vo/v1'), { qsSite: true, qsSiteOn: 'today', ...stamp() })],
    ['vo', 'tick a box under a check on a day that is no date', (db) => updateDoc(doc(db, 'projects/p1/vo/v1'), { sdSub: true, sdSubOn: 'today', ...stamp() })],
    ['vo', 'store a day for a box that does not exist', (db) => updateDoc(doc(db, 'projects/p1/vo/v1'), { xOn: '2026-12-21', ...stamp() })],
    ['vo', 'tick with something else than yes or no', (db) => updateDoc(doc(db, 'projects/p1/vo/v1'), { approved: 1, ...stamp() })],
    ['vo', 'change the number of a VO', (db) => updateDoc(doc(db, 'projects/p1/vo/v1'), { no: 7, ...stamp() })],
    ['vo', 'add a VO with a number that is none', (db) => setDoc(doc(db, 'projects/p1/vo/v2'), { ...vo, no: 'two', ...stamp() })],
    ['vo', 'store anything else', (db) => setDoc(doc(db, 'projects/p1/vo/v2'), { ...vo, amount: 5, ...stamp() })],
    ['vo', 'sign as someone else', (db) => updateDoc(doc(db, 'projects/p1/vo/v1'), { qs: true, updatedBy: people.admin, updatedAt: serverTimestamp() })],
    ['invoices', 'add a VO', (db) => setDoc(doc(db, 'projects/p1/vo/v2'), { ...vo, ...stamp() })],
    ['vo', 'add an invoice', (db) => setDoc(doc(db, 'projects/p1/invoices/i2'), { ...invoice, ...stamp() })],
    ['dates', 'set a start date that is no date', (db) => change(db, 'p1', { start: 'Monday' })],
    ['steps', 'add a work', (db) => setDoc(doc(db, 'projects/p1/works/w2'), { ...blank, ...stamp() })],
    ['steps', 'remove a work without steps', (db) => deleteDoc(doc(db, 'projects/p1/works/w1'))],
    ['steps', 'approve an IR', (db) => change(db, 'p1', { irSubmitted: true, irApproved: true })],
    ['tick', 'change sub-steps', onStep((db) => change(db, 'p1', { subs }))],
    ['subSteps', 'add sub-steps to a work without steps', (db) => change(db, 'p1', { subs })],
    ['subSteps', 'split a work', (db) => change(db, 'p1', { step: 'First fix', subs })],
    ['subSteps', 'add a step', (db) => setDoc(doc(db, 'projects/p1/works/w2'), { ...blank, step: 'x', subs, ...stamp() })],
    ['subSteps', 'rename a step', onStep((db) => change(db, 'p1', { step: 'x' }))],
    ['subSteps', 'tick a sub-step', onStep((db) => change(db, 'p1', { subDone: ['a'] }), { subs })],
    ['subSteps', 'take back the tick of a sub-step', onStep((db) => change(db, 'p1', { subDone: ['a'], done: false }), { subs, subDone: ['a', 'b'] })],
    ['subSteps', 'finish the step while one is open', onStep((db) => change(db, 'p1', { subs: { a: subs.a }, done: true }), { subs, subDone: ['b'] })],
    ['subSteps', 'add one under an approved IR', onStep((db) => change(db, 'p1', { subs }), { irSubmitted: true, irApproved: true })],
    ['tick', 'reopen a sub-step under an approved IR', onStep((db) => change(db, 'p1', { subDone: ['a'] }), { subs, subDone: ['a', 'b'], irSubmitted: true, irApproved: true })],
    ['irApprove', 'approve while a sub-step is open', onStep((db) => change(db, 'p1', { irSubmitted: true, irApproved: true }), { subs, subDone: ['a'] })],
    ['tick', 'tick another sub-step together with IR Approve', onStep((db) => change(db, 'p1', { subDone: ['x', 'v'] }), { subs: irSubs })],
    ['irApprove', 'finish the step with IR Approve', onStep((db) => change(db, 'p1', { subDone: ['v'], done: true }), { subs: irSubs })],
    ['irApprove', 'tick another sub-step', onStep((db) => change(db, 'p1', { subDone: ['x'] }), { subs: irSubs })],
    ['irApprove', 'tick without approving', (db) => change(db, 'p1', { done: true })],
    ['irApprove', 'approve and reopen', (db) => change(db, 'p1', { irSubmitted: true, irApproved: true, done: false, step: 'x' })],
    ['steps', 'tick', (db) => change(db, 'p1', { step: 'x', done: true })],
    ['works', 'add a finished work', (db) => setDoc(doc(db, 'projects/p1/works/w2'), { ...blank, done: true, ...stamp() })],
    ['works', 'add a work with a contractor', (db) => setDoc(doc(db, 'projects/p1/works/w2'), { ...blank, contractorIds: ['c1'], ...stamp() })],
    ['works', 'add a work with a date', (db) => setDoc(doc(db, 'projects/p1/works/w2'), { ...blank, deadline: '2027-01-01', ...stamp() })],
    ['works', 'add a category with a weight', (db) => setDoc(doc(db, 'projects/p1/trades/t2'), { name: 'P', weight: 5, order: 1 })],
    ['weights', 'rename a category', (db) => updateDoc(doc(db, 'projects/p1/trades/t1'), { name: 'x', weight: 2 })],
    ['details', 'choose people', (db) => updateDoc(doc(db, 'projects/p1'), { people: [me] })],
    ['details', 'change who created it', (db) => updateDoc(doc(db, 'projects/p1'), { createdBy: me })],
    ['assign', 'sign as someone else', (db) => updateDoc(doc(db, 'projects/p1/works/w1'), { contractorIds: [], updatedBy: people.admin, updatedAt: serverTimestamp() })],
  ])('%s: %s', async (key, _, act) => {
    await setRole(env, 'manager', only({ key, rule: RULES.find((r) => r.key === key) }))
    await assertFails(act(as('manager')))
  })
})
test('steps without sub-steps: no sub-step is added, not even with a new step', async () => {
  await setRole(env, 'manager', { steps: true, subSteps: false })
  const db = as('manager')
  await assertFails(setDoc(doc(db, 'projects/p1/works/w2'), { ...blank, step: 'x', subs, ...stamp() }))
  await assertFails(change(db, 'p1', { step: 'First fix', subs }))
  await assertFails(onStep((d) => change(d, 'p1', { subs }))(db))
})
test('nobody raises their own access, even with every rule on', async () => {
  await setRole(env, 'manager', { ...all, allProjects: false })
  const db = as('manager')
  await assertFails(updateDoc(doc(db, 'roles/manager'), { 'rules.allProjects': true }))
  await assertFails(setDoc(doc(db, 'roles/mine'), { name: 'Mine', order: 5, rules: all }))
  await assertFails(deleteDoc(doc(db, 'roles/supervisor')))
  await assertFails(updateDoc(doc(db, 'members', me), { role: 'admin' }))
  await assertFails(updateDoc(doc(db, 'projects/p2'), { people: [me] }))
})
test('an admin manages every role except their own', async () => {
  const db = as('admin')
  await assertSucceeds(setDoc(doc(db, 'roles/client'), { name: 'Client', order: 4, rules: {} }))
  await assertSucceeds(updateDoc(doc(db, 'roles/client'), { 'rules.chat': true }))
  await assertSucceeds(deleteDoc(doc(db, 'roles/client')))
  await assertFails(updateDoc(doc(db, 'roles/admin'), { name: 'x' }))
  await assertFails(deleteDoc(doc(db, 'roles/admin')))
})
test('a role that does not exist gives nothing', async () => {
  await env.withSecurityRulesDisabled((ctx) => updateDoc(doc(ctx.firestore(), 'members', me), { role: 'gone' }))
  const db = as('manager')
  for (const row of ROWS) expect([row.key, row.what, await row.act(db, 'p1').then(() => 'allowed', (e) => e.code)]).toEqual([row.key, row.what, 'permission-denied'])
  await assertFails(getDoc(doc(db, 'projects/p1')))
  await assertSucceeds(getDoc(doc(db, 'members', me)))
  await assertSucceeds(getDocs(collection(db, 'roles')))
  await assertSucceeds(getDoc(doc(db, 'log/l1')))
})
test('a new project names its creator and nobody else', async () => {
  await setRole(env, 'manager', { addProjects: true })
  const db = as('manager')
  await assertFails(setDoc(doc(db, 'projects/p3'), { ...project, createdBy: people.admin }))
  await assertFails(setDoc(doc(db, 'projects/p3'), { ...project, people: [me, people.supervisor] }))
  await assertFails(setDoc(doc(db, 'projects/p3'), { ...project, people: [] }))
})
test('someone switched off, or without a role, sees nothing even when listed on the project', async () => {
  const nothing = async (db) => {
    await assertFails(getDoc(doc(db, 'projects/p1')))
    await assertFails(getDoc(doc(db, 'projects/none')))
    await assertFails(getDocs(query(collection(db, 'projects'), where('people', 'array-contains', people.off))))
    for (const part of PARTS) await assertFails(getDocs(collection(db, 'projects/p1', part)))
    await assertFails(getDocs(collection(db, 'roles')))
  }
  await nothing(as('off'))
  await env.withSecurityRulesDisabled((ctx) => updateDoc(doc(ctx.firestore(), 'members', people.off), { active: true, role: null }))
  await nothing(as('off'))
})
test('only admins see or change calendar addresses', async () => {
  await setRole(env, 'manager', all)
  const tries = (db) => [() => getDoc(doc(db, 'gmails/c1')), () => getDocs(collection(db, 'gmails')), () => setDoc(doc(db, 'gmails/c2'), { kind: 'contractor', gmail: 'b@gmail.example' }), () => deleteDoc(doc(db, 'gmails/c1'))]
  for (const t of tries(as('manager'))) await assertFails(t())
  for (const t of tries(as('off'))) await assertFails(t())
  for (const t of tries(as('admin'))) await assertSucceeds(t())
})
describe('steps', () => {
  test('a ticked step can be renamed and keeps its tick; it can be removed', async () => {
    await stored({ step: 'First fix', done: true })
    await setRole(env, 'manager', { steps: true })
    await assertSucceeds(change(as('manager'), 'p1', { step: 'Fix one' }))
    await assertSucceeds(deleteDoc(doc(as('manager'), 'projects/p1/works/w1')))
  })
  test.each([[{ works: true }, true], [{ works: true, steps: false }, false], [{}, false]])('a role with %o may change steps: %s', async (rules, may) => {
    await setRole(env, 'manager', rules)
    await (may ? assertSucceeds : assertFails)(change(as('manager'), 'p1', { step: 'First fix' }))
  })
  test.each([[{ works: true }, true], [{ steps: true }, true], [{ steps: true, subSteps: false }, false], [{ works: true, steps: false }, false]])('a role with %o may change sub-steps: %s', async (rules, may) => {
    await stored({ step: 'First fix' })
    await setRole(env, 'manager', rules)
    await (may ? assertSucceeds : assertFails)(change(as('manager'), 'p1', { subs }))
  })
  test('approving ticks the step, taking it back reopens it, without the right to tick', async () => {
    await setRole(env, 'manager', { irSubmit: true, irApprove: true })
    const db = as('manager')
    await assertSucceeds(change(db, 'p1', { irSubmitted: true, irApproved: true, done: true }))
    await assertFails(change(db, 'p1', { done: false }))
    await assertSucceeds(change(db, 'p1', { irApproved: false, done: false }))
    await assertFails(change(db, 'p1', { irSubmitted: false, done: true }))
  })
})
test('an approved IR can be taken back only by someone who may approve', async () => {
  await env.withSecurityRulesDisabled((ctx) => updateDoc(doc(ctx.firestore(), 'projects/p1/works/w1'), { irSubmitted: true, irApproved: true }))
  await setRole(env, 'manager', { irSubmit: true })
  await assertFails(change(as('manager'), 'p1', { irSubmitted: false }))
  await assertFails(change(as('manager'), 'p1', { irSubmitted: false, irApproved: false }))
  await setRole(env, 'manager', { irSubmit: true, irApprove: true })
  await assertSucceeds(change(as('manager'), 'p1', { irSubmitted: false, irApproved: false }))
})

describe('the report alone', () => {
  const put = (id, text, projectId = 'p1') => env.withSecurityRulesDisabled((ctx) => setDoc(doc(ctx.firestore(), 'log', id), { by: people.admin, name: 'Admin', at: new Date(2026, 11, 20), text, projectId }))
  beforeEach(() => setRole(env, 'manager', { report: true }))
  test('gives the entries it needs', async () => {
    await put('r1', 'marked done: Plastering · 1A'); await put('r2', 'commented on 1A: secret'); await put('r3', 'marked done: Plastering · 1A', 'p2')
    expect((await assertSucceeds(getDocs(reportQuery(as('manager'), 'p1', REPORT_TEXTS[2])))).docs.map((d) => d.id)).toEqual(['r1'])
  })
  test('nothing else of the history', async () => {
    const log = collection(as('manager'), 'log'), of = where('projectId', '==', 'p1')
    await put('r2', 'commented on 1A: secret')
    await assertFails(getDocs(log))
    await assertFails(getDocs(query(log, of)))
    await assertFails(getDocs(query(log, of, where('text', '>=', 'c'), where('text', '<', 'e'))))
    await assertFails(getDocs(query(log, of, where('text', '>=', 'marked done'))))
    await assertFails(getDocs(query(log, where('text', '>=', 'marked done'), where('text', '<', 'marked donf'))))
    await assertFails(getDoc(doc(as('manager'), 'log/r2')))
  })
  test('nothing of a project of others', () => assertFails(getDocs(reportQuery(as('manager'), 'p2', REPORT_TEXTS[2]))))
})
