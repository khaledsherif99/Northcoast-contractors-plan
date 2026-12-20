import { screen } from '@testing-library/react'
import { expect, test } from 'vitest'
import EditWorks from '../src/popups/EditWorks.jsx'
import { makeData, show } from './helpers.jsx'

const start = (data = makeData()) => show(<EditWorks projectId="p" unitId="1A" onClose={() => {}} />, data)

const openWork = (user) => user.click(screen.getByRole('button', { name: /^Plastering/ }))

test('adds a work, and keeps the text when it is refused', async () => {
  const { user, data, toast } = start()
  const input = screen.getByLabelText('New work')
  await user.type(input, 'Waterproofing{Enter}')
  expect(data.actions.addWork).toHaveBeenCalledWith('p', data.units.p[0], 'Waterproofing')
  expect(input).toHaveValue('')
  data.actions.addWork.mockImplementation(() => { throw new Error('This work already exists') })
  await user.type(input, 'Plastering{Enter}')
  expect(toast).toHaveBeenCalledWith('This work already exists')
  expect(input).toHaveValue('Plastering')
})
test('renaming a category warns that it changes the whole project', async () => {
  const { user, data } = start()
  await openWork(user)
  expect(screen.getByText('Name of the work, in every villa')).toBeVisible()
  const input = screen.getByDisplayValue('Plastering')
  await user.clear(input)
  await user.type(input, 'Plaster{Enter}')
  expect(data.actions.renameTrade).toHaveBeenCalledWith('p', data.trades.p[1], 'Plaster')
})
test('a refused name goes back to the old one', async () => {
  const data = makeData()
  data.actions.renameTrade.mockImplementation(() => { throw new Error('This name is already used') })
  const { user, toast } = start(data)
  await openWork(user)
  const input = screen.getByDisplayValue('Plastering')
  await user.clear(input)
  await user.type(input, 'Painting{Enter}')
  expect(toast).toHaveBeenCalledWith('This name is already used')
  expect(screen.getByDisplayValue('Plastering')).toBe(input)
})
test('removing a work or step needs two taps', async () => {
  const { user, data } = start()
  await openWork(user)
  await user.click(screen.getByRole('button', { name: 'Remove Plastering' }))
  expect(data.actions.removeCategory).not.toHaveBeenCalled()
  await user.click(screen.getByRole('button', { name: 'Tap again' }))
  expect(data.actions.removeCategory.mock.calls[0][2]).toMatchObject({ name: 'Plastering' })
  await user.click(screen.getByRole('button', { name: 'Remove Final walls' }))
  await user.click(screen.getByRole('button', { name: 'Tap again' }))
  expect(data.actions.removeStep).toHaveBeenCalledWith('p', data.works.p[3])
})
test('with only the right to steps, works are names and not fields', async () => {
  const { user } = start(makeData({ role: 'manager', rules: { works: false } }))
  await openWork(user)
  expect(screen.getByRole('dialog', { name: 'Edit steps' })).toBeVisible()
  expect(screen.queryByLabelText('Work name')).toBeNull()
  expect(screen.queryByRole('button', { name: 'Remove Plastering' })).toBeNull()
  expect(screen.getByRole('button', { name: 'Remove Final walls' })).toBeVisible()
})
test('adds a step under a work', async () => {
  const { user, data } = start()
  await openWork(user)
  await user.type(screen.getByLabelText('New step in Plastering'), 'Primer{Enter}')
  const [project, unit, row, names] = data.actions.addSteps.mock.calls[0]
  expect([project, unit.id, row.name, names]).toEqual(['p', '1A', 'Plastering', ['Primer']])
})
test('sets the start date of each step, for who may set dates', async () => {
  const { user, data } = start()
  await openWork(user)
  const field = screen.getByLabelText('Start of Final walls')
  await user.type(field, '2027-01-05')
  await user.tab()
  expect(data.actions.setStart).toHaveBeenCalledWith('p', data.works.p[3], '2027-01-05')
  expect(screen.getByLabelText('Start of First fix')).toBeVisible()
})
test('no start dates without the right to set dates', async () => {
  const { user } = start(makeData({ role: 'manager', rules: { dates: false } }))
  await openWork(user)
  expect(screen.queryByLabelText(/^Start of/)).toBeNull()
})
