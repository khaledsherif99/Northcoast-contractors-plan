import { screen, within } from '@testing-library/react'
import { expect, test, vi } from 'vitest'
import Unit from '../src/popups/Unit.jsx'
import { makeData, show } from './helpers.jsx'

const WHY = 'Take back the IR approval first'
const refuse = () => { throw new Error(WHY) }

test('an approved work or step says why it cannot be unticked', async () => {
  const data = makeData()
  data.actions.setDone = vi.fn(refuse)
  const { user, toast } = show(<Unit projectId="p" unitId="1A" onGo={vi.fn()} onClose={() => {}} />, data)
  const tick = (text) => screen.getAllByText(text, { selector: '.nm .n' }).at(-1).closest('.rr').querySelector('button')
  await user.click(tick('Block works'))
  expect(toast).toHaveBeenCalledWith(WHY)
  await user.click(screen.getByRole('button', { name: /^Plastering/ }))
  await user.click(tick('Final walls'))
  expect(data.actions.setDone).toHaveBeenCalledTimes(2)
  expect(toast).toHaveBeenCalledTimes(2)
})

test.each([
  ['the step', 'Electric', 'First fix A'],
  ['the work', 'Power', 'First fix'],
])('after a new name for %s, an approved IR can still be taken back', async (_, trade, step) => {
  const data = makeData()
  data.trades.p[1].name = trade
  Object.assign(data.works.p[1], { step, done: true, irSubmitted: true, irApproved: true })
  const { user } = show(<Unit projectId="p" unitId="1A" onGo={vi.fn()} onClose={() => {}} />, data)
  await user.click(screen.getByRole('button', { name: new RegExp('^' + trade) }))
  expect(screen.getAllByLabelText('IR approved')).toHaveLength(1) // not on the other steps
  await user.click(within(screen.getByRole('group', { name: step })).getByLabelText('IR approved'))
  expect(data.actions.setIr).toHaveBeenCalledWith('p', expect.objectContaining({ step }), 'irApproved', false)
})
test('without an approval, the boxes still go with the name', async () => {
  const data = makeData()
  data.trades.p[1].name = 'Electric'
  Object.assign(data.works.p[1], { step: 'First fix A', irSubmitted: true, irApproved: false })
  const { user } = show(<Unit projectId="p" unitId="1A" onGo={vi.fn()} onClose={() => {}} />, data)
  await user.click(screen.getByRole('button', { name: /^Electric/ }))
  expect(screen.queryByLabelText('IR approved')).toBeNull()
})
