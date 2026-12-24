import { expect, test } from 'vitest'
import { daysLeft, dueStatus, started, startsIn, todayIso } from '../src/logic/dates.js'

const today = '2026-12-15'
const due = (deadline, done = false, start = '2026-12-01') => dueStatus({ done, deadline, start }, today)

test('today is the local calendar day', () => {
  expect(todayIso(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05')
  expect(todayIso(new Date(2026, 0, 5, 0, 1))).toBe('2026-01-05')
})
test('counts days across a year end', () => {
  expect(daysLeft('2027-01-01', '2026-12-31')).toBe(1)
  expect(daysLeft('2026-12-12', today)).toBe(-3)
})
test('late from the day after the deadline', () => {
  expect(due('2026-12-14')).toBe('late')
})
test('due soon from today up to 3 days ahead', () => {
  expect(due('2026-12-15')).toBe('soon')
  expect(due('2026-12-18')).toBe('soon')
  expect(due('2026-12-19')).toBe(null)
})
test('finished work and work without a deadline are never due', () => {
  expect(due('2026-12-01', true)).toBe(null)
  expect(due(null)).toBe(null)
})
test('a deadline without a start date counts', () => {
  expect(due('2026-12-14', false, null)).toBe('late')
  expect(due('2026-12-15', false, null)).toBe('soon')
  expect(due('2026-12-19', false, null)).toBe(null)
  expect(due('2026-12-01', true, null)).toBe(null)
  expect(dueStatus({ done: false, deadline: '2026-12-01' }, today)).toBe('late') // older works may lack the field
})
test('with a start date the count runs only from that day on', () => {
  expect(due('2026-12-01', false, '2026-12-16')).toBe(null)
  expect(due('2026-12-16', false, '2026-12-16')).toBe(null) // starts tomorrow
  expect(due('2026-12-16', false, '2026-12-15')).toBe('soon') // starts today
  expect(due('2026-12-14', false, '2026-12-15')).toBe('late')
})
test('days until the start', () => {
  expect(started({ start: '2026-12-15' }, today)).toBe(true)
  expect(started({ start: '2026-12-16' }, today)).toBe(false)
  expect(started({ start: null }, today)).toBe(false)
  expect(started({ start: null, deadline: '2027-01-01' }, today)).toBe(true)
  expect(startsIn({ start: '2026-12-20' }, today)).toBe(5)
  expect(startsIn({ start: '2026-12-20', done: true }, today)).toBe(null)
  expect(startsIn({ start: '2026-12-10' }, today)).toBe(null)
  expect(startsIn({ start: null }, today)).toBe(null)
})
