// @vitest-environment node
import { afterAll, beforeAll, beforeEach, expect, test, vi } from 'vitest'
import { deleteDoc, doc, getDoc, setDoc, writeBatch } from 'firebase/firestore'
import { exportAll, restoreAll } from '../../src/data/backupIo.js'
import { checkBackup } from '../../src/logic/backup.js'
import { dbFor, past, people, seed, startEnv } from './env.js'

vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 }) // 1,200 documents through the emulator
const work = { unitId: 'u1', tradeId: 't1', step: '', contractorIds: [], done: false, start: null, deadline: null, postponed: 0, note: '' }
let env
beforeAll(async () => (env = await startEnv()))
beforeEach(async () => {
  await seed(env)
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore()
    for (let from = 0; from < 1200; from += 400) {
      const batch = writeBatch(db)
      for (let i = from; i < from + 400; i++) batch.set(doc(db, 'projects/p1/works/x' + i), { ...work, order: i, updatedAt: past })
      await batch.commit()
    }
  })
})
afterAll(() => env.cleanup())

const admin = () => dbFor(env, people.admin)
const sorted = (backup) => [...backup.docs].sort((a, b) => (a.path < b.path ? -1 : 1))
const emptied = async () => {
  await env.clearFirestore()
  await env.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore(), 'members', people.admin), { uid: 'uid-' + people.admin, name: 'Admin', role: 'admin', active: true })
    await setDoc(doc(ctx.firestore(), 'roles/admin'), { name: 'Admin', order: 0, rules: {} }) // setup runs before an admin can restore
  })
}

test('restoring into an empty database gives everything back, with original authors and times', async () => {
  const backup = JSON.parse(JSON.stringify(await exportAll(admin())))
  expect(checkBackup(JSON.stringify(backup)).ok).toBe(true)
  expect(backup.docs.length).toBeGreaterThan(1200)
  for (const path of ['projects/p1/vo/v1', 'projects/p2/vo/v1', 'projects/p1/invoices/i1']) expect(backup.docs.map((d) => d.path)).toContain(path)
  await emptied()
  const steps = []
  const result = await restoreAll(admin(), backup, people.admin, (done, all) => steps.push([done, all]))
  expect(sorted(await exportAll(admin()))).toEqual(sorted(backup))
  expect(result).toEqual({ written: backup.docs.length - 2, skipped: 2 })
  expect(steps.at(-1)[0]).toBe(steps.at(-1)[1])
})
test('overwrites what exists, keeps what was added since, and never touches the admin’s own access', async () => {
  const db = admin()
  const backup = await exportAll(db)
  backup.docs.find((d) => d.path === 'members/' + people.admin).data.role = 'supervisor'
  await setDoc(doc(db, 'projects/p1/trades/t1'), { name: 'Changed', weight: 9, order: 0 })
  await setDoc(doc(db, 'contractors/added'), { name: 'Added later' })
  await deleteDoc(doc(db, 'roles/supervisor'))
  await restoreAll(db, backup, people.admin, () => {})
  const name = async (path) => (await getDoc(doc(db, path))).data().name
  expect(await name('projects/p1/trades/t1')).toBe('Plastering')
  expect(await name('contractors/added')).toBe('Added later')
  expect(await name('roles/supervisor')).toBe('Supervisor')
  expect((await getDoc(doc(db, 'members', people.admin))).data().role).toBe('admin')
})
test('a restore that stopped halfway can be run again', async () => {
  const backup = await exportAll(admin())
  await emptied()
  const half = { ...backup, docs: backup.docs.slice(0, 700) }
  await restoreAll(admin(), half, people.admin, () => {})
  await restoreAll(admin(), backup, people.admin, () => {})
  expect(sorted(await exportAll(admin()))).toEqual(sorted(backup))
})
test('people who got a new password since the backup can still sign in after it', async () => {
  const backup = await exportAll(admin())
  await setDoc(doc(admin(), 'members', people.manager), { uid: 'new-account', name: 'Manager', role: 'supervisor', active: true })
  await deleteDoc(doc(admin(), 'members', people.otherManager))
  await restoreAll(admin(), backup, people.admin, () => {})
  const entry = async (email, uid) => (await getDoc(doc(dbFor(env, email, { uid }), 'members', email))).data()
  expect(await entry(people.manager, 'new-account')).toMatchObject({ uid: 'new-account', role: 'manager' }) // the role comes from the file
  expect(await entry(people.otherManager)).toMatchObject({ uid: 'uid-' + people.otherManager })
})
