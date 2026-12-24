import { act, render, screen, within } from '@testing-library/react'
import { beforeEach, expect, test, vi } from 'vitest'
import { loadSeen, useFresh } from '../src/data/fresh.js'
import Chat from '../src/popups/Chat.jsx'
import Unit from '../src/popups/Unit.jsx'
import Home from '../src/screens/Home.jsx'
import Project from '../src/screens/Project.jsx'
import NavBar from '../src/ui/NavBar.jsx'
import { makeData, show } from './helpers.jsx'

const heard = vi.hoisted(() => ({}))
vi.mock('../src/data/firebase.js', () => ({ db: {}, auth: {}, app: {}, local: true }))
vi.mock('../src/data/live.js', () => ({ toList: (x) => x, listen: (place, next) => { heard[place] = next; return () => {} } }))
vi.mock('firebase/firestore', async (real) => ({ ...(await real()), collection: (_, place) => place, where: () => null, query: (place) => place }))

const T = 1_800_000_000_000
const msg = (id, more) => ({ id, by: 'mia@x.co', name: 'Mia', text: 'hi', at: T + 1000, unitId: '1A', tradeId: null, ...more })
const stamped = (id) => msg(id, { at: { toMillis: () => T + 1000 } }) // as Firestore gives it
let now
function Probe() {
  now = useFresh('me@x.co', ['chat', 'projects/p/comments'])
  return null
}
const ids = (place = 'chat') => now.fresh(place).map((m) => m.id)
beforeEach(() => {
  localStorage.clear()
  vi.useFakeTimers({ now: T, toFake: ['Date'] })
  return () => vi.useRealTimers()
})

test('new are those of others, written since the first time here, until they are seen', () => {
  render(<Probe />)
  act(() => heard.chat([msg('a'), msg('b', { at: { toMillis: () => T + 2000 } }), msg('mine', { by: 'me@x.co' }), msg('old', { at: T - 5 })]))
  expect(ids()).toEqual(['a', 'b'])
  act(() => now.markSeen([msg('a')]))
  expect(ids()).toEqual(['b'])
  expect(ids('projects/p/comments')).toEqual([])
  expect(ids('projects/other/comments')).toEqual([])
})
test('what was read stays read after the app is closed, and another tab hears of it', () => {
  const { unmount } = render(<Probe />)
  act(() => now.markSeen([msg('a')]))
  unmount()
  render(<Probe />)
  act(() => heard.chat([msg('a'), msg('b')]))
  expect(ids()).toEqual(['b'])
  localStorage.setItem('np_seen', JSON.stringify({ by: 'me@x.co', since: T, read: { b: T + 1000, a: T + 1000 } }))
  act(() => void dispatchEvent(new StorageEvent('storage', { key: 'np_seen' })))
  expect(ids()).toEqual([])
})
test('the next person on this device starts anew, and what is over 30 days old is forgotten', () => {
  localStorage.setItem('np_seen', JSON.stringify({ by: 'me@x.co', since: T, read: { a: T + 5 } }))
  expect(loadSeen('mia@x.co')).toEqual({ by: 'mia@x.co', since: T, read: {} })
  expect(loadSeen('me@x.co')).toEqual({ by: 'me@x.co', since: T, read: { a: T + 5 } })
  expect(loadSeen('me@x.co', T + 31 * 864e5)).toEqual({ by: 'me@x.co', since: T + 864e5, read: {} })
})

const news = (more) => makeData({ newComments: { p: [msg('n'), msg('w', { tradeId: 'block' }), msg('w2', { tradeId: 'block' })] }, newChat: [msg('c')], ...more })
test('the number is on Chat, the project, its unit and the work', async () => {
  show(<NavBar />, news())
  expect(screen.getByRole('button', { name: /Chat/ })).toHaveTextContent('1 new')
  show(<Home />, news())
  expect(screen.getByRole('button', { name: /Alpha.*3 new comments/ })).toBeInTheDocument()
  const { user } = show(<Project projectId="p" tab="plan" />, news())
  expect(screen.getByRole('button', { name: /^Unit 1A,.*3 new comments/ })).toBeInTheDocument()
  await user.click(within(screen.getByRole('group', { name: 'New comments' })).getByRole('button', { name: /Unit 1A/ }))
  expect(within(screen.getByRole('dialog')).getByRole('button', { name: /^Notes/ })).toHaveTextContent('1 new')
  expect(within(screen.getByRole('dialog')).getByRole('button', { name: /^Block works.*2\s*new/ })).toBeInTheDocument()
})
test('nothing is shown when nothing is new', () => {
  show(<><NavBar /><Home /><Project projectId="p" tab="plan" /></>)
  expect(screen.queryByText(/new/)).toBeNull()
})
test('opening the chat or the notes marks them, opening the unit does not', async () => {
  const chat = [stamped('c')], data = news({ useChat: () => chat, useComments: () => [stamped('n')] })
  const { user } = show(<Unit projectId="p" unitId="1A" onClose={() => {}} />, data)
  expect(data.markSeen).not.toHaveBeenCalled()
  await user.click(screen.getByRole('button', { name: /^Notes/ }))
  expect(data.markSeen.mock.lastCall[0].map((m) => m.id)).toEqual(['n'])
  show(<Chat onClose={() => {}} />, data)
  expect(data.markSeen).toHaveBeenLastCalledWith([...chat, ...data.newChat]) // also what is too old for the list
})
test('messages that come while the app is in the background stay new', () => {
  const hidden = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden')
  const data = news({ useChat: () => [stamped('c')] })
  show(<Chat onClose={() => {}} />, data)
  expect(data.markSeen).not.toHaveBeenCalled()
  hidden.mockReturnValue('visible')
  document.dispatchEvent(new Event('visibilitychange'))
  expect(data.markSeen).toHaveBeenCalledOnce()
  hidden.mockRestore()
})
