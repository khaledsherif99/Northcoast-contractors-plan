import { act, render, screen } from '@testing-library/react'
import { expect, test, vi } from 'vitest'
import App, { Main } from '../src/App.jsx'
import { navigate } from '../src/ui/history.js'
import { makeData, show } from './helpers.jsx'

test('a signed-out visitor sees the sign-in screen', async () => {
  render(<App />)
  expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeVisible()
})
test('an app left open past midnight counts from the new day', () => {
  vi.useFakeTimers({ now: new Date(2026, 11, 15, 23, 59, 30) })
  const data = makeData()
  Object.assign(data.works.p[4], { start: '2026-12-01', deadline: '2026-12-16' })
  navigate('p', 'week')
  show(<Main />, data)
  expect(screen.getByRole('button', { name: /Painting/ })).toHaveTextContent('in 1 day')
  act(() => vi.advanceTimersByTime(60_000))
  expect(screen.getByRole('button', { name: /Painting/ })).toHaveTextContent('today')
  vi.useRealTimers()
})
