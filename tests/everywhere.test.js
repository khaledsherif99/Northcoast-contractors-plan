import { expect, test } from 'vitest'
import { planUndo } from '../src/logic/everywhere.js'

const subs = { a: { name: 'Pipes', order: 0 } }
const work = { id: 'w', unitId: 'u', tradeId: 't', step: 'Fix', subs, contractorIds: [], done: false, start: null, deadline: null, note: '' }
const item = (kind) => ({ id: 'w', kind, step: 'Fix', done: false, subs: { a: 'Pipes' } })
const other = { ...work, id: 'x', step: 'Second' }

test.each([
  ['new', {}, [], 1], ['new', { step: 'Mine' }, [], 0], ['new', { contractorIds: ['c'] }, [], 0], ['new', { deadline: '2027-01-01' }, [], 0], ['new', { irSubmitted: true }, [], 0],
  ['new', { subDone: ['a'] }, [], 0], ['new', { subs: { a: { name: 'Tubes', order: 0 } } }, [], 0], ['new', { subs: { ...subs, b: { name: 'Mine', order: 1 } } }, [], 0], ['new', {}, [other], 1],
  ['split', { contractorIds: ['c'], deadline: '2027-01-01' }, [], 1], ['split', {}, [other], 0],
  ['step', { contractorIds: ['c'], subs: { ...subs, b: { name: 'Mine', order: 1 } }, subDone: ['b'] }, [], 1], ['step', { subDone: ['a'] }, [], 0],
])('undoing a %s changed by %o, next to %o: %i', (kind, change, others, undone) => {
  const got = planUndo([{ ...work, ...change }, ...others], [item(kind)])
  expect([got.undo.length, got.kept]).toEqual([undone, 1 - undone])
})
test('what was removed by hand is neither undone nor kept', () => {
  expect(planUndo([], [item('new')])).toEqual({ undo: [], kept: 0 })
  expect(planUndo([{ ...work, subs: {} }], [item('step')])).toEqual({ undo: [], kept: 0 })
})
