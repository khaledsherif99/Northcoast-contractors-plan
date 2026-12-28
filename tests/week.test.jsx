import { screen, within } from '@testing-library/react'
import { expect, test, vi } from 'vitest'
import { todayIso } from '../src/logic/dates.js'
import Project from '../src/screens/Project.jsx'
import WeekView from '../src/screens/WeekView.jsx'
import { navigate } from '../src/ui/history.js'
import { makeData, show } from './helpers.jsx'

const day = (n) => todayIso(new Date(Date.now() + n * 864e5))
const busy = (more) => {
  const data = makeData(more)
  const [, , , walls, paint] = data.works.p
  Object.assign(walls, { start: day(-20), deadline: day(-2), postponed: 3, contractorIds: ['c2'] })
  Object.assign(paint, { start: day(-20), deadline: day(1) })
  data.works.p.push({ ...paint, id: 'x', tradeId: 'block', deadline: day(-9) })
  return data
}
const section = (name) => within(screen.getByRole('region', { name })).getAllByRole('button').map((b) => b.textContent)

test('lists problems, overdue and due soon, most urgent first', async () => {
  const onUnit = vi.fn()
  const { user } = show(<WeekView projectId="p" onUnit={onUnit} />, busy())
  expect(section('Problems')).toEqual(['Plastering – Final wallsUnit 1A · Bob Roymoved 3×'])
  expect(section('Overdue')).toEqual(['Block worksUnit 2A9 days late', 'Plastering – Final wallsUnit 1A · Bob Roy2 days late'])
  expect(section('Due within 3 days')).toEqual(['PaintingUnit 2Ain 1 day'])
  await user.click(screen.getByRole('button', { name: /^Painting/ }))
  expect(onUnit).toHaveBeenCalledWith('2A')
})
test('a finished work is not listed as a problem', () => {
  const data = busy()
  data.works.p[3].done = true
  show(<WeekView projectId="p" onUnit={() => {}} />, data)
  expect(screen.queryByRole('region', { name: 'Problems' })).toBeNull()
})
test('says when nothing is urgent', () => {
  show(<WeekView projectId="p" onUnit={() => {}} />)
  expect(screen.getByText(/Nothing urgent/)).toBeVisible()
})
test('resetting every date needs edit rights and two taps', async () => {
  const data = busy()
  const { user } = show(<WeekView projectId="p" onUnit={() => {}} />, data)
  await user.click(screen.getByRole('button', { name: 'Reset all dates and problems' }))
  expect(data.actions.clearDates).not.toHaveBeenCalled()
  await user.click(screen.getByRole('button', { name: 'Tap again to confirm' }))
  expect(data.actions.clearDates).toHaveBeenCalledWith('p', data.works.p)
})
test('a supervisor sees no reset button', () => {
  show(<WeekView projectId="p" onUnit={() => {}} />, busy({ role: 'supervisor' }))
  expect(screen.queryByRole('button', { name: /Reset/ })).toBeNull()
})
test('the tab badge counts late and due soon, and an entry opens the unit without leaving the list', async () => {
  navigate('p', 'week')
  const { user } = show(<Project projectId="p" tab="week" />, busy())
  expect(screen.getByRole('button', { name: 'This week3' })).toBeVisible()
  expect(screen.getByRole('button', { name: '2 late, 1 due soon' })).toBeVisible()
  await user.click(screen.getByRole('button', { name: /^Painting/ }))
  expect(screen.getByRole('dialog', { name: 'Unit 2A' })).toBeVisible()
  expect(location.hash).toBe('#/p/week')
})
