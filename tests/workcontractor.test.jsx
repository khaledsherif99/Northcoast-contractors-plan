import { screen, within } from '@testing-library/react'
import { expect, test } from 'vitest'
import { checkBackup, encodeDocs } from '../src/logic/backup.js'
import { usesOf } from '../src/logic/contractors.js'
import { addItem, changesOf, masterOf, pickContractor, removeItem, renameItem, wordsOf } from '../src/logic/master.js'
import { planMaster } from '../src/logic/masterPlan.js'
import { planMasterUndo } from '../src/logic/masterUndo.js'
import Contractors from '../src/popups/Contractors.jsx'
import Unit from '../src/popups/Unit.jsx'
import MasterPlan from '../src/screens/MasterPlan.jsx'
import { makeData, show, work } from './helpers.jsx'
import { useState } from 'react'

const plan = (data, edit, targets, choices) => {
  const before = masterOf(data)
  return planMaster({ before, after: edit(before), data, targets: new Set(targets), choices })
}
const ALL = ['p/1A', 'p/2A']
const got = (p) => p.works.map((x) => [x.unitId, x.step, x.contractorIds])
/** Plastering also in 2A: First fix half ticked with c1, Final walls empty. */
const world = (more) => {
  const data = makeData(more)
  data.works.p.push(
    work('2A', 'plas', { id: 'h', step: 'First fix', contractorIds: ['c1'], subs: { a: { name: 'A', order: 0 }, b: { name: 'B', order: 1 } }, subDone: ['a'] }),
    work('2A', 'plas', { id: 'e', step: 'Final walls' }),
  )
  return data
}
const pick = (ids) => (m) => pickContractor(m, 'plastering', ids)

test('finished steps stay, empty ones move, and units with another contractor are asked about', () => {
  const data = world()
  const p = plan(data, pick(['c2']), ALL)
  expect(got(p)).toEqual([['1A', 'Final walls', ['c2']], ['2A', 'Final walls', ['c2']]])
  expect(p.notes).toMatchObject([{ kind: 'contractor', names: ['c1'], places: ['p/2A'] }])
  expect(p.finished).toBe(1)
  expect(p.ticks).toBe(0)
  expect(p.trades).toMatchObject([{ trade: { id: 'plas' }, contractorIds: ['c2'] }])
  const all = plan(data, pick(['c2']), ALL, { [p.notes[0].key]: true })
  expect(got(all)).toContainEqual(['2A', 'First fix', ['c2']]) // half ticked is not finished
  expect(all.moves.find((m) => m.from[0] === 'c1')).toMatchObject({ to: ['c2'], places: ['p/2A'] })
})
test('some units only: the default stays', () => {
  const p = plan(world(), pick(['c2']), ['p/1A'])
  expect(got(p)).toEqual([['1A', 'Final walls', ['c2']]])
  expect([p.trades, p.defaults]).toEqual([[], []])
})
test('a unit that follows the default moves without a question', () => {
  const data = world()
  data.trades.p[1].contractorIds = ['c1']
  const p = plan(data, pick(['c2']), ALL)
  expect(p.notes).toEqual([])
  expect(got(p)).toHaveLength(3)
})
test('a choice goes together with a rename, a new step, a new work and a delete', () => {
  const data = world()
  const p = plan(data, (m) => pickContractor(addItem(renameItem(m, [], 'plastering', 'Plaster'), ['plastering'], 'Curing'), 'plastering', ['c2']), ALL)
  expect(p.works.filter((x) => x.step === 'Curing').map((x) => x.contractorIds)).toEqual([['c2'], ['c2']])
  expect(p.trades).toMatchObject([{ name: 'Plaster', contractorIds: ['c2'] }])
  const fresh = plan(data, (m) => { const x = addItem(m, [], 'Roof'); return pickContractor(x, x.at(-1).id, ['c1']) }, ALL)
  expect(got(fresh)).toEqual([['1A', '', ['c1']], ['2A', '', ['c1']]])
  expect(fresh.trades).toMatchObject([{ trade: null, name: 'Roof', contractorIds: ['c1'] }])
  expect(plan(data, (m) => removeItem(pick(['c2'])(m), [], 'plastering'), ALL).defaults).toEqual([])
})
test('a new step in the master takes the default', () => {
  const data = world()
  data.trades.p[1].contractorIds = ['c1']
  expect(got(plan(data, (m) => addItem(m, ['plastering'], 'Curing'), ['p/1A']))).toEqual([['1A', 'Curing', ['c1']]])
})
test('a project without the work gets nothing', () => {
  const data = world()
  data.projects.push({ id: 'q', name: 'Beta', unitWord: 'villa' })
  data.units.q = [{ id: 'x', label: 'x' }]
  data.trades.q = []
  data.works.q = []
  expect(plan(data, pick(['c2']), ['q/x'])).toMatchObject({ works: [], trades: [], defaults: [] })
})
test('undo restores the default, unless it was changed since', () => {
  const data = world()
  const t = { p: 'p', id: 'plas', was: { name: 'Plastering', order: 1, weight: 5 }, now: { name: 'Plastering', order: 1, weight: 5, contractorIds: ['c2'] } }
  data.trades.p[1].contractorIds = ['c2']
  expect(planMasterUndo({ works: [], trades: [t] }, data).trades).toEqual([{ p: 'p', id: 'plas', change: { contractorIds: [] } }])
  data.trades.p[1].contractorIds = ['c1']
  expect(planMasterUndo({ works: [], trades: [t] }, data).trades).toEqual([])
})
test('the words for History, and where a contractor is used', () => {
  const data = world()
  const before = masterOf(data)
  expect(wordsOf(changesOf(before, pick(['c2'])(before)), data.contractors)).toBe('contractor of Plastering: Bob Roy')
  expect(usesOf('c1', data)).toMatchObject([{ trade: 'Block works', steps: 0, finished: 1 }, { trade: 'Plastering', units: ['2A'], steps: 1, finished: 1 }])
})
test('a backup keeps scope and defaults', () => {
  const file = (data) => JSON.stringify(encodeDocs([{ path: 'contractors/c', data: { name: 'A', ...data } }, { path: 'projects/p/trades/t', data: { name: 'T', order: 0, weight: 1, contractorIds: ['c'] } }]))
  expect(checkBackup(file({ scope: 'Tiles', deleted: true })).ok).toBe(true)
  expect(checkBackup(file({ scope: 5 })).ok).toBe(false)
})

const unit = (data) => show(<Unit projectId="p" unitId="2A" onClose={() => {}} />, data)
test('in a unit: the icon opens the list, a choice is saved, and a new contractor is added in place', async () => {
  const data = world()
  data.actions.addContractor.mockReturnValue('c9')
  const { user } = unit(data)
  const icon = screen.getByRole('button', { name: 'Change contractor of Plastering' })
  await user.click(icon)
  await user.click(within(screen.getByRole('group', { name: 'Contractor of Plastering' })).getByRole('button', { name: 'Bob Roy' }))
  expect(data.actions.setWorkContractors).toHaveBeenCalledWith('p', expect.objectContaining({ tradeId: 'plas' }), ['c2'])
  await user.click(icon)
  await user.type(screen.getByRole('searchbox'), 'Zed')
  await user.click(screen.getByRole('button', { name: '+ New contractor' }))
  await user.type(screen.getByLabelText('Scope of work'), 'Tiles')
  await user.click(screen.getByRole('button', { name: 'Add contractor' }))
  expect(data.actions.addContractor).toHaveBeenCalledWith('Zed', 'Tiles')
  expect(data.actions.setWorkContractors).toHaveBeenLastCalledWith('p', expect.anything(), ['c9'])
})
test('in a unit: only what differs is marked, and Reset gives the default', async () => {
  const data = world()
  expect(unit(data).user && screen.queryByText('Not as master')).toBeNull()
  data.trades.p[1].contractorIds = ['c2']
  const { user } = unit(data)
  expect(screen.getAllByText('Not as master')).toHaveLength(1)
  await user.click(screen.getByRole('button', { name: 'Reset Plastering to master' }))
  expect(data.actions.setWorkContractors).toHaveBeenCalledWith('p', expect.objectContaining({ tradeId: 'plas' }), ['c2'])
})
test('in a unit: the row shows who has the work now, not who finished a step', () => {
  const data = world()
  data.works.p.push(work('2A', 'plas', { step: 'Mesh', done: true, contractorIds: ['c2'] }))
  unit(data)
  expect(screen.getByRole('button', { name: /^PlasteringAnn Lee/ })).toBeVisible()
})
test('a supervisor sees the mark but no icon', () => {
  const data = world({ role: 'supervisor' })
  data.trades.p[1].contractorIds = ['c2']
  unit(data)
  expect(screen.getByText('Not as master')).toBeVisible()
  expect(screen.queryByRole('button', { name: /^(Change contractor|Reset .* master)/ })).toBeNull()
})
test('delete lists the works and needs an answer', async () => {
  const data = world()
  const { user } = show(<Contractors onClose={() => {}} />, data)
  await user.click(screen.getByRole('button', { name: 'Ann Lee' }))
  await user.click(screen.getByRole('button', { name: 'Delete Ann Lee' }))
  expect(within(screen.getByRole('region', { name: 'Works that use it' })).getByText('Plastering')).toBeInTheDocument()
  const button = screen.getByRole('button', { name: 'Delete contractor' })
  expect(button).toBeDisabled()
  await user.selectOptions(screen.getByRole('combobox'), 'Bob Roy')
  await user.click(button)
  expect(data.actions.removeContractor).toHaveBeenCalledWith(data.contractors[0], 'c2')
})
test('a manager can rename but not delete; a deleted contractor is not offered', async () => {
  const data = world({ role: 'manager' })
  data.contractors[1].deleted = true
  const { user } = show(<Contractors onClose={() => {}} />, data)
  expect(screen.queryByText('Bob Roy')).toBeNull()
  await user.click(screen.getByRole('button', { name: 'Ann Lee' }))
  expect(screen.queryByRole('button', { name: /^Delete/ })).toBeNull()
})
function Master() {
  const [draft, setDraft] = useState(null)
  return <MasterPlan draft={draft} onDraft={setDraft} />
}
test('in the master: choose, see the preview, apply', async () => {
  localStorage.clear()
  const data = world()
  data.actions.applyMaster.mockReturnValue({ trades: [], works: [] })
  const { user } = show(<Master />, data)
  await user.click(screen.getByRole('button', { name: 'Change contractor of Plastering' }))
  await user.click(screen.getByRole('button', { name: 'Bob Roy' }))
  await user.click(screen.getByRole('button', { name: 'Choose units' }))
  await user.click(screen.getByRole('checkbox', { name: /All of Alpha/ }))
  const box = screen.getByRole('region', { name: 'What will change' })
  expect(box).toHaveTextContent('Plastering: none → Bob RoyAlpha: 1A, 2A')
  expect(box).toHaveTextContent('Default of Plastering in Alpha: none → Bob Roy')
  await user.click(screen.getByRole('radio', { name: 'Change them too' }))
  expect(box).toHaveTextContent('Plastering: Ann Lee → Bob RoyAlpha: 2A')
  await user.click(screen.getByRole('button', { name: 'Apply to 2 units' }))
  await user.click(screen.getByRole('button', { name: 'Tap again to apply to 2 units' }))
  expect(data.actions.applyMaster.mock.calls[0][1]).toBe('contractor of Plastering: Bob Roy (2 units)')
})
