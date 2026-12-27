import { screen } from '@testing-library/react'
import { expect, test, vi } from 'vitest'
import { aboutUnit, inEntry } from '../src/logic/log.js'
import History from '../src/popups/History.jsx'
import { makeData, show } from './helpers.jsx'

const entry = (id, text, name = 'Zed') => ({ id, projectId: 'p', by: 'x', name, text, at: null })
const open = (all) => {
  const useLog = vi.fn((max) => all.slice(0, max))
  return { useLog, ...show(<History onClose={() => {}} />, makeData({ useLog })) }
}
const box = () => screen.getByRole('searchbox', { name: 'Search the history' })

test.each([
  ['47A', true], ['bl47', true], ['BL47 · A', true], ['walls 47a', true], ['madkour zed', true], ['alpha', true], ['47B', false], ['47A ceiling', false],
])('a search for %s', (search, found) => {
  expect(inEntry(entry('a', 'contractor of Plastering dry – Filling Walls · BL47 · A: Madkour'), 'Alpha', search)).toBe(found)
})
test.each([
  ['marked done: Painting · Unit 1', true], ['contractor of Painting · Unit 1: Bob', true], ['cleared the dates of Unit 1', true],
  ['marked done: Painting · Unit 12', false], ['marked done: Painting · Unit 12, then Unit 1', true], ['deleted project Old', false],
])('an entry about Unit 1: %s', (text, about) => {
  expect(aboutUnit(entry('a', text), 'p', 'Unit 1')).toBe(about)
  expect(aboutUnit(entry('a', text), 'other', 'Unit 1')).toBe(false)
})
test('one entrance can be chosen, alone or with a search', async () => {
  const { user, useLog } = open([entry('a', 'marked done: Painting · Unit 1A'), entry('b', 'marked done: Doors · Unit 1A'), entry('c', 'marked done: Painting · Unit 2A')])
  const choice = screen.getByRole('combobox', { name: 'Changes of one villa' })
  await user.selectOptions(choice, 'Unit 1A')
  expect(useLog).toHaveBeenLastCalledWith(500)
  expect(screen.getAllByText(/marked done/).map((e) => e.textContent)).toEqual(['marked done: Painting · Unit 1A', 'marked done: Doors · Unit 1A'])
  expect(screen.getByRole('status')).toHaveTextContent('2 found in the latest 3 changes.')
  await user.type(box(), 'doors')
  expect(screen.getAllByText(/marked done/)).toHaveLength(1)
  await user.clear(box())
  await user.selectOptions(choice, 'Every villa')
  expect(screen.getAllByText(/marked done/)).toHaveLength(3)
})
test('a search shows only what matches, and clearing it shows all', async () => {
  const { user } = open([entry('a', 'marked done: Painting · BL47 · A'), entry('b', 'marked done: Painting · BL48 · B', 'Mia')])
  await user.type(box(), '47a')
  expect(screen.getByText(/BL47/)).toBeVisible()
  expect(screen.queryByText(/BL48/)).toBeNull()
  expect(screen.getByRole('status')).toHaveTextContent('1 found in the latest 2 changes.')
  await user.clear(box())
  await user.type(box(), 'mia')
  expect(screen.getByText(/BL48/)).toBeVisible()
  await user.type(box(), 'zzz')
  expect(screen.getByRole('status')).toHaveTextContent('Nothing found in the latest 2 changes.')
  await user.clear(box())
  expect(screen.getAllByText(/marked done/)).toHaveLength(2)
})
test('a search looks further back than the first 100, and the button further still', async () => {
  const { user, useLog } = open([...Array.from({ length: 700 }, (_, i) => entry('n' + i, 'marked done: Painting')), entry('old', 'deadline of Doors')])
  expect(useLog).toHaveBeenLastCalledWith(100)
  await user.click(box())
  await user.paste('doors')
  expect(useLog).toHaveBeenLastCalledWith(500)
  expect(screen.getByRole('status')).toHaveTextContent('Nothing found in the latest 500 changes.')
  await user.click(screen.getByRole('button', { name: 'Search older changes' }))
  expect(screen.getByText('deadline of Doors')).toBeVisible()
  expect(screen.queryByRole('button', { name: 'Search older changes' })).toBeNull()
})
test('the entries stay while older ones load', async () => {
  const all = Array.from({ length: 100 }, (_, i) => entry('n' + i, 'tick ' + i))
  const { user } = show(<History onClose={() => {}} />, makeData({ useLog: (max) => (max === 100 ? all : undefined) }))
  await user.type(box(), 'tick 42')
  expect(screen.getByText('tick 42')).toBeVisible()
  expect(screen.getByRole('status')).toHaveTextContent('Searching…')
})
