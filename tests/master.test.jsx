import { act, screen, within } from '@testing-library/react'
import { beforeEach, expect, test } from 'vitest'
import { Main } from '../src/App.jsx'
import { addItem, changesOf, masterOf, moveItem, removeItem, renameItem } from '../src/logic/master.js'
import { navigate } from '../src/ui/history.js'
import { makeData, show, work } from './helpers.jsx'

const names = (list) => list.map((x) => x.name)
const read = () => {
  const data = makeData()
  data.works.p.push(
    work('2A', 'plas', { step: ' first FIX', order: 0, subs: { a: { name: 'Mesh', order: 1 }, b: { name: 'تركيب', order: 0 } }, subDone: ['a'] }),
    work('gone', 'plas', { step: 'Lost unit', done: true }),
  )
  return masterOf(data)
}

test('lists each name once, with where it is used and what is ticked', () => {
  const list = read()
  expect(names(list)).toEqual(['Block works', 'Plastering', 'Painting'])
  const plas = list[1]
  expect(plas).toMatchObject({ projects: ['Alpha'], units: 2, ticks: 3 })
  expect(names(plas.items)).toEqual(['First fix', 'Final ceiling', 'Final walls'])
  expect(plas.items[0]).toMatchObject({ units: 2, ticks: 2 })
  expect(plas.items[0].items).toMatchObject([{ name: 'تركيب', units: 1, ticks: 0 }, { name: 'Mesh', units: 1, ticks: 1 }])
})
test('the same work in two projects is one line, a different name is another', () => {
  const data = makeData()
  data.projects.push({ id: 'q', name: 'Beta' })
  data.units.q = [{ id: '1A' }]
  data.trades.q = [{ id: 'x', name: 'painting', order: 0 }, { id: 'y', name: 'Block Work', order: 1 }]
  data.works.q = [work('1A', 'x'), work('1A', 'y')]
  const list = masterOf(data)
  expect(list.find((x) => x.name === 'Painting')).toMatchObject({ projects: ['Alpha', 'Beta'], units: 2 })
  expect(names(list)).toContain('Block Work')
})
test('names every kind of change, and nothing when it is put back', () => {
  const before = read()
  let after = renameItem(before, [], 'plastering', 'Plaster')
  after = addItem(after, ['plastering'], 'Curing')
  after = removeItem(after, ['plastering'], 'first fix')
  after = moveItem(after, [], 'painting', -1)
  expect(changesOf(before, after)).toMatchObject([
    { kind: 'rename', path: [], name: 'Plastering', to: 'Plaster', units: 2 },
    { kind: 'remove', path: ['Plaster'], name: 'First fix', units: 2, ticks: 2 },
    { kind: 'add', path: ['Plaster'], name: 'Curing' },
    { kind: 'order', path: [] },
  ])
  expect(before).toEqual(read())
  expect(changesOf(before, renameItem(renameItem(before, [], 'painting', 'Paint'), [], 'painting', 'Painting'))).toEqual([])
})
test('a new item moved between old ones is a new order too', () => {
  const before = read()
  const added = addItem(before, [], 'Tiles')
  expect(changesOf(before, added).map((c) => c.kind)).toEqual(['add'])
  expect(changesOf(before, moveItem(added, [], added.at(-1).id, -1)).map((c) => c.kind)).toEqual(['add', 'order'])
})
test('refuses an empty name, a name already there and too many sub-steps', () => {
  const list = read()
  expect(() => addItem(list, [], ' ')).toThrow('Type a name first')
  expect(() => addItem(list, [], 'PAINTING ')).toThrow('already in the list')
  expect(() => renameItem(list, ['plastering'], 'first fix', 'final walls')).toThrow('already in the list')
  let full = list
  for (let i = 0; i < 48; i++) full = addItem(full, ['plastering', 'first fix'], 'S' + i)
  expect(() => addItem(full, ['plastering', 'first fix'], 'One more')).toThrow('50')
})

beforeEach(() => navigate(null))
const waiting = () => screen.queryByRole('region', { name: 'Changes waiting' })

test('changes wait in the tab, survive a look at Home, and Cancel drops them without saving anything', async () => {
  const { user, data } = show(<Main />)
  await user.click(screen.getByRole('button', { name: 'Master Plan' }))
  expect(screen.getByRole('button', { name: 'Master Plan' })).toHaveAttribute('aria-current', 'page')
  expect(waiting()).toBeNull()
  await user.click(screen.getByRole('button', { name: /^Plastering/ }))
  await user.type(screen.getByLabelText('New step in Plastering'), 'معالجة{Enter}')
  await user.type(screen.getByLabelText('New sub-step in معالجة'), 'Water{Enter}')
  const step = within(screen.getByRole('group', { name: 'Edit First fix' }))
  await user.click(step.getByRole('button', { name: 'Remove First fix' }))
  expect(within(waiting()).getByText('2 changes waiting')).toBeVisible()
  await user.click(step.getByRole('button', { name: 'Tap again' }))
  await user.click(screen.getByRole('button', { name: '⌂ Home' }))
  await user.click(screen.getByRole('button', { name: 'Master Plan' }))
  await user.click(within(waiting()).getByText('3 changes waiting'))
  expect(within(waiting()).getAllByRole('listitem').map((x) => x.textContent)).toEqual([
    'Delete Plastering › First fix, used in 1 unit with 1 tick', 'Add Plastering › معالجة', 'Add Plastering › معالجة › Water',
  ])
  await user.click(screen.getByRole('button', { name: 'Cancel changes' }))
  expect(waiting()).toBeNull()
  await user.click(screen.getByRole('button', { name: /^Plastering/ }))
  expect(screen.getByRole('group', { name: 'Edit First fix' })).toBeVisible()
  expect(Object.keys(data.actions)).toEqual([])
})
test('only admins get the tab, also by its address', async () => {
  act(() => navigate('master'))
  show(<Main />, makeData({ role: 'manager' }))
  expect(screen.queryByText('Master Plan')).toBeNull()
  expect(screen.getByRole('heading', { name: 'Projects' })).toBeVisible()
})
