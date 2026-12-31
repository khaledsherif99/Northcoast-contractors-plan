// @vitest-environment node
import { afterAll, beforeAll, beforeEach, expect, test } from 'vitest'
import { collection, deleteDoc, deleteField, doc, getDoc, getDocs, setDoc, updateDoc } from 'firebase/firestore'
import { makeActions } from '../../src/data/actions.js'
import { setupAccess } from '../../src/data/setupAccess.js'
import { STARTING_ROLES, withSteps } from '../../src/logic/access.js'
import { dbFor, people, seed, startEnv } from './env.js'

let env
beforeAll(async () => (env = await startEnv()))
beforeEach(() => seed(env))
afterAll(() => env.cleanup())

const me = { id: people.admin, name: 'Admin', role: 'admin' }
const admin = () => dbFor(env, people.admin)
const list = async (db, path) => (await getDocs(collection(db, path))).docs.map((d) => ({ id: d.id, ...d.data() }))
const byOrder = (a, b) => a.order - b.order
const roles = async (db) => (await list(db, 'roles')).sort(byOrder)
const get = async (db, path) => (await getDoc(doc(db, path))).data()
const actionsFor = (db) => makeActions({ db, member: me, data: () => ({}), onCommit: () => {} })
const logged = async (db) => (await list(db, 'log')).map((l) => l.text)

const makeOld = () =>
  env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore()
    for (const { id } of STARTING_ROLES) await deleteDoc(doc(db, 'roles', id))
    await updateDoc(doc(db, 'projects/p1'), { people: deleteField(), createdBy: deleteField(), managers: [people.manager, people.supervisor], supervisors: [people.supervisor] })
    await updateDoc(doc(db, 'projects/p2'), { people: deleteField(), createdBy: deleteField(), managers: [], supervisors: [] })
  })

test('setup creates the roles and moves the people over, once', async () => {
  await makeOld()
  const db = admin()
  expect(await setupAccess(db, me)).toBe(true)
  expect(await roles(db)).toEqual(STARTING_ROLES)
  const p1 = await get(db, 'projects/p1')
  expect(p1.people).toEqual([people.manager, people.supervisor])
  expect(p1).not.toHaveProperty('managers')
  expect(p1).not.toHaveProperty('supervisors')
  expect((await get(db, 'projects/p2')).people).toEqual([])
  expect(await logged(db)).toContain('set up roles and access')
  await deleteDoc(doc(db, 'roles/supervisor'))
  expect(await setupAccess(db, me)).toBe(false)
  expect((await roles(db)).map((r) => r.id)).toEqual(['admin', 'projectManager', 'manager'])
  expect((await logged(db)).filter((t) => t.startsWith('set up'))).toHaveLength(1)
})
test('two admins opening the app together set it up once', async () => {
  await makeOld()
  const done = await Promise.all([setupAccess(admin(), me), setupAccess(admin(), me)])
  expect(done.sort()).toEqual([false, true])
})
test('saving a role writes only what was changed, and history says what', async () => {
  const db = admin()
  const manager = { id: 'manager', ...(await get(db, 'roles/manager')) }
  await updateDoc(doc(admin(), 'roles/manager'), { 'rules.chat': false })
  await actionsFor(db).saveRules(manager, { dates: false, deleteProjects: true })
  expect((await get(db, 'roles/manager')).rules).toMatchObject({ chat: false, dates: false, deleteProjects: true, tick: true })
  expect(await logged(db)).toContain('Manager: switched off Set and reset dates, switched on Delete projects')
})
test('switching works off in an older role leaves steps as shown', async () => {
  const db = admin()
  await updateDoc(doc(db, 'roles/manager'), { rules: { works: true } })
  await actionsFor(db).saveRules({ id: 'manager', name: 'Manager', rules: withSteps({ works: true }) }, { works: false })
  expect((await get(db, 'roles/manager')).rules).toEqual({ works: false, steps: true, subSteps: true })
})
test('role names are unique, and a new role starts with nothing', async () => {
  const db = admin()
  const actions = actionsFor(db)
  for (const taken of ['manager ', 'ADMIN']) await expect(actions.addRole(taken)).rejects.toThrow('This name is already used')
  await expect(actions.addRole('  ')).rejects.toThrow('Type a name first')
  const id = await actions.addRole(' Client ')
  expect(await get(db, 'roles/' + id)).toEqual({ name: 'Client', order: 4, rules: {} })
  await expect(actions.renameRole({ id, name: 'Client' }, 'Supervisor')).rejects.toThrow('This name is already used')
  await actions.renameRole({ id, name: 'Client' }, 'CLIENT')
  expect((await get(db, 'roles/' + id)).name).toBe('CLIENT')
  expect(await logged(db)).toEqual(expect.arrayContaining(['added role Client', 'renamed role Client to CLIENT']))
})
test('a role in use stays, even when only someone switched off has it', async () => {
  const db = admin()
  const actions = actionsFor(db)
  await updateDoc(doc(db, 'members', people.otherSupervisor), { active: false })
  const role = { id: 'supervisor', name: 'Supervisor' }
  await expect(actions.removeRole(role)).rejects.toThrow('Still used by Super, Super2')
  for (const who of [people.supervisor, people.otherSupervisor]) await updateDoc(doc(db, 'members', who), { role: 'manager' })
  await actions.removeRole(role)
  expect(await get(db, 'roles/supervisor')).toBeUndefined()
  expect(await logged(db)).toContain('removed role Supervisor')
})
test('two admins choosing people at once do not undo each other', async () => {
  const db = admin()
  const stale = { id: 'p1', ...(await get(db, 'projects/p1')) }
  const commits = []
  const actions = makeActions({ db, member: me, data: () => ({}), onCommit: (c) => commits.push(c.promise) })
  actions.setOnProject(stale, { id: people.manager, name: 'Manager' }, false)
  actions.setOnProject(stale, { id: people.otherManager, name: 'Two' }, true)
  await Promise.all(commits)
  expect((await get(db, 'projects/p1')).people).toEqual([people.supervisor, people.off, people.otherManager])
  expect(await logged(db)).toEqual(expect.arrayContaining(['took Manager off One', 'added Two to One']))
})

const staff = async (db) => ({ list: await list(db, 'members'), roles: await roles(db) })
test('removing a person takes them off every project, with their calendar address and a role of their own', async () => {
  const db = admin()
  const before = await staff(db)
  for (const m of before.list) if (m.role === 'supervisor' && m.id !== people.supervisor) await updateDoc(doc(db, 'members', m.id), { role: 'manager' })
  await setDoc(doc(db, 'gmails', people.supervisor), { kind: 'person', gmail: 'x@gmail.com' })
  const actions = makeActions({ db, member: me, data: () => ({ roles: before.roles }), onCommit: () => {} })
  await actions.removePerson(before.list.find((m) => m.id === people.supervisor), true)
  expect(await get(db, 'members/' + people.supervisor)).toBeUndefined()
  expect(await get(db, 'gmails/' + people.supervisor)).toBeUndefined()
  expect(await get(db, 'roles/supervisor')).toBeUndefined()
  for (const p of await list(db, 'projects')) expect(p.people).not.toContain(people.supervisor)
  expect((await list(db, 'members')).length).toBe(before.list.length - 1)
  expect((await logged(db)).filter((t) => /^removed .+ and the role Supervisor$/.test(t))).toHaveLength(1)
  await expect(getDocs(collection(dbFor(env, people.supervisor), 'projects/p1/works'))).rejects.toThrow()
})
test('a role someone else has stays, and only an admin removes a person', async () => {
  const db = admin()
  const { list: all, roles: now } = await staff(db)
  const person = all.find((m) => m.id === people.supervisor)
  const as = (db, member) => makeActions({ db, member, data: () => ({ roles: now }), onCommit: () => {} })
  await expect(as(dbFor(env, people.manager), { id: people.manager, name: 'Manager', role: 'manager' }).removePerson(person, false)).rejects.toThrow()
  expect(await get(db, 'members/' + people.supervisor)).toBeDefined()
  await as(db, me).removePerson(person, true)
  expect(await get(db, 'members/' + people.supervisor)).toBeUndefined()
  expect(await get(db, 'roles/supervisor')).toBeDefined()
})
