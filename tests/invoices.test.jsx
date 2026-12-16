import { screen, within } from '@testing-library/react'
import { beforeEach, expect, test } from 'vitest'
import { Main } from '../src/App.jsx'
import People from '../src/popups/People.jsx'
import Unit from '../src/popups/Unit.jsx'
import Home from '../src/screens/Home.jsx'
import Invoices from '../src/screens/Invoices.jsx'
import ContractorView from '../src/screens/ContractorView.jsx'
import { navigate } from '../src/ui/history.js'
import { makeData, show, work } from './helpers.jsx'

const list = [
  { id: 'i1', code: 'A-1', name: 'Cement', status: 'finished' },
  { id: 'i2', code: 'A-2', name: 'Paint', status: 'approved' },
  { id: 'i3', code: 'A-3', name: 'Tiles', status: 'approved' },
]
const data = (more) => makeData({ useInvoices: () => list, ...more })
const group = (name) => screen.getByRole('region', { name })
beforeEach(() => navigate(null))

test('Home has Projects and Invoices, with the same projects and the counts', async () => {
  const { user } = show(<Main />, data())
  expect(screen.getByRole('heading', { name: 'Projects' })).toBeVisible()
  const card = within(group('Invoices')).getByRole('button', { name: /Alpha/ })
  expect(card).toHaveTextContent('1 Finished')
  expect(card).toHaveTextContent('0 Submitted')
  expect(card).toHaveTextContent('2 Approved')
  await user.click(card)
  expect(screen.getByRole('heading', { name: 'Invoices' })).toBeVisible()
  expect(location.hash).toBe('#/p/invoices')
})
test('without the rule Home is as before, and the address shows the plan', () => {
  show(<Home />, data({ role: 'manager' }))
  expect(screen.queryByRole('heading', { name: 'Projects' })).toBeNull()
  expect(screen.queryByText('Invoices')).toBeNull()
  navigate('p', 'invoices')
  show(<Main />, data({ role: 'manager' }))
  expect(screen.getByRole('button', { name: 'Plan' })).toHaveAttribute('aria-pressed', 'true')
  expect(screen.queryByText('Cement')).toBeNull()
})
test('three groups with their invoices', () => {
  show(<Invoices projectId="p" />, data())
  expect(group('Finished')).toHaveTextContent('Cement')
  expect(group('Submitted')).toHaveTextContent('None')
  expect(group('Approved')).toHaveTextContent('Tiles')
})
test('adds a code and a name, and keeps them when refused', async () => {
  const { user, data: d, toast } = show(<Invoices projectId="p" />, data())
  await user.type(screen.getByLabelText('Code'), 'B-1')
  await user.type(screen.getByLabelText('Name'), 'Sand{Enter}')
  expect(d.actions.addInvoice).toHaveBeenCalledWith('p', { code: 'B-1', name: 'Sand' }, list)
  expect(screen.getByLabelText('Code')).toHaveValue('')
  d.actions.addInvoice.mockImplementation(() => { throw new Error('This code is already used') })
  await user.clear(screen.getByLabelText('Code'))
  await user.type(screen.getByLabelText('Code'), 'A-1')
  await user.click(screen.getByRole('button', { name: '+ Add invoice' }))
  expect(toast).toHaveBeenCalledWith('This code is already used')
  expect(screen.getByLabelText('Code')).toHaveValue('A-1')
})
test('moves to another status, corrects, and removes with two taps', async () => {
  const { user, data: d } = show(<Invoices projectId="p" />, data())
  const row = within(screen.getByRole('group', { name: 'A-1' }))
  expect(row.getByRole('button', { name: 'Finished' })).toHaveAttribute('aria-pressed', 'true')
  await user.click(row.getByRole('button', { name: 'Finished' }))
  expect(d.actions.saveInvoice).not.toHaveBeenCalled()
  await user.click(row.getByRole('button', { name: 'Submitted' }))
  expect(d.actions.saveInvoice).toHaveBeenCalledWith('p', list[0], { status: 'submitted' }, list)
  await user.click(row.getByRole('button', { name: 'Edit' }))
  await user.type(row.getByLabelText('Name of A-1'), ' grey')
  await user.click(row.getByRole('button', { name: 'Close' }))
  expect(d.actions.saveInvoice).toHaveBeenCalledWith('p', list[0], { name: 'Cement grey' }, list)
  await user.click(row.getByRole('button', { name: 'Edit' }))
  await user.click(row.getByRole('button', { name: 'Remove' }))
  expect(d.actions.removeInvoice).not.toHaveBeenCalled()
  await user.click(row.getByRole('button', { name: 'Tap again to remove A-1' }))
  expect(d.actions.removeInvoice).toHaveBeenCalledWith('p', list[0])
})
test('who may only see them gets no buttons', () => {
  show(<Invoices projectId="p" />, data({ role: 'manager', rules: { seeInvoices: true } }))
  expect(group('Approved')).toHaveTextContent('Paint')
  expect(screen.queryByRole('button', { name: /Edit|Submitted|Add/ })).toBeNull()
})

const electric = (more) => {
  const d = makeData(more)
  d.trades.p[1].name = 'Electric'
  return d
}
test('IR ticks are under the electric first fix only', async () => {
  const d = electric()
  const { user } = show(<Unit projectId="p" unitId="1A" onClose={() => {}} />, d)
  await user.click(screen.getByRole('button', { name: /^Electric/ }))
  expect(screen.getAllByLabelText('IR submitted')).toHaveLength(1)
  const step = within(screen.getByRole('group', { name: 'First fix' }))
  await user.click(step.getByLabelText('IR approved'))
  expect(d.actions.setIr).toHaveBeenCalledWith('p', expect.objectContaining({ step: 'First fix' }), 'irApproved', true)
})
test('who may not change the IR reads it', async () => {
  const d = electric({ role: 'manager', rules: { irSubmit: false, irApprove: false } })
  Object.assign(d.works.p[1], { irSubmitted: true, irApproved: false })
  const { user } = show(<Unit projectId="p" unitId="1A" onClose={() => {}} />, d)
  await user.click(screen.getByRole('button', { name: /^Electric/ }))
  expect(screen.getByRole('group', { name: 'First fix' })).toHaveTextContent('IR submitted ✓')
  expect(screen.queryByText(/IR approved ✓/)).toBeNull()
  expect(screen.getByText('IR approved: not yet')).toBeVisible()
})

test('who may only submit cannot take back an approved IR', async () => {
  const d = electric({ role: 'supervisor' })
  Object.assign(d.works.p[1], { irSubmitted: true, irApproved: true })
  const { user } = show(<Unit projectId="p" unitId="1A" onClose={() => {}} />, d)
  await user.click(screen.getByRole('button', { name: /^Electric/ }))
  expect(screen.queryByLabelText('IR submitted')).toBeNull()
  expect(screen.getByText('IR approved ✓')).toBeVisible()
})

test('an admin gives a person a Gmail, also themselves, and clears it', async () => {
  const members = [{ id: 'me@example.com', name: 'Me', role: 'admin', active: true }, { id: 'mia@example.com', name: 'Mia', role: 'manager', active: true }]
  const { user, data: d } = show(<People onClose={() => {}} />, makeData({ useMembers: () => members, useGmails: () => ({ 'mia@example.com': 'm@gmail.example' }) }))
  await user.type(screen.getByLabelText('Gmail for Me’s calendar'), 'me@gmail.example{Enter}')
  expect(d.actions.setGmail).toHaveBeenCalledWith('person', members[0], 'me@gmail.example')
  await user.clear(screen.getByLabelText('Gmail for Mia’s calendar'))
  await user.tab()
  expect(d.actions.setGmail).toHaveBeenCalledWith('person', members[1], '')
})
test('a contractor’s Gmail is for admins only', async () => {
  const d = makeData()
  d.works.p.push(work('2A', 'paint', { contractorIds: ['c1'] }))
  const { user } = show(<ContractorView projectId="p" onUnit={() => {}} />, d)
  expect(screen.queryByLabelText(/Gmail/)).toBeNull()
  await user.click(screen.getByRole('button', { name: 'Edit Ann Lee' }))
  await user.type(screen.getByLabelText('Gmail for Ann Lee’s calendar'), 'a@gmail.example{Enter}')
  expect(d.actions.setGmail).toHaveBeenCalledWith('contractor', { id: 'c1', name: 'Ann Lee' }, 'a@gmail.example')
})
test('a manager sees no Gmail field', () => {
  show(<ContractorView projectId="p" onUnit={() => {}} />, makeData({ role: 'manager' }))
  expect(screen.getByRole('article', { name: 'Ann Lee' })).toBeVisible()
  expect(screen.queryByLabelText(/Gmail/)).toBeNull()
})
