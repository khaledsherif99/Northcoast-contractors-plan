import { readFileSync } from 'node:fs'
import { initializeTestEnvironment } from '@firebase/rules-unit-testing'
import { doc, setDoc, Timestamp } from 'firebase/firestore'
import { STARTING_ROLES } from '../../src/logic/access.js'

export const people = {
  admin: 'admin@example.com',
  manager: 'manager@example.com',
  otherManager: 'other@example.com',
  supervisor: 'super@example.com',
  otherSupervisor: 'super2@example.com',
  off: 'off@example.com',
}

export const startEnv = () =>
  initializeTestEnvironment({
    projectId: 'demo-northcoast',
    firestore: { rules: readFileSync('firestore.rules', 'utf8') },
  })

export const dbFor = (env, email, token = {}) =>
  env.authenticatedContext(token.uid ?? 'uid-' + email, { email }).firestore()

export const past = Timestamp.fromMillis(1700000000000)

/** Replaces the rules of one role. */
export const setRole = (env, id, rules) =>
  env.withSecurityRulesDisabled((ctx) => setDoc(doc(ctx.firestore(), 'roles', id), { name: id, order: 9, rules }))

/** p1 has the manager and supervisor on it, p2 the same content and nobody. */
export async function seed(env) {
  await env.clearFirestore()
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore()
    const put = (path, data) => setDoc(doc(db, path), data)
    const member = (email, name, role, active = true) => put('members/' + email, { uid: 'uid-' + email, name, role, active })
    await member(people.admin, 'Admin', 'admin')
    await member(people.manager, 'Manager', 'manager')
    await member(people.otherManager, 'Other', 'manager')
    await member(people.supervisor, 'Super', 'supervisor')
    await member(people.otherSupervisor, 'Super2', 'supervisor')
    await member(people.off, 'Off', 'manager', false)
    for (const { id, ...role } of STARTING_ROLES) await put('roles/' + id, role)
    await put('contractors/c1', { name: 'Ann' })
    for (const [p, on] of [['p1', [people.manager, people.supervisor, people.off]], ['p2', []]]) {
      await put(`projects/${p}`, {
        name: 'One', description: '', unitWord: 'villa', planWidth: 700, planHeight: 400,
        people: on, createdBy: people.admin,
      })
      await put(`projects/${p}/images/plan`, { data: 'x' })
      await put(`projects/${p}/units/u1`, { label: '1A', building: '', title: '1A', rect: { x: 0, y: 0, w: 9, h: 9 }, mock: false, pm: [], sup: [] })
      await put(`projects/${p}/trades/t1`, { name: 'Plastering', weight: 1, order: 0 })
      await put(`projects/${p}/works/w1`, {
        unitId: 'u1', tradeId: 't1', step: '', order: 0, contractorIds: ['c1'], done: false, start: null,
        deadline: '2026-12-20', postponed: 0, note: '', updatedBy: people.admin, updatedAt: past,
      })
      await put(`projects/${p}/comments/m1`, { unitId: 'u1', tradeId: null, by: people.supervisor, name: 'Super', text: 'hi', at: past })
    }
    // i1 is from before the checklist: only the old status and no date
    for (const p of ['p1', 'p2']) await put(`projects/${p}/invoices/i1`, { code: 'A-1', name: 'Cement', status: 'finished', updatedBy: people.admin, updatedAt: past })
    for (const p of ['p1', 'p2']) {
      await put(`projects/${p}/vo/v1`, { text: 'Extra wall', site: true, sd: false, qs: false, approved: false, addedOn: '2026-12-01', updatedBy: people.admin, updatedAt: past })
    }
    await put('gmails/c1', { kind: 'contractor', gmail: 'ann@gmail.example' })
    await put('log/l1', { projectId: 'p1', by: people.manager, name: 'Manager', text: 'did', at: past })
    await put('chat/h1', { by: people.manager, name: 'Manager', text: 'hello', at: past })
  })
}
