import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, test, vi } from 'vitest'
import { InstallButton } from '../src/ui/install.jsx'
import Home from '../src/screens/Home.jsx'
import { show } from './helpers.jsx'

const offer = (outcome = 'accepted') => {
  const e = new Event('beforeinstallprompt', { cancelable: true })
  e.prompt = vi.fn()
  e.userChoice = Promise.resolve({ outcome })
  act(() => void dispatchEvent(e))
  return e
}
const button = () => screen.queryByRole('button', { name: /Add to Home Screen/ })
afterEach(() => {
  act(() => void dispatchEvent(new Event('appinstalled'))) // forget the offer between tests
  delete globalThis.matchMedia
})

test('nothing to press until the browser offers to install, as on iPhone', () => {
  render(<InstallButton />)
  expect(button()).toBeNull()
})
test('on Android the button asks the browser to install, once', async () => {
  render(<InstallButton />)
  const e = offer()
  expect(e.defaultPrevented).toBe(true) // our button instead of the browser's own banner
  await userEvent.click(button())
  expect(e.prompt).toHaveBeenCalledTimes(1)
  expect(button()).toBeNull()
})
test('saying no hides it until the browser offers again', async () => {
  render(<InstallButton />)
  offer('dismissed')
  await userEvent.click(button())
  expect(button()).toBeNull()
  offer()
  expect(button()).not.toBeNull()
})
test('gone once installed, and never shown in the app opened from the Home Screen', () => {
  render(<InstallButton />)
  offer()
  act(() => void dispatchEvent(new Event('appinstalled')))
  expect(button()).toBeNull()
  globalThis.matchMedia = (q) => ({ matches: q === '(display-mode: standalone)' })
  offer()
  expect(button()).toBeNull()
})
test('Home shows it next to Add project', () => {
  show(<Home />)
  offer()
  expect(button()).toBeVisible()
  expect(screen.getByRole('button', { name: '+ Add project' })).toBeVisible()
})
