import { useState } from 'react'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, test, vi } from 'vitest'
import Popup from '../src/ui/Popup.jsx'
import ConfirmButton from '../src/ui/ConfirmButton.jsx'
import { navigate, useRoute } from '../src/ui/history.js'

function Two() {
  const [one, setOne] = useState(false)
  const [two, setTwo] = useState(false)
  const route = useRoute()
  return (
    <>
      <output>{route.projectId ?? 'home'}/{route.tab}</output>
      <button onClick={() => setOne(true)}>Open one</button>
      {one && (
        <Popup title="One" onClose={() => setOne(false)}>
          <button onClick={() => setTwo(true)}>Open two</button>
          <button onClick={() => { setOne(false); navigate('q') }}>Leave</button>
          {two && <Popup title="Two" onClose={() => setTwo(false)}>inner</Popup>}
        </Popup>
      )}
    </>
  )
}
const dialogs = () => screen.queryAllByRole('dialog').map((d) => d.getAttribute('aria-label'))
const settle = () => act(() => new Promise((r) => setTimeout(r, 60)))
const start = async (both) => {
  const user = userEvent.setup()
  render(<Two />)
  await user.click(screen.getByText('Open one'))
  if (both) await user.click(screen.getByText('Open two'))
  await settle()
  return user
}

test('closes with ×, Escape and a tap outside', async () => {
  const user = await start()
  await user.click(screen.getByRole('button', { name: 'Close' }))
  expect(dialogs()).toEqual([])
  await user.click(screen.getByText('Open one'))
  await user.keyboard('{Escape}')
  expect(dialogs()).toEqual([])
  await user.click(screen.getByText('Open one'))
  fireEvent.click(screen.getByRole('dialog'))
  expect(dialogs()).toEqual([])
  await settle()
})
test('the phone Back button closes only the top popup', async () => {
  await start(true)
  expect(dialogs()).toEqual(['One', 'Two'])
  history.back()
  await waitFor(() => expect(dialogs()).toEqual(['One']))
  history.back()
  await waitFor(() => expect(dialogs()).toEqual([]))
})
test('a busy popup stays open on Back, and Back never leaves the app', async () => {
  const closed = vi.fn(() => false)
  render(<Popup title="Busy" onClose={closed}>working</Popup>)
  const entries = history.length
  for (const times of [1, 2]) {
    history.back()
    await waitFor(() => expect(closed).toHaveBeenCalledTimes(times))
    await settle()
  }
  expect(dialogs()).toEqual(['Busy'])
  expect(history.length).toBe(entries)
})
test('closing with the back arrow uses up the entry Back would have used', async () => {
  navigate('p')
  const user = await start(true)
  await user.click(screen.getByRole('button', { name: 'Back' }))
  await settle()
  expect(dialogs()).toEqual(['One'])
  history.back()
  await waitFor(() => expect(dialogs()).toEqual([]))
  expect(screen.getByText('p/plan')).toBeInTheDocument()
})
test('moving to another project from a popup lands there', async () => {
  navigate('p')
  const user = await start()
  await user.click(screen.getByText('Leave'))
  await settle()
  expect(screen.getByText('q/plan')).toBeInTheDocument()
  expect(location.hash).toBe('#/q/plan')
})
test('focus returns to the button that opened it', async () => {
  const user = await start()
  await user.click(screen.getByRole('button', { name: 'Close' }))
  await settle()
  expect(screen.getByText('Open one')).toHaveFocus()
})
test('a destructive button needs a second tap within 3 seconds', () => {
  vi.useFakeTimers()
  const run = vi.fn()
  render(<ConfirmButton label="Delete" confirmLabel="Tap again to delete" onConfirm={run} />)
  fireEvent.click(screen.getByRole('button', { name: 'Delete' }))
  expect(run).not.toHaveBeenCalled()
  act(() => vi.advanceTimersByTime(3100))
  fireEvent.click(screen.getByRole('button', { name: 'Delete' }))
  expect(run).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: 'Tap again to delete' }))
  expect(run).toHaveBeenCalledOnce()
  vi.useRealTimers()
})
test('a damaged link opens Home instead of stopping the app', () => {
  render(<Two />)
  act(() => {
    history.replaceState(null, '', '#/almond%/plan')
    dispatchEvent(new PopStateEvent('popstate'))
  })
  expect(screen.getByRole('status')).toHaveTextContent('home/plan')
  act(() => navigate('q'))
  expect(screen.getByRole('status')).toHaveTextContent('q/plan')
})
