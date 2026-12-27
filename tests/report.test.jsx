import { screen, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { reportText, weekReport } from '../src/logic/report.js'
import Report from '../src/popups/Report.jsx'
import NavBar from '../src/ui/NavBar.jsx'
import { makeData, show } from './helpers.jsx'

const entry = (text, projectId = 'p') => ({ id: text, projectId, by: 'x', name: 'Zed', text, at: null })
const LOG = [entry('marked done: IR Approve, Plastering – First fix · Unit 1A'), entry('IR approved, marked done: Block works · Unit 1A'), entry('marked done: Plastering – Final ceiling · Unit 1A', 'other'), entry('deadline of Plastering – Final ceiling · Unit 1A: 2026-12-30')]
function week() {
  const data = makeData({ useLogSince: vi.fn(() => LOG) })
  const [, , , walls, paint] = data.works.p
  Object.assign(walls, { deadline: '2026-12-25', contractorIds: ['c1', 'c2'] })
  Object.assign(paint, { deadline: '2027-01-02' })
  return data
}
beforeEach(() => vi.useFakeTimers({ now: new Date(2026, 11, 27, 9), toFake: ['Date'] }))
afterEach(() => vi.useRealTimers())

test('the report has what was finished, what is late and what is due', () => {
  const r = weekReport('p', week(), LOG, '2026-12-27')
  expect(r).toMatchObject({ from: '2026-12-21', to: '2026-12-27', counts: { done: 2, late: 1, next: 1 } })
  expect(r.late).toEqual([{ title: 'Ann Lee & Bob Roy', count: 1, rows: [{ name: 'Plastering – Final walls', note: '2 days late', units: ['1A'] }] }])
  expect(r.done).toEqual([{ title: 'Unit 1A', count: 2, rows: [{ name: 'Block works', note: 'Ann Lee', units: ['1A'] }, { name: 'Plastering – First fix', note: 'Ann Lee', units: ['1A'] }] }])
  expect(r.next).toEqual([{ title: '2027-01-02', count: 1, rows: [{ name: 'Painting', note: 'No contractor yet', units: ['2A'] }] }])
})
test.each([['2026-12-26', 1, 0], ['2026-12-27', 0, 1], ['2027-01-02', 0, 1], ['2027-01-03', 0, 0]])('a deadline on %s: late %i, due %i', (deadline, late, next) => {
  const data = makeData()
  data.works.p[4].deadline = deadline
  expect(weekReport('p', data, [], '2026-12-27').counts).toMatchObject({ late, next })
})
test('one that was reopened is not finished, and nothing is claimed while the history loads', () => {
  const data = week()
  data.works.p[0].done = false
  expect(weekReport('p', data, LOG, '2026-12-27').counts.done).toBe(1)
  expect(weekReport('p', data, undefined, '2026-12-27')).toMatchObject({ done: undefined, counts: { done: undefined } })
})
test('the same work late in two entrances is one row', () => {
  const data = week()
  data.works.p.push({ ...data.works.p[3], id: 'again', unitId: '2A' })
  const r = weekReport('p', data, LOG, '2026-12-27')
  expect(r.late).toEqual([{ title: 'Ann Lee & Bob Roy', count: 2, rows: [{ name: 'Plastering – Final walls', note: '2 days late', units: ['1A', '2A'] }] }])
  expect(reportText('Alpha', '21 to 27 December', r)).toBe([
    '*Alpha, weekly report*', '21 to 27 December', '', 'Finished: 2', 'Late: 2', 'Due in the next 7 days: 1', `Project done: ${r.percent}%`, '',
    '*Late*', 'Ann Lee & Bob Roy:', '- Plastering – Final walls: 1A, 2A (2 days late)', '', '*Finished*', 'Unit 1A:', '- Block works', '- Plastering – First fix',
  ].join('\n'))
})
test('the popup shows it and offers WhatsApp', () => {
  const { data } = show(<Report projectId="p" onClose={() => {}} />, week())
  expect(screen.getByRole('dialog', { name: 'Alpha, weekly report' })).toBeVisible()
  expect(screen.getByText('21 December to 27 December 2026')).toBeVisible()
  expect(data.useLogSince).toHaveBeenLastCalledWith('2026-12-21')
  expect(within(screen.getByRole('region', { name: 'Late, by contractor' })).getByText('2 days late')).toBeVisible()
  expect(within(screen.getByRole('region', { name: 'Finished, by villa' })).getAllByRole('listitem')).toHaveLength(2)
  expect(within(screen.getByRole('region', { name: 'Due next, by day' })).getByText('Saturday 2 January')).toBeVisible()
  expect(decodeURIComponent(screen.getByRole('link', { name: 'Send by WhatsApp' }).href)).toContain('*Alpha, weekly report*')
})
test('another project can be chosen, and nothing is sent while it loads', async () => {
  const data = week()
  data.projects.push({ ...data.projects[0], id: 'q', name: 'Beta' })
  for (const key of ['units', 'works', 'trades']) data[key].q = []
  data.useLogSince = () => undefined
  const { user } = show(<Report onClose={() => {}} />, data)
  expect(screen.queryByRole('link', { name: 'Send by WhatsApp' })).toBeNull()
  await user.selectOptions(screen.getByRole('combobox', { name: 'Project' }), 'Beta')
  expect(screen.getByRole('dialog', { name: 'Beta, weekly report' })).toBeVisible()
  expect(screen.getByText('Nothing is late.')).toBeVisible()
})
test('the icon opens it, for those who may see the history', async () => {
  const { user, open } = show(<NavBar projectId="p" />)
  await user.click(screen.getByRole('button', { name: 'Report' }))
  expect(open).toHaveBeenCalledWith('report', { projectId: 'p' })
})
test('without the history there is no icon', () => {
  show(<NavBar projectId="p" />, makeData({ role: 'supervisor', rules: { history: false } }))
  expect(screen.queryByRole('button', { name: 'Report' })).toBeNull()
})
