import { screen, within } from '@testing-library/react'
import { beforeEach, expect, test } from 'vitest'
import { Main } from '../src/App.jsx'
import Home from '../src/screens/Home.jsx'
import Vo from '../src/screens/Vo.jsx'
import { nextNumber, numbered } from '../src/logic/vo.js'
import { navigate } from '../src/ui/history.js'
import { makeData, show } from './helpers.jsx'

const list = [
  { id: 'v1', text: 'Extra wall in 1A', site: true, sd: true, qs: false, approved: false }, // from before the dates
  { id: 'v2', text: 'تعديل المطبخ', site: true, sd: false, qs: false, approved: false, siteOn: '2026-12-20', approvedOn: '2026-12-18', sdSub: true, sdSubOn: '2026-12-21', addedOn: '2026-12-19' },
]
const data = (more) => makeData({ useVo: () => list, ...more })
const row = (name) => within(screen.getByRole('row', { name }))
beforeEach(() => navigate(null))

test('Home has a VO card for each project, next to Invoices, with the count of each box', async () => {
  const { user } = show(<Main />, data({ useInvoices: () => [] }))
  const section = within(screen.getByRole('region', { name: 'VO' }))
  const card = section.getByRole('button', { name: /Alpha/ })
  expect(card).toHaveTextContent('2 in all')
  expect(card).toHaveTextContent('2 Site Working Instruction')
  expect(card).toHaveTextContent('0 S.D') // v1 was ticked before, and never sent to site
  expect(card).toHaveTextContent('0 Q.S')
  expect(card).toHaveTextContent('0 Submission')
  expect(card).toHaveTextContent('0 Approved')
  await user.click(card)
  expect(screen.getByRole('heading', { name: 'VO' })).toBeVisible()
  expect(location.hash).toBe('#/p/vo')
})
test('without the right there is no VO, not even by its address', () => {
  show(<Home />, data({ role: 'manager', rules: { seeInvoices: true } }))
  expect(screen.queryByRole('region', { name: 'VO' })).toBeNull()
  navigate('p', 'vo')
  show(<Main />, data({ role: 'manager', rules: { seeInvoices: true } }))
  expect(screen.getByRole('button', { name: 'Plan' })).toHaveAttribute('aria-pressed', 'true')
  expect(screen.queryByText('Extra wall in 1A')).toBeNull()
})
test('a table with the text, a box for each check and the day it was added', () => {
  show(<Vo projectId="p" />, data())
  const table = within(screen.getByRole('region', { name: 'VO list' }))
  expect(table.getAllByRole('columnheader').map((h) => h.textContent)).toEqual(['Text', 'Site Working Instruction', 'S.D', 'Q.S', 'Submission', 'Approved', 'Added', 'Edit'])
  expect(row('VO 1').getByText('Extra wall in 1A')).toBeVisible()
  expect(row('VO 1').getByText('—')).toBeVisible()
  // Arabic reads right to left
  expect(row('VO 2').getByText('تعديل المطبخ')).toHaveAttribute('dir', 'auto')
  expect(row('VO 2').getByText('19/12/2026')).toBeVisible()
  expect(['Site Working Instruction', 'Submission', 'Approved'].map((c) => row('VO 1').getByLabelText(`${c} for VO 1`).checked)).toEqual([true, false, false])
})
test('S.D and Q.S are done when the three boxes under them are ticked', async () => {
  const full = { id: 'v3', text: 'All', no: 3, site: false, sd: true, qs: false, approved: false, sdSite: true, sdSub: true, sdAppr: true }
  const { user, data: d } = show(<Vo projectId="p" />, data({ useVo: () => [...list, full] }))
  const group = (check, name) => within(row(name).getByRole('group', { name: `${check} for ${name}` }))
  const boxes = (g) => [g.getByText(/Done|of 3/).textContent, ...['Sent to site', 'Submit', 'Approve'].map((x) => g.getByLabelText(new RegExp('^' + x)).checked)]
  expect(boxes(group('S.D', 'VO 1'))).toEqual(['2 of 3', false, true, true]) // ticked before it had boxes: nobody said it was sent to site
  expect(boxes(group('Q.S', 'VO 1'))).toEqual(['0 of 3', false, false, false])
  expect(boxes(group('S.D', 'VO 2'))).toEqual(['1 of 3', false, true, false])
  expect(group('S.D', 'VO 2').getAllByRole('checkbox').map((x) => x.closest('label').textContent)).toEqual(['Sent to site', 'Submit21/12/2026', 'Approve'])
  expect(boxes(group('S.D', 'VO 3'))).toEqual(['Done', true, true, true])
  expect(group('S.D', 'VO 2').getByText('21/12/2026')).toBeVisible()
  await user.click(group('S.D', 'VO 2').getByLabelText('Approve'))
  expect(d.actions.setVoCheck).toHaveBeenCalledWith('p', expect.objectContaining(list[1]), 'sdAppr', true)
  await user.click(group('Q.S', 'VO 2').getByLabelText('Sent to site'))
  expect(d.actions.setVoCheck).toHaveBeenCalledWith('p', expect.objectContaining(list[1]), 'qsSite', true)
})
test('the day a box was ticked is under it, only while it is ticked', () => {
  show(<Vo projectId="p" />, data())
  const day = (check, name) => row(name).getByLabelText(`${check} for ${name}`).closest('td').querySelector('.tbd')?.textContent
  expect(day('Site Working Instruction', 'VO 2')).toBe('20/12/2026')
  expect(day('Approved', 'VO 2')).toBeUndefined() // a day left from an earlier tick is not shown
  expect(day('Site Working Instruction', 'VO 1')).toBeUndefined() // ticked before the dates
  expect(screen.getAllByRole('columnheader').slice(1, 6).every((h) => h.classList.contains('tbc'))).toBe(true) // titles centred over the boxes
})
test('adds a text with no date to fill in, ticks, edits and removes', async () => {
  const { user, data: d, toast } = show(<Vo projectId="p" />, data())
  expect(screen.queryByLabelText(/date/i)).toBeNull()
  await user.type(screen.getByLabelText('Text'), 'Move the door')
  await user.click(screen.getByRole('button', { name: '+ Add VO' }))
  expect(d.actions.addVo).toHaveBeenCalledWith('p', 'Move the door', 3)
  expect(screen.getByLabelText('Text')).toHaveValue('')
  d.actions.addVo.mockImplementation(() => { throw new Error('Type the VO text first') })
  await user.click(screen.getByRole('button', { name: '+ Add VO' }))
  expect(toast).toHaveBeenCalledWith('Type the VO text first')

  await user.click(row('VO 1').getByLabelText('Submission for VO 1'))
  expect(d.actions.setVoCheck).toHaveBeenCalledWith('p', expect.objectContaining(list[0]), 'sub', true)
  await user.click(row('VO 1').getByLabelText('Site Working Instruction for VO 1'))
  expect(d.actions.setVoCheck).toHaveBeenCalledWith('p', expect.objectContaining(list[0]), 'site', false)

  await user.click(row('VO 1').getByRole('button', { name: 'Edit VO 1' }))
  await user.type(screen.getByLabelText('Text of Extra wall in 1A'), ' and 2A')
  await user.click(row('VO 1').getByRole('button', { name: 'Close VO 1' }))
  expect(d.actions.saveVoText).toHaveBeenCalledWith('p', expect.objectContaining(list[0]), 'Extra wall in 1A and 2A')
  await user.click(row('VO 1').getByRole('button', { name: 'Edit VO 1' }))
  await user.click(screen.getByRole('button', { name: 'Remove' }))
  await user.click(screen.getByRole('button', { name: 'Tap again to remove VO 1' }))
  expect(d.actions.removeVo).toHaveBeenCalledWith('p', expect.objectContaining(list[0]))
})
test('who may only see the VO list cannot change it', () => {
  show(<Vo projectId="p" />, data({ role: 'manager', rules: { seeVo: true } }))
  expect(screen.queryByRole('button', { name: /Edit|Add/ })).toBeNull()
  expect(row('VO 2').getByLabelText('Approved for VO 2')).toBeDisabled()
  for (const box of row('VO 2').getAllByLabelText(/^(Submit|Approve)/)) expect(box).toBeDisabled()
})
test('a VO keeps its number, whatever comes before it in the list or is removed', () => {
  const of = (...all) => numbered(all).map((v) => [v.text, v.no])
  const old = { text: 'Old' }, a = { text: 'Move the door', no: 2 }, b = { text: 'Extra wall', no: 3 }
  expect(of(old, b, a)).toEqual([['Old', 1], ['Move the door', 2], ['Extra wall', 3]])
  expect(of(old, b)).toEqual([['Old', 1], ['Extra wall', 3]])
  expect(of(b, a)).toEqual([['Move the door', 2], ['Extra wall', 3]])
  expect(of({ text: 'Added by the version before' }, old, a)).toEqual([['Added by the version before', 1], ['Move the door', 2], ['Old', 3]])
  expect([[], numbered([old]), numbered([old, b])].map(nextNumber)).toEqual([1, 2, 4])
})
test('no VO yet', () => {
  show(<Vo projectId="p" />, makeData())
  expect(screen.getByText('No VO yet.')).toBeVisible()
})
test('leaving the screen while the text is still being typed saves it', async () => {
  const { user, data: d, rerender } = show(<Vo projectId="p" />, data())
  await user.click(row('VO 1').getByRole('button', { name: 'Edit VO 1' }))
  await user.type(screen.getByLabelText('Text of Extra wall in 1A'), ' MORE')
  expect(d.actions.saveVoText).not.toHaveBeenCalled()
  rerender(<p>Home</p>)
  expect(d.actions.saveVoText.mock.calls).toEqual([['p', expect.objectContaining(list[0]), 'Extra wall in 1A MORE']])
})
