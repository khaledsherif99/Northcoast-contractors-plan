// @vitest-environment node
import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vitest'
import { assertFails, assertSucceeds } from '@firebase/rules-unit-testing'
import {
  collection, deleteDoc, doc, getDoc, getDocs, query, serverTimestamp, setDoc, updateDoc, where,
} from 'firebase/firestore'
import { dbFor, past, people, seed, startEnv } from './env.js'

let env
beforeAll(async () => (env = await startEnv()))
beforeEach(() => seed(env))
afterAll(() => env.cleanup())

const as = (who) => dbFor(env, people[who] ?? who)
const everyone = ['admin', 'manager', 'otherManager', 'supervisor', 'otherSupervisor']
const names = { admin: 'Admin', manager: 'Manager', otherManager: 'Other', supervisor: 'Super', otherSupervisor: 'Super2' }

// runs one write as each person and expects exactly the listed ones to succeed
const onlyFor = (title, allowed, write) =>
  describe(title, () => {
    test.each(everyone)('%s', (who) => (allowed.includes(who) ? assertSucceeds : assertFails)(write(as(who), who)))
  })

describe('who gets in at all', () => {
  const read = (db) => getDoc(doc(db, 'projects/p1'))
  test('signed out is refused', () => assertFails(read(env.unauthenticatedContext().firestore())))
  test('someone else who registers a known email is refused, even for the entry itself', async () => {
    const impostor = dbFor(env, people.admin, { uid: 'someone-else' })
    await assertFails(read(impostor))
    await assertFails(getDoc(doc(impostor, 'members', people.admin)))
  })
  test('an entry without an account ID lets nobody in', async () => {
    await env.withSecurityRulesDisabled((ctx) => setDoc(doc(ctx.firestore(), 'members/old@example.com'), { name: 'Old', role: 'admin', active: true }))
    await assertFails(read(dbFor(env, 'old@example.com')))
  })
  test('no member entry is refused', () => assertFails(read(as('stranger@example.com'))))
  test('switched off is refused', () => assertFails(read(as('off'))))
  test('capitals in the email do not matter', () => assertSucceeds(read(dbFor(env, 'Admin@Example.com', { uid: 'uid-' + people.admin }))))
  test.each(['admin', 'manager', 'supervisor'])('%s can read every part of their project', async (who) => {
    const db = as(who)
    for (const part of ['images', 'units', 'trades', 'works', 'comments']) await assertSucceeds(getDocs(collection(db, 'projects/p1', part)))
    await assertSucceeds(getDocs(collection(db, 'contractors')))
    await assertSucceeds(getDocs(collection(db, 'chat')))
  })
})

describe('members', () => {
  test('anyone confirmed can read only their own entry', async () => {
    await assertSucceeds(getDoc(doc(as('supervisor'), 'members', people.supervisor)))
    await assertSucceeds(getDoc(doc(as('off'), 'members', people.off)))
    await assertSucceeds(getDoc(doc(as('stranger@example.com'), 'members/stranger@example.com')))
    await assertFails(getDoc(doc(as('supervisor'), 'members', people.admin)))
    await assertFails(getDocs(collection(as('manager'), 'members')))
    await assertSucceeds(getDocs(collection(as('admin'), 'members')))
  })
  onlyFor('add a person', ['admin'], (db) => setDoc(doc(db, 'members/new@example.com'), { name: 'New', role: 'supervisor', active: true }))
  onlyFor('make yourself admin', [], (db, who) => updateDoc(doc(db, 'members', people[who]), { role: 'admin', name: 'x' }))
  test('an admin cannot switch off or delete themselves', async () => {
    await assertFails(updateDoc(doc(as('admin'), 'members', people.admin), { active: false }))
    await assertFails(deleteDoc(doc(as('admin'), 'members', people.admin)))
    await assertSucceeds(updateDoc(doc(as('admin'), 'members', people.manager), { active: false }))
  })
})

onlyFor('add a contractor', ['admin', 'manager', 'otherManager'], (db) => setDoc(doc(db, 'contractors/c2'), { name: 'Bob' }))
onlyFor('rename a contractor', ['admin', 'manager', 'otherManager'], (db) => updateDoc(doc(db, 'contractors/c1'), { name: 'Anna' }))
onlyFor('delete a contractor', [], (db) => deleteDoc(doc(db, 'contractors/c1')))

onlyFor('create a project', ['admin'], (db, who) => setDoc(doc(db, 'projects/p3'), { name: 'Two', createdBy: people[who], people: [people[who]] }))
onlyFor('delete a project', ['admin'], (db) => deleteDoc(doc(db, 'projects/p1')))
onlyFor('rename a project', ['admin', 'manager'], (db) => updateDoc(doc(db, 'projects/p1'), { name: 'Uno' }))
onlyFor('choose who is on a project', ['admin'], (db, who) => updateDoc(doc(db, 'projects/p1'), { people: [people[who]] }))

onlyFor('change a photo', ['admin', 'manager'], (db) => setDoc(doc(db, 'projects/p1/images/photo1'), { data: 'data:image/jpeg;base64,eQ==' }))
onlyFor('change a unit', ['admin', 'manager'], (db) => updateDoc(doc(db, 'projects/p1/units/u1'), { pm: ['Z'] }))
onlyFor('change a weight', ['admin', 'manager'], (db) => updateDoc(doc(db, 'projects/p1/trades/t1'), { weight: 4 }))

const tick = (db, who, more) =>
  updateDoc(doc(db, 'projects/p1/works/w1'), { done: true, updatedBy: people[who], updatedAt: serverTimestamp(), ...more })
onlyFor('tick a work', ['admin', 'manager', 'supervisor'], (db, who) => tick(db, who))
// the app never does two jobs in one change, so each rule can stand alone
onlyFor('tick and change the deadline', ['admin'], (db, who) => tick(db, who, { deadline: '2027-01-01' }))
onlyFor('delete a work', ['admin', 'manager'], (db) => deleteDoc(doc(db, 'projects/p1/works/w1')))
test('a tick cannot be signed with another name', () =>
  assertFails(tick(as('supervisor'), 'supervisor', { updatedBy: people.manager })))

test('a person switched from manager to supervisor loses editing even if still listed', async () => {
  await updateDoc(doc(as('admin'), 'members', people.manager), { role: 'supervisor' })
  await assertFails(updateDoc(doc(as('manager'), 'projects/p1/units/u1'), { pm: [] }))
})

const comment = (who, more) => ({ unitId: 'u1', tradeId: 't1', by: people[who], name: names[who], text: 'ok', at: serverTimestamp(), ...more })
onlyFor('comment', ['admin', 'manager', 'supervisor'], (db, who) => setDoc(doc(db, 'projects/p1/comments/m2'), comment(who)))
onlyFor('delete a supervisor’s comment', ['admin', 'supervisor'], (db) => deleteDoc(doc(db, 'projects/p1/comments/m1')))
onlyFor('edit a comment', [], (db) => updateDoc(doc(db, 'projects/p1/comments/m1'), { text: 'changed' }))

const message = (who, more) => ({ by: people[who], name: names[who], text: 'ok', at: serverTimestamp(), ...more })
onlyFor('send a chat message', everyone, (db, who) => setDoc(doc(db, 'chat/h2'), message(who)))
onlyFor('delete a manager’s message', ['admin', 'manager'], (db) => deleteDoc(doc(db, 'chat/h1')))

describe('nobody can write as someone else', () => {
  const tries = { by: people.manager, name: 'Manager', at: past, text: 'x'.repeat(501) }
  test.each(Object.keys(tries))('wrong %s', async (field) => {
    const db = as('supervisor')
    const more = { [field]: tries[field] }
    await assertFails(setDoc(doc(db, 'projects/p1/comments/m2'), comment('supervisor', more)))
    await assertFails(setDoc(doc(db, 'chat/h2'), message('supervisor', more)))
    await assertFails(setDoc(doc(db, 'log/l2'), message('supervisor', { projectId: null, ...more })))
  })
  test('an empty message is refused', () => assertFails(setDoc(doc(as('supervisor'), 'chat/h2'), message('supervisor', { text: '' }))))
})

describe('history', () => {
  const entry = (who) => message(who, { projectId: 'p1' })
  onlyFor('add an entry about a project', ['admin', 'manager', 'supervisor'], (db, who) => setDoc(doc(db, 'log/l2'), entry(who)))
  onlyFor('add an entry about none', everyone, (db, who) => setDoc(doc(db, 'log/l2'), message(who, { projectId: null })))
  onlyFor('change an entry', [], (db) => updateDoc(doc(db, 'log/l1'), { text: 'other' }))
  onlyFor('delete an entry', [], (db) => deleteDoc(doc(db, 'log/l1')))
  onlyFor('read all of it', ['admin'], (db) => getDocs(collection(db, 'log')))
  onlyFor('read your own', everyone, (db, who) => getDocs(query(collection(db, 'log'), where('by', '==', people[who]))))
  onlyFor('read a manager’s entry', ['admin', 'manager'], (db) => getDoc(doc(db, 'log/l1')))
  onlyFor('ask whether a missing entry exists', everyone, (db) => getDoc(doc(db, 'log/nope')))
})

test('an admin can restore other people’s words with their original time', async () => {
  const db = as('admin')
  const old = { by: people.manager, name: 'Manager', text: 'old', at: past }
  await assertSucceeds(setDoc(doc(db, 'projects/p1/comments/old'), { unitId: 'u1', tradeId: null, ...old }))
  await assertSucceeds(setDoc(doc(db, 'chat/old'), old))
  await assertSucceeds(setDoc(doc(db, 'log/old'), { projectId: null, ...old }))
  expect((await getDoc(doc(db, 'log/old'))).data().at.toMillis()).toBe(past.toMillis())
})
