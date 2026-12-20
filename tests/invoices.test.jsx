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
  // from before the checklist: only the old status, and no date
  { id: 'i1', code: 'A-1', name: 'Cement', status: 'finished' },
  { id: 'i2', code: 'A-2', name: 'Paint', status: 'approved' },
  // made with the checklist
  { id: 'i3', code: 'A-3', name: 'Tiles', head: true, prep: true, sub: true, appr: false, subOn: '2026-12-19', apprOn: '2026-12-17', addedOn: '2026-12-18' },
]
const data = (more) => makeData({ useInvoices: () => list, ...more })
const group = (name) => screen.getByRole('region', { name })
const row = (code) => within(screen.getByRole('row', { name: code }))
beforeEach(() => navigate(null))

test('Home has Projects and Invoices, with the same projects and the count of each stage', async () => {
  const { user } = show(<Main />, data())
  expect(screen.getByRole('heading', { name: 'Projects' })).toBeVisible()
  const card = within(group('Invoices')).getByRole('button', { name: /Alpha/ })
  expect(card).toHaveTextContent('3 in all')
  expect(card).toHaveTextContent('2 On site') // Cement was finished
  expect(card).toHaveTextContent('1 Submitted')
  expect(card).toHaveTextContent('1 Approved') // Paint was approved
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
test('a table with a row for each invoice and a column for each stage', () => {
  show(<Invoices projectId="p" />, data())
  const table = within(group('Invoices'))
  expect(table.getAllByRole('columnheader').map((h) => h.textContent))
    .toEqual(['Invoice Submission Head Office', 'Preparation On Site', 'Submission', 'Approval', 'Added', 'Edit'])
  expect(table.getAllByRole('row')).toHaveLength(4)
  // the head office column holds the code and the name, and no box
  expect(row('A-3').getByRole('rowheader')).toHaveTextContent('A-3Tiles')
  expect(row('A-3').getAllByRole('checkbox')).toHaveLength(3)
  const ticked = (code) => ['Preparation On Site', 'Submission', 'Approval'].map((s) => row(code).getByLabelText(`${s} for ${code}`).checked)
  expect(ticked('A-1')).toEqual([true, false, false]) // finished
  expect(ticked('A-2')).toEqual([false, false, true]) // approved
  expect(ticked('A-3')).toEqual([true, true, false])
})
test('the day a stage was ticked is under its box, only while it is ticked', () => {
  show(<Invoices projectId="p" />, data())
  const cell = (stage) => row('A-3').getByLabelText(`${stage} for A-3`).closest('td')
  expect(cell('Submission')).toHaveTextContent('2026-12-19')
  expect(cell('Preparation On Site')).toHaveTextContent(/^$/) // ticked before the dates
  expect(cell('Approval')).toHaveTextContent(/^$/)
})
test('the day each was added is shown, and cannot be changed; older ones show a dash', () => {
  show(<Invoices projectId="p" />, data())
  expect(row('A-3').getByText('2026-12-18')).toBeVisible()
  expect(row('A-1').getByText('—')).toBeVisible()
  expect(screen.queryByLabelText(/date|added/i)).toBeNull()
})
test('adds a code and a name, with no date to fill in, and keeps them when refused', async () => {
  const { user, data: d, toast } = show(<Invoices projectId="p" />, data())
  expect(screen.queryByLabelText(/date/i)).toBeNull()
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
test('ticks and unticks a stage, corrects, and removes with two taps', async () => {
  const { user, data: d } = show(<Invoices projectId="p" />, data())
  await user.click(row('A-1').getByLabelText('Submission for A-1'))
  expect(d.actions.setInvoiceStage).toHaveBeenCalledWith('p', list[0], 'sub', true)
  await user.click(row('A-3').getByLabelText('Preparation On Site for A-3'))
  expect(d.actions.setInvoiceStage).toHaveBeenCalledWith('p', list[2], 'prep', false)
  await user.click(row('A-1').getByRole('button', { name: 'Edit A-1' }))
  await user.type(screen.getByLabelText('Name of A-1'), ' grey')
  await user.click(row('A-1').getByRole('button', { name: 'Close A-1' }))
  expect(d.actions.saveInvoice).toHaveBeenCalledWith('p', list[0], { name: 'Cement grey' }, list)
  await user.click(row('A-1').getByRole('button', { name: 'Edit A-1' }))
  await user.click(screen.getByRole('button', { name: 'Remove' }))
  expect(d.actions.removeInvoice).not.toHaveBeenCalled()
  await user.click(screen.getByRole('button', { name: 'Tap again to remove A-1' }))
  expect(d.actions.removeInvoice).toHaveBeenCalledWith('p', list[0])
})
test('who may only see them gets no buttons, and the boxes cannot be ticked', async () => {
  const { user, data: d } = show(<Invoices projectId="p" />, data({ role: 'manager', rules: { seeInvoices: true } }))
  expect(row('A-2').getByText('Paint')).toBeVisible()
  expect(screen.queryByRole('button', { name: /Edit|Add/ })).toBeNull()
  expect(row('A-2').getByLabelText('Approval for A-2')).toBeDisabled()
  await user.click(row('A-2').getByLabelText('Approval for A-2'))
  expect(d.actions.setInvoiceStage).not.toHaveBeenCalled()
})
test('no invoices yet', () => {
  show(<Invoices projectId="p" />, makeData())
  expect(screen.getByText('No invoices yet.')).toBeVisible()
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
