import { screen, within } from '@testing-library/react'
import { beforeEach, describe, expect, test } from 'vitest'
import { Main } from '../src/App.jsx'
import { RULES } from '../src/logic/access.js'
import DeleteProject from '../src/popups/DeleteProject.jsx'
import Menu from '../src/popups/Menu.jsx'
import Unit from '../src/popups/Unit.jsx'
import Invoices from '../src/screens/Invoices.jsx'
import Vo from '../src/screens/Vo.jsx'
import Home from '../src/screens/Home.jsx'
import { navigate } from '../src/ui/history.js'
import { makeData, show, work } from './helpers.jsx'

const note = { id: 'm', unitId: '1A', tradeId: 'block', by: 'x', name: 'X', text: 'hello', at: null }
const ALL = Object.fromEntries(RULES.map((r) => [r.key, true]))
const NONE = Object.fromEntries(RULES.map((r) => [r.key, false]))
/** A manager with these rules; the server sends nothing that is not allowed. */
function person(rules, more) {
  const data = makeData({ role: 'manager', rules, useComments: () => (rules.seeComments === false ? undefined : [note]), ...more })
  if (rules.seeContractors === false) data.contractors = []
  Object.assign(data.works.p[0], { start: '2019-12-01', deadline: '2020-01-01' })
  Object.assign(data.works.p[4], { start: '2019-12-01', deadline: '2020-01-01' })
  data.works.p[4].contractorIds = ['c1']
  data.works.p.push(work('1A', 'paint'))
  data.trades.p[1].name = 'Electric'
  return data
}
const unit = <Unit projectId="p" unitId="1A" onClose={() => {}} />
const menu = (section) => <Menu section={section} projectId="p" onClose={() => {}} />
const openWork = (name) => (user) => user.click(screen.getByRole('button', { name: new RegExp('^' + name) }))
const tap = (name) => (user) => user.click(screen.getByRole('button', { name }))
const button = (name) => () => screen.queryByRole('button', { name })
const label = (name) => () => screen.queryByLabelText(name)
const enabled = (name) => () => (screen.getByRole('checkbox', { name }).disabled ? null : true) // seen either way, ticked only with the right
const text = (words) => () => screen.queryAllByText(words)[0] ?? null
beforeEach(() => navigate('p'))

describe.each([
  ['seeContractors', 'By contractor tab', <Main />, button('By contractor')],
  ['seeContractors', 'Color by', <Main />, text('Color by')],
  ['seeContractors', 'names on works', unit, text(/Ann Lee/)],
  ['seeContractors', 'names in a work', unit, text('Contractor'), openWork('Block works')],
  ['seeContractors', 'names in This week', <Main />, button(/^Painting.*Ann Lee/), tap(/This week/)],
  ['seeComments', 'Notes', unit, button(/^Notes/)],
  ['seeComments', 'comment count', unit, text('1 comment')],
  ['seeComments', 'comments in a work', unit, button('Send'), openWork('Block works')],
  ['seeComments', 'heading in a work', unit, text(/everyone sees the name/), openWork('Block works')],
  ['comment', 'comment box', unit, label('Comment'), openWork('Block works')],
  ['chat', 'Chat', <Main />, button('💬 Chat')],
  ['history', 'History', <Main />, button('History')],
  ['report', 'Report', <Main />, button('Report')],
  ['tick', 'tick a work', unit, button('Reopen: Block works')],
  ['tick', 'tick a step', unit, button('Mark done: Final walls'), openWork('Electric')],
  ['irSubmit', 'IR submitted', unit, label('IR submitted'), openWork('Electric')],
  ['irApprove', 'IR approved', unit, label('IR approved'), openWork('Electric')],
  ['seeInvoices', 'section on Home', <Home />, () => screen.queryByRole('heading', { name: 'Invoices' })],
  ['invoices', 'form', <Invoices projectId="p" />, label('Code')],
  ['invoices', 'boxes', <Invoices projectId="p" />, enabled('Submission for A-1'), null, { useInvoices: () => [{ id: 'i', code: 'A-1', name: 'C', status: 'finished' }] }],
  ['seeVo', 'section on Home', <Home />, () => screen.queryByRole('heading', { name: 'VO' })],
  ['vo', 'form', <Vo projectId="p" />, () => screen.queryByRole('button', { name: '+ Add VO' })],
  ['vo', 'boxes', <Vo projectId="p" />, enabled('Submission for VO 1'), null, { useVo: () => [{ id: 'v', text: 'T', site: false, sd: false, qs: false, approved: false }] }],
  ['works', 'Edit works', unit, button(/^Edit works/)],
  ['works', 'add a work', unit, label('New work'), tap(/^Edit works|^Edit steps/)],
  ['steps', 'in Edit works', unit, label('New step in Electric'), async (user) => { await tap(/^Edit works|^Edit steps/)(user); await tap(/^Electric ?3 steps$/)(user) }],
  ['steps', 'in a work', unit, label('Add step'), openWork('Block works')],
  ['steps', 'while editing', unit, button('Remove Final walls'), async (user) => { await openWork('Electric')(user); await tap('Edit steps')(user) }],
  ['subSteps', 'in an opened step', unit, label('Add sub-step to Final walls'), async (user) => { await openWork('Electric')(user); await openWork('Final walls')(user) }],
  ['subSteps', 'while editing', unit, label('New sub-step in Final walls'), async (user) => { await openWork('Electric')(user); await tap('Edit steps')(user) }],
  ['assign', 'contractor field', unit, () => screen.queryByRole('combobox', { name: 'Contractor' }), openWork('Block works')],
  ['contractorList', 'rename', <Main />, button('Edit Ann Lee'), tap('By contractor')],
  ['dates', 'date fields', unit, label('Deadline'), openWork('Block works')],
  ['dates', 'reset in a unit', unit, button(/^Reset dates/)],
  ['dates', 'reset in This week', <Main />, button(/^Reset all dates and problems/), tap(/This week/)],
  ['dates', 'reset in the menu', menu('project'), button('Reset all dates')],
  ['steps', 'everywhere', menu('project'), button('Add steps everywhere')],
  ['weights', 'menu item', menu('project'), button('Weights')],
  ['weights', 'field in a work', unit, label('Weight'), openWork('Block works')],
  ['details', 'settings', menu('project'), button('Project settings')],
  ['details', 'photos', <Main />, label('Change photo 1')],
  ['details', 'team names', unit, label('Add a Supervisor name'), tap('Team')],
  ['addProjects', 'on Home', <Home />, button('+ Add project')],
  ['addProjects', 'in App', menu('app'), button('+ Add project')],
  ['deleteProjects', 'in the menu', menu('project'), button('Delete project')],
])('%s: %s', (key, _, ui, find, go, more) => {
  test.each([[true], [false]])('%s', async (value) => {
    const { user } = show(ui, person({ ...ALL, [key]: value }, more))
    if (go) await go(user)
    expect(!!find()).toBe(value)
  })
})

test('who may not change them still reads the names and dates', async () => {
  const { user } = show(unit, person({ ...ALL, assign: false, dates: false }))
  await openWork('Block works')(user)
  const popup = within(screen.getByRole('dialog', { name: 'Block works' }))
  expect(popup.getByText('Ann Lee')).toBeVisible()
  expect(popup.getByText('2020-01-01')).toBeVisible()
})
test('without contractor names a work in progress reads "active" on the plan', async () => {
  const { user } = show(<Main />, person({ ...ALL, seeContractors: false }))
  await user.click(screen.getByRole('button', { name: 'Painting' }))
  expect(within(screen.getByRole('button', { name: /Unit 2A/ })).getByText('active')).toBeInTheDocument()
  expect(screen.queryByText(/contractor name/)).toBeNull()
})
test('the address of By contractor shows the plan without the right to see it', () => {
  navigate('p', 'contractors')
  show(<Main />, person({ ...ALL, seeContractors: false }))
  expect(screen.getByRole('button', { name: 'Plan' })).toHaveAttribute('aria-pressed', 'true')
  expect(screen.getByRole('button', { name: /Unit 1A/ })).toBeVisible()
})
test('without the right to add contractors only known names are accepted', async () => {
  const { user, data, toast } = show(unit, person({ ...ALL, contractorList: false }))
  await openWork('Block works')(user)
  const input = screen.getByLabelText('Contractor')
  await user.type(input, 'Cy{Enter}')
  expect(toast).toHaveBeenCalledWith('Ask an admin to add this contractor')
  expect(data.actions.addContractor).not.toHaveBeenCalled()
  expect(data.actions.setContractors).not.toHaveBeenCalled()
  await user.type(input, 'bob roy{Enter}')
  expect(data.actions.setContractors).toHaveBeenCalledWith('p', data.works.p[0], ['c1', 'c2'])
})
test.each([['history', 'History'], ['addProjects', '+ Add project']])('App holds only what %s allows', async (key, name) => {
  const { user } = show(<Main />, person({ ...NONE, [key]: true }))
  await user.click(screen.getByRole('button', { name: 'App' }))
  const items = within(screen.getByRole('dialog', { name: 'App' })).getAllByRole('button').map((b) => b.getAttribute('aria-label') ?? b.textContent).filter((t) => t !== 'Close')
  expect(items).toEqual([name])
})
test('on a computer, App is not empty for someone who only has History', async () => {
  const { user } = show(<Main />, person({ ...NONE, history: true }))
  await user.click(screen.getByRole('button', { name: 'App' }))
  expect(within(screen.getByRole('dialog')).getByRole('button', { name: 'History' })).not.toHaveClass('phone')
})
test('an empty start tells someone who waits for a project what to do', () => {
  show(<Home />, person({ ...NONE }, { projects: [] }))
  expect(screen.getByText('You are not on a project yet. Ask an admin.')).toBeVisible()
})
test('deleting a project offers a backup to admins only', () => {
  show(<DeleteProject projectId="p" onClose={() => {}} />, person(ALL))
  expect(screen.queryByRole('button', { name: /backup/ })).toBeNull()
})
test('a role with nothing allowed opens a project, its units and works', async () => {
  const { user } = show(<Main />, person(NONE))
  await user.click(screen.getByRole('button', { name: /Unit 1A/ }))
  await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: /^Electric/ }))
  const popup = within(screen.getByRole('dialog', { name: 'Electric' }))
  await user.click(popup.getByRole('button', { name: /Final walls/ }))
  expect(popup.queryByText(/Contractor|assigned/)).toBeNull()
  expect(popup.getByText('Deadline')).toBeVisible()
})
test('Account names the role the way the admin did', () => {
  show(menu('account'), makeData({ role: 'projectManager' }))
  expect(screen.getByText('Project manager')).toBeVisible()
})
