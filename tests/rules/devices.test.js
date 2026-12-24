// @vitest-environment node
import { afterAll, beforeAll, beforeEach, test } from 'vitest'
import { assertFails, assertSucceeds } from '@firebase/rules-unit-testing'
import { collection, deleteDoc, doc, getDoc, getDocs, serverTimestamp, setDoc } from 'firebase/firestore'
import { dbFor, past, people, seed, startEnv } from './env.js'

let env
beforeAll(async () => (env = await startEnv()))
beforeEach(() => seed(env))
afterAll(() => env.cleanup())

const at = (who, token) => doc(dbFor(env, people[who], token), 'devices', 'd1')
const save = (who, more, token) => setDoc(at(who, token), { by: people[who], at: serverTimestamp(), ...more })

test('everyone with access saves and removes their own device', async () => {
  for (const who of ['admin', 'manager', 'supervisor']) {
    await assertSucceeds(save(who))
    await assertSucceeds(save(who))
    await assertSucceeds(deleteDoc(at(who)))
  }
  await assertSucceeds(deleteDoc(at('manager'))) // already gone
})
test('not in the name of someone else, with a false time, or with anything more', async () => {
  await assertFails(save('manager', { by: people.admin }))
  await assertFails(save('manager', { at: past }))
  await assertFails(save('manager', { text: 'x' }))
})
test('not without access', async () => {
  await assertFails(save('off'))
  await assertFails(save('manager', {}, { uid: 'someone-else' }))
  await assertFails(setDoc(doc(env.unauthenticatedContext().firestore(), 'devices/d1'), { by: 'x', at: serverTimestamp() }))
})
test('the next person on a device takes it over; nobody removes that of another', async () => {
  await assertSucceeds(save('manager'))
  await assertFails(deleteDoc(at('supervisor')))
  await assertFails(deleteDoc(at('admin')))
  await assertSucceeds(save('supervisor'))
})
test('nobody reads them: an address is enough to take a device over', async () => {
  await save('manager')
  for (const who of ['manager', 'admin']) {
    await assertFails(getDoc(at(who)))
    await assertFails(getDocs(collection(dbFor(env, people[who]), 'devices')))
  }
})
