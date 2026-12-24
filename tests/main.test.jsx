import { act, screen, within } from '@testing-library/react'
import { beforeEach, expect, test } from 'vitest'
import { Main } from '../src/App.jsx'
import { readyProjects } from '../src/data/DataProvider.jsx'
import { navigate } from '../src/ui/history.js'
import { makeData, show } from './helpers.jsx'

beforeEach(() => navigate('p'))

test('a project deleted by someone else closes its screens instead of crashing', async () => {
  const { user, rerender } = show(<Main />)
  await user.click(screen.getByRole('button', { name: 'Project' }))
  await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Weights' }))
  expect(screen.getByRole('dialog', { name: 'Weights' })).toBeVisible()
  rerender(<Main />, makeData({ projects: [] }))
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(screen.getByText(/No projects yet/)).toBeVisible()
  await act(() => new Promise((r) => setTimeout(r, 50)))
})
test('the top bar stays on every screen, and only admins see History and People', async () => {
  const links = () => within(screen.getByRole('navigation', { name: 'Main' })).getAllByRole('button').map((b) => b.textContent)
  const { user, rerender } = show(<Main />)
  expect(links()).toEqual(['⌂ Home', 'Master Plan', '💬 Chat', 'History', 'People'])
  await user.click(screen.getByRole('button', { name: '⌂ Home' }))
  expect(screen.getByRole('button', { name: '⌂ Home' })).toHaveAttribute('aria-current', 'page')
  expect(screen.getByRole('heading', { name: 'Projects' })).toBeVisible()
  rerender(<Main />, makeData({ role: 'manager' }))
  expect(links()).toEqual(['⌂ Home', '💬 Chat'])
  await user.click(screen.getByRole('button', { name: 'App' })) // a manager may edit the contractors, which are in there
  const app = within(screen.getByRole('dialog', { name: 'App' }))
  expect(app.getByRole('button', { name: 'Contractors' })).toBeVisible()
  expect(app.queryByRole('button', { name: 'History' })).toBeNull()
  await user.click(app.getByRole('button', { name: 'Close' }))
  rerender(<Main />, makeData({ role: 'supervisor' }))
  expect(screen.queryByRole('button', { name: 'App' })).toBeNull()
  expect(screen.queryByRole('button', { name: 'Project' })).toBeNull()
  await user.click(screen.getByRole('button', { name: 'Account' }))
  expect(screen.getByRole('button', { name: 'Sign out' })).toBeVisible()
})
test('a project appears only when all its parts have arrived', () => {
  const parts = { units: { a: [], b: [] }, works: { a: [], b: [] }, trades: { a: [] } }
  expect(readyProjects([{ id: 'a' }, { id: 'b' }], parts).map((p) => p.id)).toEqual(['a'])
})
