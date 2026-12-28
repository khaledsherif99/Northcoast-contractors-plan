import { cleanup, screen, within } from '@testing-library/react'
import { expect, test } from 'vitest'
import StepsEverywhere from '../src/popups/StepsEverywhere.jsx'
import Unit from '../src/popups/Unit.jsx'
import { makeData, show } from './helpers.jsx'

const withTwo = (more) => {
  const data = makeData(more)
  Object.assign(data.works.p[3], { subs: { a: { name: 'Primer', order: 0 }, b: { name: 'Skim', order: 1 } }, subDone: ['a'] })
  return data
}
const openPlastering = async (data) => {
  const got = show(<Unit projectId="p" unitId="1A" onClose={() => {}} />, data)
  await got.user.click(screen.getByRole('button', { name: /^Plastering/ }))
  return got
}
const click = (user, name) => user.click(screen.getByRole('button', { name }))

test('a step with sub-steps opens instead of being ticked, and its sub-steps are ticked and added inside', async () => {
  const { user, data } = await openPlastering(withTwo())
  expect(screen.getByText('1 of 2 sub-steps')).toBeVisible()
  await click(user, 'Mark done: Final walls')
  expect(data.actions.setDone).not.toHaveBeenCalled()
  await click(user, 'Mark done: Skim')
  expect(data.actions.setSubDone).toHaveBeenCalledWith('p', data.works.p[3], expect.objectContaining({ id: 'b' }), true)
  await user.type(screen.getByLabelText('Add sub-step to Final walls'), 'Sand{Enter}')
  expect(data.actions.addSubs).toHaveBeenCalledWith('p', data.works.p[3], ['Sand'])
})
test.each([
  [{ tick: true }, ['Skim']],
  [{ irSubmit: true }, ['IR Submit']],
  [{ tick: true, irSubmit: true }, ['Skim', 'IR Submit']],
  [{ irSubmit: true, irApprove: true }, ['IR Submit', 'IR Approve']],
])('the sub-steps of the IR follow the rules of the IR: %o', async (rules, open) => {
  const data = makeData({ role: 'manager', rules: { tick: false, irSubmit: false, irApprove: false, ...rules } })
  Object.assign(data.works.p[3], { subs: Object.fromEntries(['Skim', 'IR Submit', 'IR Approve'].map((name, order) => ['x' + order, { name, order }])), subDone: [] })
  const { user } = await openPlastering(data)
  await user.click(screen.getByRole('button', { name: /^Final walls/ }))
  const subs = within(screen.getByRole('group', { name: 'Sub-steps of Final walls' }))
  expect(subs.queryAllByRole('button', { name: /^Mark done/ }).map((b) => b.getAttribute('aria-label'))).toEqual(open.map((n) => 'Mark done: ' + n))
})
test('a step with only the IR under it is ticked by itself, and what is missing of the IR shows in the list and on the step', async () => {
  const data = makeData()
  const steps = data.works.p.filter((x) => x.unitId === '1A' && x.tradeId === data.works.p[3].tradeId)
  steps.forEach((w, i) => Object.assign(w, { done: i > 0, subs: { s: { name: 'IR Submit', order: 0 }, a: { name: 'IR Approve', order: 1 } }, subDone: i > 1 ? ['s'] : [] }))
  const { user } = show(<Unit projectId="p" unitId="1A" onClose={() => {}} />, data)
  const row = screen.getByRole('button', { name: /^Plastering/ })
  expect(row).toHaveTextContent('IR Submit and Approve required')
  await user.click(row)
  const step = (w) => within(screen.getByRole('group', { name: w.step }))
  expect(step(steps[0]).queryByText(/required/)).toBeNull()
  expect(step(steps[1]).getByText('IR Submit and Approve required')).toBeVisible()
  expect(step(steps[2]).getByText('IR Approve required')).toBeVisible()
  await click(user, 'Mark done: ' + steps[0].step)
  expect(data.actions.setDone).toHaveBeenCalledWith('p', steps[0], true)
})
test('the electric first fix asks for the IR once: in its sub-steps when it has them there, unless an approval must be taken back', async () => {
  const ir = { s: { name: 'IR Submit', order: 0 }, a: { name: 'IR Approved', order: 1 } }
  for (const [more, boxes] of [[{}, 1], [{ subs: { x: { name: 'Pipes', order: 0 } } }, 1], [{ subs: ir }, 0], [{ subs: ir, subDone: ['s', 'a'], done: true, irSubmitted: true, irApproved: true }, 1]]) {
    const data = makeData()
    const step = data.works.p[3]
    data.trades.p.find((t) => t.id === step.tradeId).name = 'Electric'
    Object.assign(step, { step: 'First fix', ...more })
    for (const w of data.works.p) if (w !== step && w.tradeId === step.tradeId) w.step = 'Other'
    const { user } = show(<Unit projectId="p" unitId="1A" onClose={() => {}} />, data)
    await user.click(screen.getByRole('button', { name: /^Electric/ }))
    expect(screen.queryAllByLabelText('IR submitted')).toHaveLength(boxes)
    cleanup()
  }
})
test('editing renames, moves and removes steps and sub-steps in place', async () => {
  const { user, data } = await openPlastering(withTwo())
  await click(user, 'Edit steps')
  expect(screen.getByRole('button', { name: 'Move First fix up' })).toBeDisabled()
  await click(user, 'Move Final walls up')
  expect(data.actions.moveStep.mock.calls[0].slice(2)).toEqual([data.works.p[3], -1])
  await click(user, 'Move Primer down')
  expect(data.actions.moveSub).toHaveBeenCalledWith('p', data.works.p[3], expect.objectContaining({ id: 'a' }), 1)
  const field = screen.getByDisplayValue('Skim')
  await user.clear(field)
  await user.type(field, 'Skim coat{Enter}')
  expect(data.actions.renameSub.mock.calls[0][3]).toBe('Skim coat')
  await click(user, 'Remove Primer')
  expect(data.actions.removeSub).not.toHaveBeenCalled()
  await click(user, 'Tap again')
  expect(data.actions.removeSub).toHaveBeenCalled()
  await click(user, 'Finish editing')
  expect(screen.getByRole('button', { name: 'Mark done: Final walls' })).toBeVisible()
})
test('a supervisor ticks sub-steps but cannot edit them', async () => {
  const { user } = await openPlastering(withTwo({ role: 'supervisor' }))
  expect(screen.queryByRole('button', { name: 'Edit steps' })).toBeNull()
  await user.click(screen.getByRole('button', { name: /^Final walls/ }))
  expect(screen.getByRole('button', { name: 'Mark done: Skim' })).toBeVisible()
  expect(screen.queryByLabelText(/^Add sub-step/)).toBeNull()
})
test('everywhere: says how many, warns about finished works, and asks twice', async () => {
  const data = makeData()
  const added = { ...data.works.p[0], step: 'First fix', done: false, subs: { a: { name: 'Pipes', order: 0 } } }
  data.actions.addEverywhere.mockReturnValue([{ id: added.id, kind: 'split', step: 'First fix', done: true, subs: { a: 'Pipes' } }])
  data.actions.undoEverywhere.mockReturnValue({ undone: 1, kept: 0, open: 0 })
  const { user, toast, rerender } = show(<StepsEverywhere projectId="p" onClose={() => {}} />, data)
  await user.type(screen.getByLabelText(/^Step,/), 'First fix')
  await user.type(screen.getByLabelText(/^Sub-steps/), 'Pipes{Enter}{Enter}Wires')
  expect(screen.getByText('Block works is finished in 1 villa and will open again there.')).toBeVisible()
  await click(user, 'Add to 1 villa')
  expect(data.actions.addEverywhere).not.toHaveBeenCalled()
  await click(user, 'Tap again to add to 1 villa')
  expect(data.actions.addEverywhere).toHaveBeenCalledWith('p', data.trades.p[0], 'First fix', ['Pipes', 'Wires'], false)
  expect(toast).toHaveBeenCalledWith('Added to 1 villa')
  // still there after closing and opening the popup
  rerender(<StepsEverywhere key="again" projectId="p" onClose={() => {}} />, { ...data, works: { p: [added, ...data.works.p.slice(1)] } })
  expect(screen.getByText('First fix (Pipes, Wires) in Block works')).toBeVisible()
  await click(user, 'Undo in 1 villa')
  expect(data.actions.undoEverywhere).not.toHaveBeenCalled()
  await click(user, 'Tap again to undo in 1 villa')
  expect(data.actions.undoEverywhere.mock.calls[0].slice(0, 2)).toEqual(['p', 'First fix (Pipes, Wires) in Block works'])
  expect(toast).toHaveBeenCalledWith('Undone in 1 villa')
  expect(screen.queryByText('Last added from this device')).toBeNull()
})
test('everywhere, with only the right to sub-steps: only steps that are there', async () => {
  const { user } = show(<StepsEverywhere projectId="p" onClose={() => {}} />, makeData({ role: 'manager', rules: { steps: false } }))
  await user.selectOptions(screen.getByLabelText('Work'), 'Plastering')
  expect(within(screen.getByLabelText('Step')).getAllByRole('option').map((o) => o.textContent)).toEqual(['Choose a step', 'First fix', 'Final ceiling', 'Final walls'])
  await user.selectOptions(screen.getByLabelText('Step'), 'Final walls')
  await user.type(screen.getByLabelText(/^Sub-steps/), 'Pipes')
  expect(screen.getByRole('button', { name: 'Add to 1 villa' })).toBeVisible()
})
