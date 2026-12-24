import { readFileSync } from 'node:fs'
import { act, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { Main } from '../src/App.jsx'
import { navigate } from '../src/ui/history.js'
import { makeData, show } from './helpers.jsx'

const SOURCE = readFileSync('public/push.js', 'utf8')

/** A small service worker that runs public/push.js. */
function worker() {
  const on = {}, kept = new Map()
  const w = { badge: 0, shown: [], windows: [], opened: [], kept }
  const cache = { match: async (k) => kept.get(k), put: async (k, v) => void kept.set(k, v) }
  const self = {
    addEventListener: (name, fn) => { on[name] = fn },
    navigator: { setAppBadge: async (n) => { w.badge = n } },
    registration: { scope: 'https://x/app/', showNotification: async (title, options) => void w.shown.push({ title, ...options }) },
    clients: { matchAll: async () => w.windows, openWindow: async (url) => void w.opened.push(url) },
  }
  class Response { constructor(text) { this.saved = text } async text() { return this.saved } }
  new Function('self', 'caches', 'Response', SOURCE)(self, { open: async () => cache }, Response)
  const fire = (name, event) => new Promise((done) => on[name]({ ...event, waitUntil: (p) => p.then(done) }))
  w.self = self
  w.push = (data) => fire('push', { data: { json: () => ({ data }) } })
  w.tap = (link) => fire('notificationclick', { notification: { close() {}, data: { link } } })
  return w
}

test('each notification adds one to the number on the icon, also two at once', async () => {
  const w = worker()
  await w.push({ title: 'Mia in Team chat', body: 'hi', tag: 'm1', link: 'chat' })
  await Promise.all([w.push({ tag: 'm2' }), w.push({ tag: 'm3' })])
  expect(w.badge).toBe(3)
  expect(w.shown[0]).toMatchObject({ title: 'Mia in Team chat', body: 'hi', tag: 'm1', data: { link: 'chat' } })
  w.kept.clear() // the app was opened
  await w.push({})
  expect(w.badge).toBe(1)
  expect(w.shown.at(-1).tag).toBe('daily')
})
test('no number while the app is on the screen, and none where icons cannot have one', async () => {
  const w = worker()
  w.windows = [{ visibilityState: 'visible' }]
  await w.push({})
  expect(w.badge).toBe(0)
  w.windows = []
  delete w.self.navigator.setAppBadge
  await w.push({})
  expect(w.shown).toHaveLength(2)
})
test('a tap goes to what it is about, in the open app or a new one', async () => {
  const w = worker()
  await w.tap('p/1A')
  await w.tap(undefined)
  expect(w.opened).toEqual(['https://x/app/?open=p%2F1A', 'https://x/app/'])
  const app = { url: 'https://x/app/#/p/plan', postMessage: vi.fn(), focus: vi.fn(async () => {}) }
  w.windows = [app]
  await w.tap('chat')
  expect(app.postMessage).toHaveBeenCalledWith({ open: 'chat' })
  expect(app.focus).toHaveBeenCalledOnce()
})

let heard
beforeEach(() => {
  navigate(null)
  Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: { ready: new Promise(() => {}), getRegistration: async () => null, addEventListener: (_, fn) => { heard = fn }, removeEventListener() {} } })
  navigator.clearAppBadge = vi.fn(async () => {})
})
afterEach(() => {
  delete navigator.serviceWorker
  delete navigator.clearAppBadge
})
const tapped = (link) => act(async () => heard({ data: { open: link } }))
const dialog = () => screen.queryByRole('dialog')?.getAttribute('aria-label')

test('opening the app clears the number', async () => {
  show(<Main />)
  await vi.waitFor(() => expect(navigator.clearAppBadge).toHaveBeenCalledOnce())
})
test('a tapped comment opens its unit, also when another unit of the project is open', async () => {
  show(<Main />)
  await tapped('p/1A')
  expect(dialog()).toBe('Unit 1A')
  await tapped('p/2A')
  expect(dialog()).toBe('Unit 2A')
})
test('a tapped chat message opens the chat, also when the tap started the app', async () => {
  history.replaceState(null, '', '/?open=chat')
  show(<Main />)
  expect(dialog()).toBe('Team chat')
  expect(location.search).toBe('')
})
test('a link to something the person may not see does nothing', async () => {
  show(<Main />, makeData({ role: 'manager', rules: { chat: false } }))
  await tapped('chat')
  await tapped('gone/1A')
  expect(dialog()).toBeUndefined()
})
