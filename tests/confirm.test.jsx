import { act, fireEvent, render, screen } from '@testing-library/react'
import { expect, test, vi } from 'vitest'
import ConfirmButton from '../src/ui/ConfirmButton.jsx'

vi.unmock('../src/ui/confirmAfter.js') // the real wait

test('a double tap does not confirm; a second tap after a moment does', () => {
  vi.useFakeTimers()
  const run = vi.fn()
  render(<ConfirmButton label="Delete" confirmLabel="Tap again" onConfirm={run} />)
  const tap = () => fireEvent.click(screen.getByRole('button'))
  tap()
  act(() => vi.advanceTimersByTime(200))
  tap()
  expect(run).not.toHaveBeenCalled()
  expect(screen.getByRole('button', { name: 'Tap again' })).toBeVisible() // still asking
  act(() => vi.advanceTimersByTime(400))
  tap()
  expect(run).toHaveBeenCalledOnce()
  vi.useRealTimers()
})
