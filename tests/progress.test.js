import { expect, test } from 'vitest'
import { subsOf, withSubs, buildRows, projectProgress, unitFlags, unitProgress, irMissing, weightShares, percentOf } from '../src/logic/progress.js'

const today = '2026-12-15'
let n = 0
const work = (tradeId, step, done, more) => ({
  id: 'w' + ++n, unitId: 'u1', tradeId, step, done, order: n, contractorIds: [], start: null, deadline: null, postponed: 0, note: '', ...more,
})
const trades = [
  { id: 'paint', name: 'Painting', weight: 2, order: 2 },
  { id: 'block', name: 'Block works', weight: 3, order: 0 },
  { id: 'plas', name: 'Plastering', weight: 5, order: 1 },
]
const works = [
  work('paint', '', false),
  work('block', '', true),
  work('plas', 'First fix', true), work('plas', 'Final ceiling', true), work('plas', 'Final walls', false),
]
const rows = (w = works, t = trades) => buildRows(w, t, 'u1', today)

test('a category adds its weight times the share of finished steps', () => {
  expect(unitProgress(rows())).toBeCloseTo((3 + (5 * 2) / 3) / 10)
})
test('rows follow the category order', () => {
  expect(rows().map((r) => r.name)).toEqual(['Block works', 'Plastering', 'Painting'])
})
test('a category is done only when every step is done', () => {
  expect(rows()[1]).toMatchObject({ done: false, hasSteps: true })
  expect(rows(works.map((w) => ({ ...w, done: true })))[1].done).toBe(true)
})
test('a category without steps is done when its only work is done', () => {
  expect(rows()[0]).toMatchObject({ done: true, hasSteps: false })
})
test('works of other units are left out', () => {
  expect(rows([...works, work('paint', '', true, { unitId: 'u2' })])[2].done).toBe(false)
})
test('a category the unit does not have is left out of its total weight', () => {
  expect(unitProgress(rows([work('block', '', true)]))).toBe(1)
})
test('no works, or only weights of 0, gives 0', () => {
  expect(unitProgress([])).toBe(0)
  expect(unitProgress(rows(works, trades.map((t) => ({ ...t, weight: 0 }))))).toBe(0)
})
test('a work whose category is missing counts with weight 1', () => {
  expect(rows([work('gone', '', true)], [])[0].weight).toBe(1)
})
test('project progress is the plain average of its units', () => {
  const two = [work('block', '', true), work('block', '', false, { unitId: 'u2' })]
  expect(projectProgress([{ id: 'u1' }, { id: 'u2' }], two, trades, today)).toBe(0.5)
  expect(projectProgress([], [], [], today)).toBe(0)
})
test('weight shares add up to the whole', () => {
  expect([...weightShares(trades)]).toEqual([['paint', 0.2], ['block', 0.3], ['plas', 0.5]])
  expect(weightShares([{ id: 'a', weight: 0 }]).get('a')).toBe(0)
})
test('counts late, due soon and problem steps', () => {
  const r = rows([
    work('plas', 'a', false, { start: '2026-12-01', deadline: '2026-12-10', postponed: 3 }),
    work('plas', 'b', false, { start: '2026-12-01', deadline: '2026-12-16' }),
    work('paint', '', true, { start: '2026-11-01', deadline: '2026-12-01', postponed: 4 }),
  ])
  expect(unitFlags(r, today)).toEqual({ late: 1, soon: 1, problem: 1 })
  expect(r[0]).toMatchObject({ late: true, soon: true, daysLeft: -5, postponed: 3, problem: 3 })
})

test.each([
  ['start and deadline', [['2026-12-01', '2026-12-27']], 12, true, false, null],
  ['only a deadline', [[null, '2026-12-27']], 12, true, false, null],
  ['no dates', [[null, null]], null, false, true, null],
  ['only a start', [['2026-12-01', null]], null, false, false, null],
  ['a start on today', [['2026-12-15', '2026-12-27']], 12, true, false, null],
  ['a start still ahead', [['2026-12-18', '2026-12-27']], null, false, true, 3],
  ['a late deadline before the start', [['2026-12-18', '2026-12-01']], null, false, true, 3],
  ['a nearer step without a start', [['2026-12-01', '2026-12-27'], [null, '2026-12-20']], 5, true, false, null],
  ['a nearer step not started', [['2026-12-01', '2026-12-27'], ['2026-12-17', '2026-12-20']], 12, true, false, 2],
  ['a finished step with both dates', [['2026-12-01', '2026-12-16', true], [null, '2026-12-27']], 12, true, false, null],
])('countdown of a work with %s', (_, steps, daysLeft, counted, notStarted, startsIn) => {
  const list = steps.map(([start, deadline, done = false], i) => work('plas', 's' + i, done, { start, deadline }))
  const row = rows(list)[0]
  expect(row).toMatchObject({ daysLeft, counted, notStarted, startsIn })
  expect(row.late || row.soon).toBe(row.daysLeft !== null && row.daysLeft <= 3)
})
test('a finished work is never waiting to start', () => {
  expect(rows([work('plas', '', true, { start: '2027-01-01', deadline: '2027-02-01' })])[0]).toMatchObject({ notStarted: false, startsIn: null })
})

test.each([[0, 0], [0.004, 0], [0.12, 12], [0.9974, 99], [0.99999, 99], [1, 100]])('%s is shown as %s%%: 100 only when everything is done', (share, shown) => {
  expect(percentOf(share)).toBe(shown)
})

test('the IR never finishes or holds a step; what is missing of it is told once the step is done', () => {
  const subs = { s: { name: 'IR Submit', order: 0 }, a: { name: 'IR Approved', order: 1 } }
  const step = (done, subDone, more) => withSubs(work('plas', 'First fix', done, { subs, subDone, ...more }))
  for (const ticks of [[], ['s'], ['a'], ['s', 'a']]) for (const done of [true, false]) expect(rows([step(done, ticks)])[0]).toMatchObject({ done, share: done ? 1 : 0 })
  expect([[], ['s'], ['a'], ['s', 'a']].map((ticks) => irMissing(step(true, ticks)))).toEqual([['Submit', 'Approve'], ['Approve'], ['Submit'], []])
  expect(irMissing(step(false, []))).toEqual([])
  expect(irMissing(step(true, [], { subs: { s: subs.s } }))).toEqual(['Submit'])
  const mixed = { ...subs, x: { name: 'Pipes', order: 2 } }
  expect([step(true, ['s', 'a'], { subs: mixed }).done, step(false, ['x'], { subs: mixed }).done]).toEqual([false, true])
})
test('the IR boxes of the electric first fix are missed in the same way', () => {
  const at = (done, more, trade = 'Electric') => irMissing(work('el', 'First fix', done, more), trade)
  expect([at(true), at(true, { irSubmitted: true }), at(true, { irSubmitted: true, irApproved: true }), at(false, { irSubmitted: true }), at(true, {}, 'Plumbing')]).toEqual([['Submit', 'Approve'], ['Approve'], [], [], []])
})
test('a step with sub-steps counts partly, and is done when all are', () => {
  const subs = { a: { name: 'Wires', order: 1 }, b: { name: 'Pipes', order: 0 }, gone: { order: 2 } }
  const step = (subDone) => withSubs(work('plas', 'First fix', false, { subs, subDone }))
  expect(subsOf(step(['a'])).map((s) => [s.name, s.done])).toEqual([['Pipes', false], ['Wires', true]])
  expect(rows([step(['a']), work('plas', 'Final fix', true)])[0]).toMatchObject({ share: 0.75, done: false })
  expect(rows([step(['a', 'b'])])[0]).toMatchObject({ share: 1, done: true })
})
