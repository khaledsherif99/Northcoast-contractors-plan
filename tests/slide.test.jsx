import { act, fireEvent, screen } from '@testing-library/react'
import { beforeEach, expect, test, vi } from 'vitest'
import { Main } from '../src/App.jsx'
import Unit from '../src/popups/Unit.jsx'
import { navigate } from '../src/ui/history.js'
import { makeData, show } from './helpers.jsx'

beforeEach(() => navigate(null))
const swipe = (from, by, dy = 0) => act(() => {
  const at = (x, y) => [{ clientX: x, clientY: y }]
  fireEvent.touchStart(from, { touches: at(500, 300) })
  fireEvent.touchMove(from, { touches: at(500 + by / 2, 300 + dy / 2) })
  fireEvent.touchMove(from, { touches: at(500 + by, 300 + dy) })
  fireEvent.touchEnd(from, { touches: [], changedTouches: at(500 + by, 300 + dy) })
})
const title = () => screen.getAllByRole('heading', { level: 2 }).at(-1).textContent
const open = async (more) => {
  const s = show(<Unit projectId="p" unitId="1A" onGo={vi.fn()} onClose={() => {}} />, makeData(more))
  await s.user.click(screen.getByRole('button', { name: /^Plastering/ }))
  return s
}

test('from one work to the next, in the order the unit shows them', async () => {
  const { user } = await open()
  expect(title()).toBe('Plastering')
  await user.click(screen.getByRole('button', { name: 'Next: Block works' }))
  expect(title()).toBe('Block works')
  expect(screen.getByRole('button', { name: 'No next work' })).toBeDisabled()
  swipe(screen.getByText('Block works', { selector: 'h2' }), 200)
  expect(title()).toBe('Plastering')
  swipe(screen.getByText('Plastering', { selector: 'h2' }), -30) // too short
  swipe(screen.getByText('Plastering', { selector: 'h2' }), -100, 200) // scrolling
  expect(title()).toBe('Plastering')
  await user.keyboard('{ArrowRight}')
  expect(title()).toBe('Block works')
})
beforeEach(() => sessionStorage.clear())
test('what was typed and not added keeps the work open', async () => {
  const { user, toast } = await open()
  await user.type(screen.getByLabelText('Add step'), 'Second coat')
  swipe(screen.getByText('Plastering', { selector: 'h2' }), -200)
  expect(title()).toBe('Plastering')
  expect(toast).toHaveBeenCalledWith('Add or clear what you typed first')
  expect(screen.getByLabelText('Add step')).toHaveValue('Second coat')
})
test('an unsent comment waits on its own work, so it does not stop the swipe', async () => {
  const { user } = await open()
  await user.type(screen.getByLabelText('Comment'), 'call the engineer')
  swipe(screen.getByText('Plastering', { selector: 'h2' }), -200)
  expect(title()).toBe('Block works')
  expect(screen.getByLabelText('Comment')).toHaveValue('')
  swipe(screen.getByText('Block works', { selector: 'h2' }), 200)
  expect(screen.getByLabelText('Comment')).toHaveValue('call the engineer')
})
test('a name being edited is saved on the work it belongs to', async () => {
  const { user, data } = await open()
  await user.click(screen.getByText('Weight in the progress'))
  await user.clear(screen.getByLabelText('Weight'))
  await user.type(screen.getByLabelText('Weight'), '7')
  swipe(screen.getByText('Plastering', { selector: 'h2' }), -200)
  expect(title()).toBe('Block works')
  expect(data.actions.setWeight).toHaveBeenCalledTimes(1)
  expect(data.actions.setWeight).toHaveBeenCalledWith('p', expect.objectContaining({ id: 'plas' }), '7')
})
test('a swipe on the page moves between the tabs, and not while a popup is open', async () => {
  navigate('p')
  const { user } = show(<Main />)
  const page = screen.getByRole('heading', { level: 1 })
  swipe(page, -200)
  expect(location.hash).toBe('#/p/contractors')
  swipe(page, -200)
  expect(location.hash).toBe('#/p/week')
  swipe(page, -200)
  swipe(page, -200) // the last one stays
  expect(location.hash).toBe('#/p/ir')
  swipe(page, 200)
  swipe(page, 200)
  expect(location.hash).toBe('#/p/contractors')
  await user.click(screen.getAllByRole('button', { name: /^1A, / })[0])
  swipe(page, 200)
  expect(location.hash).toBe('#/p/contractors')
})
test('a swipe on invoices goes to the next project whose invoices one may see', () => {
  const data = makeData()
  data.projects.push({ ...data.projects[0], id: 'q', name: 'Beta' })
  for (const part of ['units', 'works', 'trades']) data[part].q = data[part].p
  navigate('p', 'invoices')
  show(<Main />, data)
  swipe(screen.getByRole('heading', { level: 1 }), -200)
  expect(location.hash).toBe('#/q/invoices')
  expect(screen.getByRole('button', { name: 'Beta' })).toHaveAttribute('aria-pressed', 'true')
})
test('a new contractor being typed keeps the unit open', async () => {
  const onGo = vi.fn()
  const { user, toast } = show(<Unit projectId="p" unitId="1A" onGo={onGo} onClose={() => {}} />, makeData())
  await user.click(screen.getByRole('button', { name: 'Change contractor of Plastering' }))
  await user.click(screen.getByRole('button', { name: '+ New contractor' }))
  await user.type(screen.getByLabelText('Scope of work'), 'Paint')
  await user.click(screen.getByRole('button', { name: /^Next/ }))
  expect(onGo).not.toHaveBeenCalled()
  expect(toast).toHaveBeenCalledWith('Add or clear what you typed first')
  await user.clear(screen.getByLabelText('Scope of work'))
  await user.type(screen.getByLabelText('Name'), 'Cairo Paint')
  await user.click(screen.getByRole('button', { name: /^Next/ }))
  expect(onGo).not.toHaveBeenCalled()
})
