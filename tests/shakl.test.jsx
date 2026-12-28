import { cleanup, screen, within } from '@testing-library/react'
import { afterEach, expect, test } from 'vitest'
import { todayIso } from '../src/logic/dates.js'
import Unit from '../src/popups/Unit.jsx'
import Project from '../src/screens/Project.jsx'
import WeekView from '../src/screens/WeekView.jsx'
import { makeData, show } from './helpers.jsx'

const IR = { s: { name: 'IR Submit', order: 0 }, a: { name: 'IR Approve', order: 1 } }
/** The steps of Plastering in Unit 1A, all finished; the first waits for its approval. */
const waiting = (more) => {
  const data = makeData(more)
  const { unitId, tradeId } = data.works.p[3]
  const steps = data.works.p.filter((w) => w.unitId === unitId && w.tradeId === tradeId)
  steps.forEach((w, i) => Object.assign(w, { done: true, subs: IR, subDone: i ? ['s', 'a'] : ['s'] }))
  return { data, steps }
}
afterEach(() => delete globalThis.matchMedia)

test('This week lists the missing IR of finished works, also when nothing is urgent, and it is not in the badge', async () => {
  const { data, steps } = waiting()
  const { user } = show(<Project projectId="p" tab="week" />, data)
  const rows = within(screen.getByRole('region', { name: 'IR required' })).getAllByRole('button')
  expect(rows).toHaveLength(1)
  expect(rows[0]).toHaveTextContent(new RegExp('^Plastering – ' + steps[0].step + '.*Approve$'))
  expect(screen.queryByText(/Nothing urgent/)).toBeNull()
  expect(screen.queryByRole('button', { name: /Reset all dates/ })).toBeNull()
  expect(screen.getByRole('button', { name: 'This week' })).toBeVisible()
  await user.click(rows[0])
  expect(screen.getByRole('dialog', { name: 'Unit 1A' })).toBeVisible()
})
test('it comes right after what is late', () => {
  const { data } = waiting()
  Object.assign(data.works.p[4], { start: '2020-01-01', deadline: '2020-01-02' })
  data.works.p.push({ ...data.works.p[4], id: 'soon', deadline: todayIso() })
  show(<WeekView projectId="p" onUnit={() => {}} />, data)
  expect([...document.querySelectorAll('.wk')].map((x) => x.getAttribute('aria-label'))).toEqual(['Overdue', 'IR required', 'Due within 3 days'])
})
test('without a missing IR there is no such list', () => {
  show(<WeekView projectId="p" onUnit={() => {}} />)
  expect(screen.queryByRole('region', { name: 'IR required' })).toBeNull()
})
test('in a unit a filter shows only the works with a missing IR', async () => {
  const { user } = show(<Unit projectId="p" unitId="1A" onClose={() => {}} />, waiting().data)
  const names = () => [...document.querySelectorAll('.item .n')].map((n) => n.textContent)
  expect(names().length).toBeGreaterThan(1)
  await user.click(screen.getByRole('button', { name: 'IR required 1' }))
  expect(names()).toEqual(['Plastering'])
})
test('a finished step with only the IR under it has no count; an open one, and one with other sub-steps, do', async () => {
  const { data, steps } = waiting()
  const { user } = show(<Unit projectId="p" unitId="1A" onClose={() => {}} />, data)
  await user.click(screen.getByRole('button', { name: /^Plastering/ }))
  expect(screen.queryByText(/of 2 sub-steps/)).toBeNull()
  expect(within(screen.getByRole('group', { name: steps[0].step })).getByText('IR Approve required')).toBeVisible()
  cleanup()
  const other = waiting()
  other.steps[0].done = false
  Object.assign(other.steps[1], { subs: { ...IR, x: { name: 'Primer', order: 2 } }, subDone: ['x'] })
  const again = show(<Unit projectId="p" unitId="1A" onClose={() => {}} />, other.data)
  await again.user.click(screen.getByRole('button', { name: /^Plastering/ }))
  expect(within(screen.getByRole('group', { name: steps[0].step })).getByText('1 of 2 sub-steps')).toBeVisible()
  expect(within(screen.getByRole('group', { name: steps[1].step })).getByText('1 of 3 sub-steps')).toBeVisible()
})

const onScreen = (computer) => { globalThis.matchMedia = (q) => ({ matches: computer && q.includes('1080'), addEventListener() {}, removeEventListener() {} }) }
const tall = () => {
  const data = makeData()
  Object.assign(data.projects[0], { planWidth: 600, planHeight: 2500 })
  data.units.p.forEach((u, i) => { u.rect = { x: 200, y: 1000 + i * 100, w: 130, h: 96 } })
  return data
}
const box = (id) => ['x', 'y', 'width', 'height'].map((a) => +document.querySelector('#lot-' + id + ' rect').getAttribute(a))
test('a tall plan can be turned to fit a computer screen, and back; a unit still opens', async () => {
  onScreen(true)
  const data = tall(), [first] = data.units.p, n = data.units.p.length
  const { user } = show(<Project projectId="p" tab="plan" />, data)
  const view = () => document.querySelector('.plan svg').getAttribute('viewBox')
  expect([box(first.id), view()]).toEqual([[200, 1000, 130, 96], '0 0 600 2500'])
  const fit = screen.getByRole('button', { name: 'Fit the whole plan' })
  await user.click(fit)
  expect(fit).toHaveAttribute('aria-pressed', 'true')
  expect(box(first.id)).toEqual([1404, 200, 96, 130])
  expect(view()).toBe(`${1404 - (n - 1) * 100 - 100} 100 ${(n - 1) * 100 + 96 + 200} 330`)
  await user.click(document.querySelector('#lot-' + first.id))
  expect(screen.getByRole('dialog', { name: first.title })).toBeVisible()
  await user.click(screen.getByRole('button', { name: 'Close' }))
  await user.click(fit)
  expect(box(first.id)).toEqual([200, 1000, 130, 96])
})
test('no turning on a phone, or for a plan that is not tall', () => {
  onScreen(false)
  show(<Project projectId="p" tab="plan" />, tall())
  expect(screen.queryByRole('button', { name: /^Fit/ })).toBeNull()
  onScreen(true)
  show(<Project projectId="p" tab="plan" />)
  expect(screen.queryByRole('button', { name: /^Fit/ })).toBeNull()
})
