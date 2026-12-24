// @vitest-environment node
import { afterAll, beforeAll, beforeEach, describe, test } from 'vitest'
import { assertFails, assertSucceeds } from '@firebase/rules-unit-testing'
import { deleteDoc, doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore'
import { dbFor, past, people, seed, startEnv } from './env.js'

let env
beforeAll(async () => (env = await startEnv()))
beforeEach(() => seed(env))
afterAll(() => env.cleanup())

const as = (who) => dbFor(env, people[who])
const W = 'projects/p1/works/w1'
const change = (who, fields) => updateDoc(doc(as(who), W), { ...fields, updatedBy: people[who], updatedAt: serverTimestamp(), ...(fields.updatedAt && { updatedAt: fields.updatedAt }) })
const put = (path, data) => setDoc(doc(as('manager'), path), data)
const edit = (path, data) => updateDoc(doc(as('manager'), path), data)
const words = (more) => ({ by: people.supervisor, name: 'Super', text: 'ok', at: serverTimestamp(), ...more })

describe('what the screens cannot draw is refused', () => {
  test.each([
    ['contractors null', { contractorIds: null }], ['contractors text', { contractorIds: 'c1' }], ['step as a number', { step: 5 }], ['order as text', { order: 'x' }],
    ['postponed as text', { deadline: '2027-01-01', postponed: 'x' }], ['done as text', { done: 'yes' }], ['a false time', { deadline: '2027-01-01', updatedAt: past }],
  ])('work: %s', (_, fields) => assertFails(change('manager', fields)))
  test.each([
    ['unit without a place', 'projects/p1/units/u1', { rect: null }], ['unit moved', 'projects/p1/units/u1', { rect: { x: 1, y: 1, w: 9, h: 9 } }], ['team as text', 'projects/p1/units/u1', { pm: 'Z' }],
    ['project without a name', 'projects/p1', { name: null }], ['plan of no width', 'projects/p1', { planWidth: 0 }],
    ['work name as a number', 'projects/p1/trades/t1', { name: 5 }], ['weight below 0', 'projects/p1/trades/t1', { weight: -1 }],
    ['contractor without a name', 'contractors/c1', { name: '' }], ['contractor deleted by a manager', 'contractors/c1', { deleted: true }],
  ])('%s', (_, path, data) => assertFails(edit(path, data)))
  test('an empty contractor', () => assertFails(put('contractors/c2', {})))
  test('a picture from another address', () => assertFails(put('projects/p1/images/plan', { data: 'https://example.com/a.png' })))
  test('a scope of work is fine', () => assertSucceeds(edit('contractors/c1', { scope: 'Tiles' })))
})

describe('an approved inspection', () => {
  beforeEach(() => env.withSecurityRulesDisabled((c) => updateDoc(doc(c.firestore(), W), { step: 'First fix', irSubmitted: true, irApproved: true, done: true })))
  test('is not unticked', async () => { for (const who of ['supervisor', 'manager']) await assertFails(change(who, { done: false })) })
  test('is not deleted or emptied', async () => {
    await assertFails(deleteDoc(doc(as('manager'), W)))
    await assertFails(change('manager', { step: '', done: false, irSubmitted: false, irApproved: false }))
  })
  test('can be renamed', () => assertSucceeds(change('manager', { step: 'Fix one' })))
  test('opens again once the approval is taken back', async () => {
    await assertSucceeds(change('manager', { irApproved: false, done: false }))
    await assertSucceeds(change('supervisor', { done: true }))
    await assertSucceeds(deleteDoc(doc(as('manager'), W)))
  })
})

describe('words carry nothing hidden', () => {
  test('chat, comment and history', async () => {
    const db = as('supervisor')
    await assertFails(setDoc(doc(db, 'chat/x'), words({ junk: 'x' })))
    await assertFails(setDoc(doc(db, 'projects/p1/comments/x'), words({ unitId: 'u1', tradeId: null, junk: 'x' })))
    await assertFails(setDoc(doc(db, 'log/x'), words({ projectId: null, junk: 'x' })))
  })
  test('no history about a project of others', () => assertFails(setDoc(doc(as('supervisor'), 'log/x'), words({ projectId: 'p2' }))))
})
