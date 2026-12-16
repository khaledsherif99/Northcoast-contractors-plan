import { screen, within } from '@testing-library/react'
import { expect, test, vi } from 'vitest'
import ContractorView from '../src/screens/ContractorView.jsx'
import { makeData, show } from './helpers.jsx'

const start = (data = makeData(), onUnit = vi.fn()) => ({ ...show(<ContractorView projectId="p" onUnit={onUnit} />, data), onUnit })
const cards = () => screen.queryAllByRole('article').map((c) => c.getAttribute('aria-label'))

test.each([['bob', ['Bob Roy']], ['block', ['Ann Lee']], ['PLASTER', ['Ann Lee', 'Bob Roy']], ['1a', ['Ann Lee', 'Bob Roy']], ['zzz', []]])('searching "%s"', async (text, names) => {
  const { user } = start()
  await user.type(screen.getByRole('searchbox'), text)
  expect(cards()).toEqual(names)
  if (!names.length) expect(screen.getByText('No contractor matches.')).toBeVisible()
})
test('counts pending works and opens a unit', async () => {
  const data = makeData()
  data.works.p[4].contractorIds = ['c1']
  const { user, onUnit } = start(data)
  const card = within(screen.getByRole('article', { name: 'Ann Lee' }))
  expect(card.getByText('1 of 3 left')).toBeVisible()
  await user.click(card.getByRole('button', { name: '2A, Painting' }))
  expect(onUnit).toHaveBeenCalledWith('2A')
})
test('renaming to a used name is refused and explained', async () => {
  const data = makeData()
  data.actions.renameContractor.mockImplementation(() => { throw new Error('This name is already used') })
  const { user, toast } = start(data)
  await user.click(screen.getByRole('button', { name: 'Edit Ann Lee' }))
  const input = screen.getByRole('textbox', { name: 'New name' })
  await user.clear(input)
  await user.type(input, 'Bob Roy{Enter}')
  expect(data.actions.renameContractor).toHaveBeenCalledWith(data.contractors[0], 'Bob Roy')
  expect(toast).toHaveBeenCalledWith('This name is already used')
  expect(cards()).toContain('Ann Lee')
})
test('a supervisor cannot rename', () => {
  start(makeData({ role: 'supervisor' }))
  expect(screen.queryByRole('button', { name: /^Edit/ })).toBeNull()
})
