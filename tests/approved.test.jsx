import { screen } from '@testing-library/react'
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
