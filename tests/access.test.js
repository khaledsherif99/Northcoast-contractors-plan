import { expect, test } from 'vitest'
import { lostAccess, makeCan, peopleOf, RULES, setRule, STARTING_ROLES, withSteps } from '../src/logic/access.js'

const role = (id) => STARTING_ROLES.find((r) => r.id === id)
const can = (member, rules, projects = [{ id: 'p', people: ['me'] }, { id: 'q', people: [] }]) =>
  makeCan({ id: 'me', ...member }, rules ? [{ id: 'r', rules }] : [], projects)

test('starting values', () => {
  expect(RULES).toHaveLength(23)
  expect(STARTING_ROLES.map((r) => r.name)).toEqual(['Admin', 'Project manager', 'Manager', 'Supervisor'])
  for (const r of STARTING_ROLES) for (const k of ['seeInvoices', 'invoices', 'seeVo', 'vo']) expect(r.rules).not.toHaveProperty(k) // private until the admin decides
  expect(Object.keys(role('supervisor').rules).sort()).toEqual(['chat', 'comment', 'irSubmit', 'seeComments', 'seeContractors', 'tick'])
  expect(Object.keys(role('manager').rules).sort()).toEqual(
    ['assign', 'chat', 'comment', 'contractorList', 'dates', 'details', 'irApprove', 'irSubmit', 'seeComments', 'seeContractors', 'steps', 'subSteps', 'tick', 'weights', 'works'])
  expect(role('projectManager').rules).toEqual(role('manager').rules)
})
test('a rule works only on assigned projects, unless the role covers all', () => {
  expect(can({ role: 'r' }, { tick: true }).may('tick', 'p')).toBe(true)
  expect(can({ role: 'r' }, { tick: true }).may('tick', 'q')).toBe(false)
  expect(can({ role: 'r' }, { tick: true, allProjects: true }).may('tick', 'q')).toBe(true)
})
test('an admin may do everything, whatever the admin role says', () => {
  expect(can({ role: 'admin' }, null).admin).toBe(true)
  expect(can({ role: 'admin' }, null).may('deleteProjects', 'q')).toBe(true)
})
test('a missing role, an unknown value and a project without people mean no', () => {
  expect(can({ role: 'gone' }, { chat: true }).may('chat')).toBe(false)
  expect(can({ role: 'r' }, { chat: 'yes' }).may('chat')).toBe(false)
  expect(can({ role: 'r' }, { tick: true }, [{ id: 'p' }]).may('tick', 'p')).toBe(false)
})
test('a rule does nothing without the one it needs', () => {
  expect(can({ role: 'r' }, { comment: true }).may('comment', 'p')).toBe(false)
  expect(can({ role: 'r' }, { comment: true, seeComments: true }).may('comment', 'p')).toBe(true)
})
test('switching follows the needs', () => {
  expect(setRule({}, 'assign', true)).toEqual({ assign: true, seeContractors: true })
  expect(setRule({ seeContractors: true, assign: true, contractorList: true, tick: true }, 'seeContractors', false))
    .toMatchObject({ seeContractors: false, assign: false, contractorList: false, tick: true })
})
test('a role from before steps had their own rule keeps them with works', () => {
  expect(withSteps({ works: true }).steps).toBe(true)
  expect(withSteps({ works: true, steps: false }).steps).toBe(false)
  expect(withSteps({}).steps).not.toBe(true)
  expect(withSteps({ works: true }).subSteps).toBe(true)
  expect(withSteps({ works: true, steps: false }).subSteps).toBe(false)
  expect(withSteps({ steps: true, subSteps: false }).subSteps).toBe(false)
})
test('old lists become one, only for people who still have that role', () => {
  const members = [{ id: 'a', role: 'manager' }, { id: 'b', role: 'supervisor' }, { id: 'c', role: 'supervisor' }]
  expect(peopleOf({ managers: ['a', 'c'], supervisors: ['b'] }, members)).toEqual(['a', 'b'])
  expect(peopleOf({ people: ['x'], managers: ['a'] }, members)).toEqual(['x'])
  expect(peopleOf({}, members)).toEqual([])
})
test('only lost sight counts as lost', () => {
  expect(lostAccess({ rules: ['seeComments', 'chat'], projects: ['p', 'q'] }, { rules: ['chat', 'history'], projects: ['q'] }))
    .toEqual({ rules: ['seeComments'], projects: ['p'] })
  expect(lostAccess({ rules: ['tick'], projects: [] }, { rules: [], projects: [] })).toEqual({ rules: [], projects: [] })
})
test('deleting projects needs sight of everything that goes with them', () => {
  expect(setRule({}, 'deleteProjects', true)).toEqual({ deleteProjects: true, seeComments: true, seeInvoices: true, seeVo: true })
  expect(setRule({ deleteProjects: true, seeComments: true, seeInvoices: true, seeVo: true, invoices: true }, 'seeInvoices', false))
    .toEqual({ deleteProjects: false, seeComments: true, seeInvoices: false, seeVo: true, invoices: false })
  expect(setRule({ deleteProjects: true, seeComments: true, seeInvoices: true, seeVo: true, vo: true }, 'seeVo', false))
    .toEqual({ deleteProjects: false, seeComments: true, seeInvoices: true, seeVo: false, vo: false })
  expect(can({ role: 'r' }, { deleteProjects: true, seeComments: true }).may('deleteProjects', 'p')).toBe(false)
  expect(can({ role: 'r' }, { deleteProjects: true, seeComments: true, seeInvoices: true }).may('deleteProjects', 'p')).toBe(false)
})
test('VO needs sight of the VO list, and works only on assigned projects', () => {
  expect(setRule({}, 'vo', true)).toEqual({ vo: true, seeVo: true })
  expect(can({ role: 'r' }, { vo: true }).may('vo', 'p')).toBe(false)
  expect(can({ role: 'r' }, { vo: true, seeVo: true }).may('vo', 'p')).toBe(true)
  expect(can({ role: 'r' }, { vo: true, seeVo: true }).may('vo', 'q')).toBe(false)
  expect(can({ role: 'r' }, { seeInvoices: true, invoices: true }).may('seeVo', 'p')).toBe(false) // a right of its own
})
