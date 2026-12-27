import { fireEvent, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { reportText, weekOf, weekReport } from '../src/logic/report.js'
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

test('the report has what was finished and what is late, not what is still to come', () => {
  const r = weekReport('p', week(), LOG, '2026-12-27')
  expect(r).toMatchObject({ from: '2026-12-21', to: '2026-12-27', })
  expect(r.counts).toEqual({ done: 2, late: 1 })
  expect(r.late).toEqual([{ title: 'Ann Lee & Bob Roy', count: 1, rows: [{ name: 'Plastering – Final walls', note: '2 days late', units: ['1A'] }] }])
  expect(r.done).toEqual([{ title: 'Unit 1A', count: 2, rows: [{ name: 'Block works', note: 'Ann Lee', units: ['1A'] }, { name: 'Plastering – First fix', note: 'Ann Lee', units: ['1A'] }] }])
})
test.each([['2026-12-26', 1], ['2026-12-27', 0]])('a deadline on %s: late %i', (deadline, late) => {
  const data = makeData()
  data.works.p[4].deadline = deadline
  expect(weekReport('p', data, [], '2026-12-27').counts.late).toBe(late)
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
    '*Alpha, weekly report*', '21 to 27 December', '', 'Finished: 2', 'Late: 2', `Project done: ${r.percent}%`, '',
    '*Late*', 'Ann Lee & Bob Roy:', '- Plastering – Final walls: 1A, 2A (2 days late)', '', '*Finished*', 'Unit 1A:', '- Block works', '- Plastering – First fix',
  ].join('\n'))
})
test('the popup shows it and offers WhatsApp', () => {
  const { data } = show(<Report projectId="p" onClose={() => {}} />, week())
  expect(screen.getByRole('dialog', { name: 'Alpha, weekly report' })).toBeVisible()
  expect(screen.getByText('21 December to 27 December 2026')).toBeVisible()
  expect(data.useLogSince).toHaveBeenLastCalledWith('2026-12-21', 'p')
  expect(within(screen.getByRole('region', { name: 'Late, by contractor' })).getByText('2 days late')).toBeVisible()
  expect(within(screen.getByRole('region', { name: 'Finished, by villa' })).getAllByRole('listitem')).toHaveLength(2)
  expect(screen.queryByText(/due/i)).toBeNull()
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
test('the icon opens it', async () => {
  const { user, open } = show(<NavBar projectId="p" />)
  await user.click(screen.getByRole('button', { name: 'Report' }))
  expect(open).toHaveBeenCalledWith('report', { projectId: 'p' })
})
test.each([[{ report: true }, true], [{ history: true }, false], [{}, false]])('a supervisor with %o has the icon: %s', (rules, there) => {
  show(<NavBar projectId="p" />, makeData({ role: 'supervisor', rules }))
  expect(!!screen.queryByRole('button', { name: 'Report' })).toBe(there)
})
test('says so when the history is refused, and sends nothing', () => {
  const data = week()
  data.useLogSince = () => null
  show(<Report projectId="p" onClose={() => {}} />, data)
  expect(screen.getByRole('alert')).toHaveTextContent('The history could not be read')
  expect(screen.queryByRole('link', { name: 'Send by WhatsApp' })).toBeNull()
})

// an old week: 13 to 19 December
const on = (day, text) => ({ ...entry(text), at: { toDate: () => new Date(day + 'T12:00') } })
const old = (data, log) => weekReport('p', data, log, '2026-12-27', weekOf('2026-12-16', '2026-12-27'))
const START = on('2026-12-01', 'created project Alpha')
const walls = 'Plastering – Final walls · Unit 1A'

test.each([
  ['', '2026-12-21', '2026-12-27'], ['2026-12-13', '2026-12-13', '2026-12-19'], ['2026-12-16', '2026-12-13', '2026-12-19'],
  ['2026-12-19', '2026-12-13', '2026-12-19'], ['2026-12-27', '2026-12-27', '2026-12-27'], ['2026-01-01', '2025-12-28', '2026-01-03'],
])('the week of %s is %s to %s', (day, from, to) => expect(weekOf(day, '2026-12-27')).toEqual({ from, to }))

test('an old week has what was finished in it, not before or after', () => {
  const r = old(makeData(), [on('2026-12-20', 'marked done: Plastering – Final ceiling · Unit 1A'), on('2026-12-19', 'marked done: Block works · Unit 1A'), on('2026-12-12', 'marked done: Plastering – First fix · Unit 1A'), START])
  expect(r).toMatchObject({ now: false, percent: undefined, begins: undefined, counts: { done: 1, late: 0 } })
  expect(r.done[0].rows[0].name).toBe('Block works')
})
test('late then: finished since, or postponed since, still counts, with the days of then', () => {
  const data = makeData()
  Object.assign(data.works.p[0], { deadline: '2026-12-18' })
  Object.assign(data.works.p[3], { deadline: '2027-01-10' })
  const r = old(data, [on('2026-12-23', 'marked done: Block works · Unit 1A'), on('2026-12-22', `deadline of ${walls}: 2027-01-10`), on('2026-12-05', `deadline of ${walls}: 2026-12-15`), START])
  expect(r.late.flatMap((g) => g.rows.map((x) => [x.name, x.note]))).toEqual([['Plastering – Final walls', '4 days late'], ['Block works', '1 day late']])
  expect(r.later).toBe(0)
})
test('a deadline that passed after that week was not late in it, and one set since is not guessed', () => {
  const data = makeData()
  Object.assign(data.works.p[4], { deadline: '2026-12-19' })
  Object.assign(data.works.p[3], { deadline: '2026-12-10' })
  expect(old(data, [on('2026-12-24', `deadline of ${walls}: 2026-12-10`), START])).toMatchObject({ counts: { late: 0 }, later: 1 })
})
test('sub-steps ticked since are taken back', () => {
  const data = makeData()
  Object.assign(data.works.p[3], { deadline: '2026-12-15', done: true, subs: { a: { name: 'Left', order: 0 }, b: { name: 'Right', order: 1 } }, subDone: ['a', 'b'] })
  const left = on('2026-12-14', `marked done: Left, ${walls}`)
  expect(old(data, [on('2026-12-21', `marked done: Right, ${walls}`), left, START]).counts).toEqual({ done: 0, late: 1 })
  expect(old(data, [on('2026-12-17', `marked done: Right, ${walls}`), left, START]).counts).toEqual({ done: 1, late: 0 })
})
test('the ticks of the IR finish nothing now, but did until 27/12/2026', () => {
  const data = makeData()
  Object.assign(data.works.p[3], { deadline: '2026-12-15', done: true, subs: { s: { name: 'IR Submit', order: 0 }, a: { name: 'IR Approve', order: 1 } }, subDone: ['s', 'a'] })
  const said = (day, text) => on(day, `${text}${walls}`)
  expect(old(data, [said('2026-12-14', 'marked done: IR Submit, '), START]).counts).toEqual({ done: 1, late: 0 })
  expect(old(data, [said('2026-12-21', 'marked done: IR Submit, '), START]).counts).toEqual({ done: 0, late: 1 })
  expect(old(data, [said('2026-12-21', 'IR Approve ticked: '), said('2026-12-14', 'marked done: '), START]).counts).toEqual({ done: 1, late: 0 })
  expect(old(data, [said('2026-12-14', 'IR Approve ticked: '), said('2026-12-07', 'marked done: '), START]).counts).toEqual({ done: 0, late: 0 })
})
test('a week from before the history has no report, and nothing is claimed while it loads', () => {
  expect(old(makeData(), [on('2026-12-24', 'created project Alpha')]).begins).toBe('2026-12-24')
  expect(old(makeData(), undefined)).toMatchObject({ late: undefined, done: undefined, begins: undefined })
})
test('a chosen date shows its week, and the last 7 days come back', async () => {
  const data = week()
  data.useLogSince = vi.fn(() => [on('2026-12-15', 'marked done: Block works · Unit 1A'), START])
  const { user } = show(<Report projectId="p" onClose={() => {}} />, data)
  fireEvent.change(screen.getByLabelText('Week of'), { target: { value: '2026-12-16' } })
  expect(screen.getByText('13 December to 19 December 2026')).toBeVisible()
  expect(data.useLogSince).toHaveBeenLastCalledWith('2026-09-14', 'p')
  expect(screen.getByText('Block works')).toBeVisible()
  expect(screen.queryByText('of the project done')).toBeNull()
  expect(decodeURIComponent(screen.getByRole('link', { name: 'Send by WhatsApp' }).href)).toContain('Late at the end of the week: 0')
  await user.click(screen.getByRole('button', { name: 'Last 7 days' }))
  expect(screen.getByText('21 December to 27 December 2026')).toBeVisible()
})
test('before the history nothing can be sent', () => {
  const data = week()
  data.useLogSince = () => [on('2026-12-24', 'created project Alpha')]
  show(<Report projectId="p" onClose={() => {}} />, data)
  fireEvent.change(screen.getByLabelText('Week of'), { target: { value: '2026-12-16' } })
  expect(screen.getByRole('status')).toHaveTextContent('The history begins on 24 December 2026. There is no report for this week.')
  expect(screen.queryByRole('link', { name: 'Send by WhatsApp' })).toBeNull()
})
