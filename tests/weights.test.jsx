import { screen } from '@testing-library/react'
import { expect, test } from 'vitest'
import Weights from '../src/popups/Weights.jsx'
import { makeData, show } from './helpers.jsx'

const start = (data = makeData()) => show(<Weights projectId="p" onClose={() => {}} />, data)

test('shows the share each weight gives', () => {
  start()
  expect(screen.getAllByTestId('share').map((e) => e.textContent)).toEqual(['30%', '50%', '20%'])
})
test('saves a new weight', async () => {
  const { user, data } = start()
  const input = screen.getByLabelText('Painting')
  await user.clear(input)
  await user.type(input, '4{Enter}')
  expect(data.actions.setWeight).toHaveBeenCalledWith('p', data.trades.p[2], '4')
})
test('an empty or negative weight is explained and put back', async () => {
  const data = makeData()
  data.actions.setWeight.mockImplementation(() => { throw new Error('Enter 0 or more') })
  const { user, toast } = start(data)
  const input = screen.getByLabelText('Painting')
  await user.clear(input)
  await user.keyboard('{Enter}')
  expect(toast).toHaveBeenCalledWith('Enter 0 or more')
  expect(input).toHaveValue(2)
})
test('says so when nothing counts', () => {
  const data = makeData()
  data.trades.p.forEach((t) => (t.weight = 0))
  start(data)
  expect(screen.getByText('Nothing counts towards progress.')).toBeVisible()
})
test('a work removed from every unit takes no share', () => {
  const data = makeData()
  data.trades.p.push({ id: 'old', name: 'Removed', weight: 10, order: 3 })
  start(data)
  expect(screen.queryByLabelText('Removed')).toBeNull()
  expect(screen.getAllByTestId('share').map((e) => e.textContent)).toEqual(['30%', '50%', '20%'])
})
