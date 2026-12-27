import { screen, within } from '@testing-library/react'
import { beforeEach, expect, test, vi } from 'vitest'
import { todayIso } from '../src/logic/dates.js'
import Home from '../src/screens/Home.jsx'
import Menu from '../src/popups/Menu.jsx'
import { navigate } from '../src/ui/history.js'
import { wantedUnit } from '../src/ui/openUnit.js'
import { makeData, show } from './helpers.jsx'

beforeEach(() => navigate(null))
const part = (name) => within(screen.getByRole('region', { name }))
const day = (n) => todayIso(new Date(Date.now() + n * 864e5))

test('a project card shows weighted progress, units and late works', () => {
  const data = makeData()
  Object.assign(data.works.p[4], { start: '2019-12-01', deadline: '2020-01-01' })
  show(<Home />, data)
  const card = within(part('Projects').getByRole('button', { name: /Alpha/ }))
  // 1A: (3 + 5×2/3) / 8 = 79%, 2A: 0%, average 40%
  expect(card.getByText('40% done')).toBeVisible()
  expect(card.getByText('2 villas')).toBeVisible()
  expect(card.getByText('1 late')).toBeVisible()
})
test('opens the project', async () => {
  const { user } = show(<Home />)
  await user.click(screen.getAllByRole('button', { name: /Alpha/ })[0])
  expect(location.hash).toBe('#/p/plan')
})
test('only admins can add projects', () => {
  show(<Home />, makeData({ role: 'manager' }))
  expect(screen.queryByRole('button', { name: '+ Add project' })).toBeNull()
})
test('an empty start tells each person what to do', () => {
  show(<Home />, makeData({ projects: [] }))
  expect(screen.getByText(/No projects yet. Add one, or restore/)).toBeVisible()
})
test('signing out with unsent changes asks first', async () => {
  const session = { signOut: vi.fn() }
  const { user } = show(<Menu section="account" onClose={() => {}} />, makeData({ waiting: true }), session)
  await user.click(screen.getByRole('button', { name: 'Sign out' }))
  expect(session.signOut).not.toHaveBeenCalled()
  expect(screen.getByText(/Signing out will lose them/)).toBeVisible()
  await user.click(screen.getByRole('button', { name: 'Sign out anyway' }))
  expect(session.signOut).toHaveBeenCalled()
})
test('a supervisor’s project menu has no editing items', () => {
  show(<Menu section="project" projectId="p" onClose={() => {}} />, makeData({ role: 'supervisor' }))
  for (const name of [/Reset all dates/, /Weights/, /backup/i, /People/, /Delete/, /settings/])
    expect(screen.queryByRole('button', { name })).toBeNull()
  expect(screen.getByRole('button', { name: 'Add deadlines to my calendar' })).toBeVisible()
})
test('every project is on the page at once, and a tap opens it', async () => {
  const d = makeData()
  for (const [id, name] of [['q', 'Beta'], ['r', 'Gamma']]) {
    d.projects.push({ ...d.projects[0], id, name })
    for (const key of ['units', 'works', 'trades']) d[key][id] = d[key].p
  }
  const { user } = show(<Home />, d)
  expect(part('Projects').getAllByRole('button')).toHaveLength(3)
  await user.click(part('Projects').getByRole('button', { name: /^Gamma/ }))
  expect(location.hash).toBe('#/r/plan')
})
test('the follow-up list has what is late or due today, the latest first, and opens that unit', async () => {
  const data = makeData()
  const [first, , , walls, paint] = data.works.p
  Object.assign(first, { start: day(-20), deadline: day(1), done: false }) // tomorrow: not on Home yet
  Object.assign(walls, { start: day(-20), deadline: day(0), contractorIds: ['c2'] })
  Object.assign(paint, { start: day(-20), deadline: day(-9) })
  const { user } = show(<Home />, data)
  expect(part('Needs follow-up').getAllByRole('button').map((b) => b.textContent)).toEqual([
    '9days latePaintingAlpha, Unit 2ANot assigned yet', '0days leftPlastering – Final wallsAlpha, Unit 1ABob Roy',
  ])
  expect(part('Needs follow-up').getByText('1 late, 1 due today')).toBeVisible()
  await user.click(part('Needs follow-up').getByRole('button', { name: /Painting/ }))
  expect(location.hash).toBe('#/p/week')
  expect(wantedUnit()).toBe('2A')
})
test('who may not see contractors is not told that a work has none', () => {
  const data = makeData({ role: 'supervisor', rules: { seeContractors: false }, contractors: [] })
  Object.assign(data.works.p[3], { start: day(-20), deadline: day(-1), contractorIds: ['c2'] })
  show(<Home />, data)
  expect(part('Needs follow-up').getByRole('button')).toHaveTextContent('Final walls')
  expect(screen.queryByText('Not assigned yet')).toBeNull()
})
test('nothing late says so', () => {
  show(<Home />)
  expect(screen.getByText('Nothing is late or due today.')).toBeVisible()
})
