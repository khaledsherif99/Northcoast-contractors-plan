import { screen, within } from '@testing-library/react'
import { beforeEach, expect, test } from 'vitest'
import { Main } from '../src/App.jsx'
import { addItem, changesOf, masterOf, moveItem, removeItem, renameItem } from '../src/logic/master.js'
import { planMaster } from '../src/logic/masterPlan.js'
import { navigate } from '../src/ui/history.js'
import { makeData, show, work } from './helpers.jsx'

/** Alpha: four units with Electric > First fix, Second fix. Beta: one unit with Electrical, no steps. */
function world() {
  const unit = (id) => ({ id, label: id, title: 'Unit ' + id, rect: { x: 0, y: 0, w: 50, h: 50 }, pm: [], sup: [] })
  const works = ['1', '2', '3', '4'].flatMap((u) => [
    work(u, 'el', { id: u + 'a', step: 'First fix', order: 0, done: u === '1' }),
    work(u, 'el', { id: u + 'b', step: 'Second fix', order: 1 }),
    work(u, 'pa', { id: u + 'p', done: u === '2' }),
  ])
  works.push(work('4', 'el', { id: '4x', step: 'Own step', order: 2, done: true }))
  const more = {
    projects: [{ id: 'a', name: 'Alpha', unitWord: 'villa' }, { id: 'b', name: 'Beta', unitWord: 'villa' }],
    units: { a: ['1', '2', '3', '4'].map(unit), b: [unit('9')] },
    trades: { a: [{ id: 'el', name: 'Electric', weight: 1, order: 0 }, { id: 'pa', name: 'Painting', weight: 1, order: 1 }], b: [{ id: 'eb', name: 'Electrical', weight: 1, order: 0 }] },
    works: { a: works, b: [work('9', 'eb', { id: '9e', contractorIds: ['c1'] })] },
  }
  const data = makeData(more)
  return { data, before: masterOf(data) }
}
const A = ['a/1', 'a/2', 'a/3', 'a/4']
const plan = ({ data, before }, after, targets, choices) => planMaster({ before, after, data, targets: new Set(targets), choices })
const kinds = (p) => p.notes.map((n) => n.kind)
const el = ['electric']

test('nothing changed, or nothing chosen, writes nothing', () => {
  const w = world()
  const same = plan(w, w.before, [...A, 'b/9'])
  expect([same.trades, same.works, same.removed, same.notes, same.ticks]).toEqual([[], [], [], [], 0])
  expect(plan(w, removeItem(w.before, [], 'electric'), []).removed).toEqual([])
})
test('a new step goes unticked into the chosen units only, and leaves the other steps alone', () => {
  const w = world()
  const after = addItem(w.before, el, 'Test')
  const p = plan(w, after, ['a/1', 'a/2'])
  expect(p.works).toMatchObject([
    { unitId: '1', tradeName: 'Electric', work: null, step: 'Test', order: 2, subs: [], done: false },
    { unitId: '2', work: null, step: 'Test', order: 2 },
  ])
  expect(p.hits.get(changesOf(w.before, after)[0].key).places.size).toBe(2)
  expect(p.removed).toEqual([])
})
test('a rename changes only the name, and a work is renamed in its whole project', () => {
  const w = world()
  const p = plan(w, renameItem(renameItem(w.before, el, 'first fix', 'تأسيس'), [], 'painting', 'Paint'), ['a/1'])
  expect(p.works).toMatchObject([{ work: { id: '1a' }, step: 'تأسيس', order: 0, done: true }])
  expect(p.trades).toMatchObject([{ trade: { id: 'pa' }, name: 'Paint', order: 1 }])
  expect(p.notes.find((n) => n.kind === 'outside').places).toEqual(['a/2', 'a/3', 'a/4'])
  expect(p.notes.find((n) => n.kind === 'ir').places).toEqual(['a/1'])
})
test('two spellings in two projects can become one, but not inside one project', () => {
  const w = world()
  const after = renameItem(w.before, [], 'electrical', 'Electric')
  expect(plan(w, after, ['b/9']).trades).toMatchObject([{ projectId: 'b', trade: { id: 'eb' }, name: 'Electric' }])
  expect(() => renameItem(w.before, [], 'painting', 'Electric')).toThrow('already in the list')
  expect(() => addItem(w.before, [], 'Electric')).toThrow('already in the list')
})
test('names swapped in one go do not get mixed up', () => {
  const w = world()
  let after = renameItem(w.before, el, 'first fix', 'x')
  after = renameItem(after, el, 'second fix', 'First fix')
  after = renameItem(after, el, 'first fix', 'Second fix')
  expect(plan(w, after, ['a/1']).works).toMatchObject([{ work: { id: '1a' }, step: 'Second fix' }, { work: { id: '1b' }, step: 'First fix' }])
})
test('deleting a work counts ticks and asks about a step of the unit’s own', () => {
  const w = world()
  const after = removeItem(w.before, [], 'electric')
  const keep = plan(w, after, A)
  expect(keep.notes).toMatchObject([{ kind: 'own', names: ['Own step'], places: ['a/4'] }])
  expect(keep.removed.map((r) => r.work.id)).not.toContain('4x')
  expect(keep.removed).toHaveLength(8)
  expect(keep.ticks).toBe(1)
  expect(keep.trades).toEqual([])
  const all = plan(w, after, A, { [keep.notes[0].key]: true })
  expect(all.removed).toHaveLength(9)
  expect(all.ticks).toBe(2)
  expect(all.trades).toMatchObject([{ trade: { id: 'el' }, remove: true }])
})
test('an approved step is not deleted, alone or with its work, and the popup says so', async () => {
  const w = world()
  Object.assign(w.data.works.a.find((x) => x.id === '1a'), { irSubmitted: true, irApproved: true })
  w.before = masterOf(w.data)
  const step = plan(w, removeItem(w.before, el, 'first fix'), A)
  expect(step.removed.map((r) => r.work.id)).toEqual(['2a', '3a', '4a'])
  expect(step.works).toEqual([])
  expect(step.ticks).toBe(0)
  expect(step.notes).toMatchObject([{ kind: 'kept', names: ['First fix'], places: ['a/1'] }])
  const whole = plan(w, removeItem(w.before, [], 'electric'), ['a/1'])
  expect(whole.removed.map((r) => r.work.id)).toEqual(['1b'])
  expect(whole.trades).toEqual([]) // the work keeps its name
  expect(kinds(whole)).toEqual(['kept'])

  localStorage.clear()
  navigate(null)
  const { user } = show(<Main />, w.data)
  await user.click(screen.getByRole('button', { name: 'Master Plan' }))
  await user.click(screen.getByRole('button', { name: /^Electric/ }))
  const edit = within(screen.getByRole('group', { name: 'Edit First fix' }))
  await user.click(edit.getByRole('button', { name: 'Remove First fix' }))
  await user.click(edit.getByRole('button', { name: 'Tap again' }))
  await user.click(screen.getByRole('button', { name: 'Choose units' }))
  const popup = within(screen.getByRole('dialog', { name: 'Where should this go?' }))
  await user.click(popup.getByRole('button', { name: '1' }))
  expect(popup.getByText(/Not deleted here, because the IR is approved/)).toBeVisible()
  expect(popup.queryByRole('button', { name: /^Apply/ })).toBeNull() // nothing left to do there
  await user.click(popup.getByRole('button', { name: '2' }))
  expect(popup.getByRole('button', { name: 'Apply to 1 unit' })).toBeVisible()
})
test('the last step deleted leaves the work, with its contractor and dates', () => {
  const w = world()
  const after = removeItem(removeItem(w.before, el, 'first fix'), el, 'second fix')
  const p = plan(w, after, ['a/1'])
  expect(p.removed.map((r) => r.work.id)).toEqual(['1a'])
  expect(p.works).toMatchObject([{ work: { id: '1b' }, step: '', done: false }])
  expect(p.ticks).toBe(1)
})
test('a unit without the work is asked about, and gets only what was added', () => {
  const w = world()
  const after = addItem(w.before, [...el, 'first fix'], 'Pipes')
  const p = plan(w, after, ['a/2', 'b/9'])
  expect(p.notes).toMatchObject([{ kind: 'missing', path: ['Electric'], names: ['First fix › Pipes'], places: ['b/9'] }])
  expect(p.works).toMatchObject([{ work: { id: '2a' }, subs: [{ id: null, name: 'Pipes', done: false }] }])
  const both = plan(w, after, ['a/2', 'b/9'], { [p.notes[0].key]: true })
  expect(both.works[1]).toMatchObject({ projectId: 'b', tradeName: 'Electric', work: null, step: 'First fix', subs: [{ name: 'Pipes' }] })
  expect(both.trades).toMatchObject([{ projectId: 'b', trade: null, name: 'Electric', order: 1 }])
})
test('a work without steps becomes the first new step and keeps its contractor; a finished one opens again', () => {
  const w = world()
  const p = plan(w, addItem(addItem(w.before, ['painting'], 'Primer'), ['painting'], 'Coat'), ['a/2'])
  expect(p.works).toMatchObject([{ work: { id: '2p' }, step: 'Primer', done: false }, { work: null, step: 'Coat' }])
  expect(p.works[1].order).toBeGreaterThan(p.works[0].order)
  expect(p.opens).toBe(1)
})
test('sub-steps: ticks stay on what is not touched, and an approved step is left alone', () => {
  const w = world()
  w.data.works.a[0] = { ...w.data.works.a[0], done: false, subs: { s: { name: 'S', order: 0 }, t: { name: 'T', order: 1 } }, subDone: ['s'] }
  w.data.works.a[3] = { ...w.data.works.a[3], irSubmitted: true, irApproved: true, done: true }
  w.before = masterOf(w.data)
  const steps = [...el, 'first fix']
  const p = plan(w, addItem(renameItem(removeItem(w.before, steps, 't'), steps, 's', 'S2'), steps, 'New'), ['a/1', 'a/2'])
  expect(p.works).toHaveLength(1)
  expect(p.works[0].subs).toEqual([{ id: 's', name: 'S2', order: 0, done: true }, { id: null, name: 'New', order: 1, done: false }])
  expect(kinds(p)).toEqual(['approved'])
})
test('a new order is used, except where a unit has its own', () => {
  const w = world()
  for (const u of ['1', '2', '3']) w.data.works.a.push(work(u, 'el', { id: u + 'c', step: 'Third', order: 2 }))
  w.data.works.a.find((x) => x.id === '3a').order = 1
  w.data.works.a.find((x) => x.id === '3b').order = 0
  w.before = masterOf(w.data)
  const names = (list) => list.map((x) => x.name ?? x.step).filter((x) => x !== 'Own step')
  expect(names(w.before[0].items)).toEqual(['First fix', 'Second fix', 'Third'])
  const after = moveItem(moveItem(w.before, el, 'third', -1), el, 'third', -1) // past “Own step” too
  const stepsIn = (p, u) => names(w.data.works.a.filter((x) => x.unitId === u && x.tradeId === 'el')
    .map((x) => ({ step: x.step, order: p.works.find((y) => y.work === x)?.order ?? x.order })).sort((a, b) => a.order - b.order))
  const p = plan(w, after, A)
  expect(p.notes).toMatchObject([{ kind: 'order', places: ['a/3'] }])
  expect(stepsIn(p, '1')).toEqual(['First fix', 'Third', 'Second fix'])
  expect(stepsIn(p, '3')).toEqual(['Second fix', 'First fix', 'Third'])
  expect(p.works.every((x) => x.step === x.work.step && x.done === x.work.done)).toBe(true)
  const all = plan(w, after, A, { [p.notes[0].key]: true })
  expect(stepsIn(all, '3')).toEqual(['First fix', 'Third', 'Second fix'])
})
test('works get a new order in their project', () => {
  const w = world()
  const after = moveItem(moveItem(w.before, [], 'painting', -1), [], 'painting', -1)
  expect(plan(w, after, ['a/1']).trades.map((t) => [t.trade.id, t.order])).toEqual([['pa', 0], ['el', 1]])
})
test('a colleague’s step with the new name is not doubled', () => {
  const w = world()
  w.data.works.a.push(work('1', 'el', { step: 'Third', order: 3 }))
  const p = plan(w, addItem(renameItem(w.before, el, 'second fix', 'third'), el, 'Fourth'), ['a/1'])
  expect(kinds(p)).toEqual(['taken'])
  expect(p.works.map((x) => x.step)).toEqual(['Fourth'])
})

beforeEach(() => navigate(null))
const waiting = () => screen.queryByRole('region', { name: 'Changes waiting' })
test('the popup shows what happens in the units chosen, and saves nothing', async () => {
  const { data } = world()
  data.works.a = data.works.a.filter((w) => !(w.unitId === '3' && w.tradeId === 'el')) // a unit without this work
  const { user } = show(<Main />, data)
  await user.click(screen.getByRole('button', { name: 'Master Plan' }))
  await user.click(screen.getByRole('button', { name: /^Electric/ }))
  await user.type(screen.getByLabelText('New step in Electric'), 'Test{Enter}')
  await user.click(screen.getByRole('button', { name: 'Choose units' }))
  const popup = within(screen.getByRole('dialog', { name: 'Where should this go?' }))
  expect(popup.getByText('Choose units to see what will change there.')).toBeVisible()
  await user.click(popup.getByRole('button', { name: '2' }))
  expect(popup.getByText(/Add/, { selector: 'li' })).toHaveTextContent('Add Electric › Test in 1 unit')
  expect(popup.queryByText(/Beta/)).toBeNull()
  await user.click(popup.getByRole('checkbox', { name: /All of Alpha/ }))
  expect(popup.getByText('Alpha: 3')).toBeVisible()
  expect(popup.getByRole('radio', { name: 'Leave these units as they are' })).toBeChecked()
  await user.click(popup.getByRole('radio', { name: 'Add it there too' }))
  expect(popup.getByText(/Add/, { selector: 'li' })).toHaveTextContent('Add Electric › Test in 4 units')
  expect(Object.keys(data.actions)).toEqual([])
})
test('Apply asks again, warns about ticks, and leaves an Undo that survives leaving the screen', async () => {
  localStorage.clear()
  const { data } = world()
  data.actions.applyMaster.mockReturnValue({ trades: [], works: [{ p: 'a', id: '1a', was: { ...data.works.a[0], id: undefined }, now: null }] })
  data.actions.undoMaster.mockReturnValue({ units: 1, kept: 0, names: [] })
  const { user, toast, rerender } = show(<Main />, data)
  await user.click(screen.getByRole('button', { name: 'Master Plan' }))
  await user.click(screen.getByRole('button', { name: /^Electric/ }))
  const remove = within(screen.getByRole('group', { name: 'Edit First fix' }))
  await user.click(remove.getByRole('button', { name: 'Remove First fix' }))
  await user.click(remove.getByRole('button', { name: 'Tap again' }))
  await user.click(screen.getByRole('button', { name: 'Choose units' }))
  await user.click(screen.getByRole('checkbox', { name: /All of Alpha/ }))
  await user.click(screen.getByRole('button', { name: 'Apply to 4 units' }))
  expect(data.actions.applyMaster).not.toHaveBeenCalled()
  await user.click(screen.getByRole('button', { name: 'Tap again to delete in 4 units, with 1 tick' }))
  expect(data.actions.applyMaster.mock.calls[0][0].removed).toHaveLength(4)
  expect(toast).toHaveBeenCalledWith('Applied to 4 units')
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(waiting()).toBeNull()
  rerender(<Main />, { ...data, works: { ...data.works, a: data.works.a.filter((x) => x.step !== 'First fix') } })
  await user.click(screen.getByRole('button', { name: '⌂ Home' }))
  await user.click(screen.getByRole('button', { name: 'Master Plan' }))
  expect(screen.getByText('deleted Electric › First fix (4 units)')).toBeVisible()
  await user.click(screen.getByRole('button', { name: 'Undo' }))
  await user.click(screen.getByRole('button', { name: 'Tap again to undo' }))
  expect(data.actions.undoMaster).toHaveBeenCalled()
  expect(screen.queryByText('Last applied from this device')).toBeNull()
})
test('each project has its own part, and its own waiting changes', async () => {
  const { user } = show(<Main />, world().data)
  await user.click(screen.getByRole('button', { name: 'Master Plan' }))
  const work = (name) => screen.queryByRole('button', { name })
  await user.type(screen.getByLabelText('New work'), 'Waterproofing{Enter}')
  expect(screen.getByRole('button', { name: 'Change order' })).toBeDisabled() // not while changes wait
  await user.click(screen.getByRole('button', { name: 'Beta' }))
  expect(work(/^Electrical/)).toBeVisible()
  expect(work(/^Painting/)).toBeNull()
  expect(work(/^Waterproofing/)).toBeNull()
  expect(waiting()).toBeNull()
  await user.click(screen.getByRole('button', { name: /^Alpha/ }))
  expect(work(/^Waterproofing/)).toBeVisible()
  expect(waiting()).toBeVisible()
})
