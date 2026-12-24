import { screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { keepOn, turnOff } from '../src/data/push.js'
import Menu from '../src/popups/Menu.jsx'
import Home from '../src/screens/Home.jsx'
import { show } from './helpers.jsx'

const fake = vi.hoisted(() => ({ devices: {}, token: 't1' }))
vi.mock('../src/data/firebase.js', () => ({ app: {}, db: {}, auth: {}, local: false }))
vi.mock('firebase/firestore', () => ({
  doc: (_, ...path) => path.join('/'), serverTimestamp: () => 'now',
  setDoc: async (path, data) => { if (fake.refuse) throw new Error('refused'); fake.devices[path] = data },
  deleteDoc: async (path) => void delete fake.devices[path],
}))
vi.mock('firebase/messaging', () => ({ getMessaging: () => ({}), getToken: async () => fake.token, deleteToken: async () => { fake.forgotten = true } }))

/** A browser that can show notifications, where the person gives this answer. */
function browser(answer, permission = 'default') {
  globalThis.PushManager = class {}
  globalThis.Notification = { permission, requestPermission: async () => (Notification.permission = answer) }
  Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: { ready: Promise.resolve({}) } })
}
beforeEach(() => {
  localStorage.clear()
  Object.assign(fake, { devices: {}, token: 't1', refuse: false, forgotten: false })
})
afterEach(() => {
  delete globalThis.PushManager
  delete globalThis.Notification
  delete navigator.serviceWorker
})
const MINE = { by: 'me@example.com', at: 'now' }
const account = () => show(<Menu section="account" onClose={() => {}} />)
const theSwitch = () => screen.getByRole('switch', { name: 'Daily notification' })
const chip = () => screen.queryByRole('button', { name: 'Turn on daily notification' })

test('switching it on saves this device under the person, switching it off removes it', async () => {
  browser('granted')
  const { user, toast } = account()
  expect(theSwitch()).not.toBeChecked()
  await user.click(theSwitch())
  await waitFor(() => expect(theSwitch()).toBeChecked())
  expect(fake.devices).toEqual({ 'devices/t1': MINE })
  expect(toast).toHaveBeenCalledWith('You will get a notification every day at about 10:00')
  await user.click(theSwitch())
  await waitFor(() => expect(theSwitch()).not.toBeChecked())
  expect(fake.devices).toEqual({})
  expect(fake.forgotten).toBe(true)
})
test('the button on Home is there until the person has answered', async () => {
  browser('granted')
  const { user } = show(<Home />)
  await user.click(chip())
  await waitFor(() => expect(chip()).toBeNull())
  expect(fake.devices).toEqual({ 'devices/t1': MINE })
})
test('after a no, nothing is saved and the account menu says how to allow it', async () => {
  browser('denied')
  const { user } = account()
  await user.click(theSwitch())
  expect(await screen.findByText(/Notifications are blocked/)).toBeVisible()
  expect(fake.devices).toEqual({})
})
test('it stays off and says so when it could not be saved', async () => {
  browser('granted')
  fake.refuse = true
  const { user, toast } = account()
  await user.click(theSwitch())
  await waitFor(() => expect(toast).toHaveBeenCalledWith('refused'))
  expect(theSwitch()).not.toBeChecked()
})
test('a browser without notifications gets a sentence, not a button', () => {
  account()
  expect(screen.queryByRole('switch')).toBeNull()
  expect(screen.getByText('This browser cannot show a daily notification.')).toBeVisible()
  show(<Home />)
  expect(chip()).toBeNull()
})
test('an address that changed takes the place of the old one, looked at once a day', async () => {
  browser('granted', 'granted')
  fake.devices['devices/t1'] = MINE
  fake.token = 't2'
  localStorage.setItem('np_push', JSON.stringify({ token: 't1', day: '2026-01-01' }))
  await keepOn('me@example.com')
  expect(fake.devices).toEqual({ 'devices/t2': MINE })
  fake.token = 't3'
  await keepOn('me@example.com')
  expect(fake.devices).toEqual({ 'devices/t2': MINE })
})
test('signing out where it was never on does nothing', async () => {
  await turnOff()
  expect(fake.forgotten).toBe(false)
})
