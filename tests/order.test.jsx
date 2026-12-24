import { screen } from '@testing-library/react'
import { expect, test } from 'vitest'
import { mergeOrder, movedTo } from '../src/logic/order.js'
import Unit from '../src/popups/Unit.jsx'
import { makeData, show } from './helpers.jsx'

test('an item moves to its new place', () => {
  expect(movedTo(['a', 'b', 'c', 'd'], 0, 2)).toEqual(['b', 'c', 'a', 'd'])
  expect(movedTo(['a', 'b', 'c', 'd'], 3, 0)).toEqual(['d', 'a', 'b', 'c'])
})
test('works that this unit does not have keep their place', () => {
  expect(mergeOrder(['a', 'x', 'b', 'c'], ['c', 'a', 'b'])).toEqual(['c', 'x', 'a', 'b'])
  expect(mergeOrder(['a', 'b'], ['b', 'deleted meanwhile', 'a'])).toEqual(['b', 'a'])
})
const open = (more) => show(<Unit projectId="p" unitId="1A" onGo={() => {}} onClose={() => {}} />, makeData(more))
test('the arrow keys move a work, and nothing is saved before Save order', async () => {
  const { user, data } = open()
  await user.click(screen.getByRole('button', { name: 'Change order' }))
  expect(screen.getByRole('button', { name: 'Save order' })).toBeDisabled()
  screen.getByRole('button', { name: /^Move Block works/ }).focus()
  await user.keyboard('{ArrowDown}')
  expect(screen.getAllByRole('button', { name: /^Move / }).map((b) => b.getAttribute('aria-label').split(',')[0])).toEqual(['Move Plastering', 'Move Block works'])
  expect(data.actions.orderTrades).not.toHaveBeenCalled()
  await user.click(screen.getByRole('button', { name: 'Save order' }))
  expect(data.actions.orderTrades).toHaveBeenCalledWith('p', ['plas', 'block'])
})
test('only an admin can change the order, as in firestore.rules', () => {
  open({ role: 'manager' })
  expect(screen.queryByRole('button', { name: 'Change order' })).toBeNull()
})
test('the arrow of a work and of a step opens it, like its name', async () => {
  const { user } = open()
  const arrow = (text) => screen.getByText(text, { selector: '.nm .n' }).closest('.rr').querySelector('.chev')
  await user.click(arrow('Plastering'))
  expect(screen.getByRole('dialog', { name: 'Plastering' })).toBeVisible()
  const step = screen.getByRole('button', { name: /^Final walls/ })
  expect(step).toHaveAttribute('aria-expanded', 'false')
  await user.click(arrow('Final walls'))
  expect(step).toHaveAttribute('aria-expanded', 'true')
  await user.click(arrow('Final walls'))
  expect(step).toHaveAttribute('aria-expanded', 'false')
})
