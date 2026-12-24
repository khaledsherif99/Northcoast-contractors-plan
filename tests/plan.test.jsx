import { fireEvent, screen, within } from '@testing-library/react'
import { describe, expect, test } from 'vitest'
import { buildRows } from '../src/logic/progress.js'
import { fillFor } from '../src/screens/PlanView.jsx'
import Project from '../src/screens/Project.jsx'
import { navigate } from '../src/ui/history.js'
import { makeData, show, work } from './helpers.jsx'

const trades = [{ id: 't', name: 'T', weight: 1, order: 0 }]
const contractors = [{ id: 'c1', name: 'Ann Lee' }]
const rowsWith = (done, all, more) => buildRows(Array.from({ length: all }, (_, i) => work('u', 't', { step: 's' + i, done: i < done, ...more })), trades, 'u', '2026-12-15')
const fill = (rows, o) => fillFor(rows, { trade: null, mode: 'progress', contractors, mains: ['c1'], ...o })

describe('unit colours', () => {
  test.each([[0, 'var(--b0)'], [19, 'var(--b0)'], [20, 'var(--b1)'], [39, 'var(--b1)'], [40, 'var(--b2)'], [59, 'var(--b2)'], [60, 'var(--b3)'], [100, 'var(--b3)']])('%i%% is %s', (n, color) => {
    expect(fill(rowsWith(n, 100))).toEqual({ color, label: n + '%' })
  })
  test.each([
    ['done', rowsWith(1, 1), 'var(--b3)'],
    ['Ann', rowsWith(0, 1, { contractorIds: ['c1'] }), 'var(--b1)'],
    ['—', rowsWith(0, 1), '#e0a020'],
    ['none', [], '#c5ced6'],
  ])('one trade shows "%s"', (label, rows, color) => {
    expect(fill(rows, { trade: 't' })).toEqual({ color, label })
  })
})

test('the plan names who has the open steps', () => {
  const people = [...contractors, { id: 'c2', name: 'Bob Roy' }]
  const rows = (ids) => buildRows([work('u', 't', { step: 'a', done: true, contractorIds: ['c1'] }), work('u', 't', { step: 'b', contractorIds: ids })], trades, 'u', '2026-12-15')
  const label = (ids, o) => fill(rows(ids), { trade: 't', contractors: people, ...o }).label
  expect([label(['c2']), label([]), label(['c2'], { names: false }), label([], { names: false })]).toEqual(['Bob', '—', 'active', '—'])
})

const start = (data) => {
  navigate('p')
  return show(<Project projectId="p" tab="plan" />, data)
}
test('units open by click, Enter and Space, and say their progress', async () => {
  const { user } = start()
  const unit = screen.getByRole('button', { name: 'Unit 1A, 79 percent done' })
  for (const go of [() => user.click(unit), () => (unit.focus(), user.keyboard('{Enter}')), () => (unit.focus(), user.keyboard(' '))]) {
    await go()
    expect(screen.getByRole('dialog', { name: 'Unit 1A' })).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'Close' }))
  }
})
test('a late or often postponed unit is marked', () => {
  const data = makeData()
  Object.assign(data.works.p[3], { start: '2019-12-01', deadline: '2020-01-01' })
  data.works.p[4].postponed = 3
  start(data)
  expect(screen.getByRole('button', { name: /Unit 1A.*late or problem/ })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: /Unit 2A.*late or problem/ })).toBeInTheDocument()
})
test('photos can be changed only by people who can edit', () => {
  start(makeData({ role: 'supervisor' }))
  expect(screen.queryByRole('button', { name: /Change photo/ })).toBeNull()
})
test('choosing a trade relabels the units', async () => {
  const { user } = start()
  await user.click(screen.getByRole('button', { name: 'Painting' }))
  expect(within(screen.getByRole('button', { name: /Unit 1A/ })).getByText('none')).toBeInTheDocument()
  expect(within(screen.getByRole('button', { name: /Unit 2A/ })).getByText('—')).toBeInTheDocument()
})
test('a work no unit has is not offered, and a chosen one that goes away shows all works again', async () => {
  const data = makeData()
  data.trades.p.push({ id: 'old', name: 'Removed', weight: 10, order: 3 })
  const { user, rerender } = start(data)
  expect(screen.queryByRole('button', { name: 'Removed' })).toBeNull()
  await user.click(screen.getByRole('button', { name: 'Painting' }))
  rerender(<Project projectId="p" tab="plan" />, { ...data, works: { p: data.works.p.filter((w) => w.tradeId !== 'paint') } })
  expect(screen.queryByRole('button', { name: 'Painting' })).toBeNull()
  expect(screen.getByRole('button', { name: 'All works' })).toHaveAttribute('aria-pressed', 'true')
})

describe('a tap on the plan while a unit is open', () => {
  // jsdom has no layout: what lies under the finger is given here
  const tapOver = (element) => {
    document.elementsFromPoint = () => [element]
    fireEvent.click(document.querySelector('.modal.low'))
    delete document.elementsFromPoint
  }
  const lot = (id) => document.getElementById('lot-' + id)
  test('goes to the other unit without closing, from its top, and nothing stays armed', async () => {
    navigate('p')
    const { user } = show(<Project projectId="p" tab="plan" />)
    await user.click(lot('1A'))
    await user.click(screen.getByRole('button', { name: 'Reset dates of Unit 1A' }))
    const popup = screen.getByRole('dialog')
    const content = popup.querySelector('.modal-content')
    content.scrollTop = 50
    tapOver(lot('2A').querySelector('rect'))
    expect(screen.getByRole('heading', { name: 'Unit 2A' })).toBeVisible()
    expect(screen.getByRole('dialog')).toBe(popup)
    expect(content.scrollTop).toBe(0)
    expect(lot('2A')).toHaveClass('sel')
    expect(screen.getByRole('button', { name: 'Reset dates of Unit 2A' })).toBeVisible()
  })
  test('closes beside the units and on the open one', async () => {
    navigate('p')
    const { user } = show(<Project projectId="p" tab="plan" />)
    for (const under of [() => document.querySelector('.plan'), () => lot('1A')]) {
      await user.click(lot('1A'))
      tapOver(under())
      expect(screen.queryByRole('dialog')).toBeNull()
    }
  })
})
