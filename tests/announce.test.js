import { beforeEach, expect, test, vi } from 'vitest'
import { announce } from '../src/data/announce.js'

const auth = vi.hoisted(() => ({ currentUser: { getIdToken: async () => 'mine' } }))
vi.mock('../src/data/firebase.js', () => ({ auth, local: true }))
beforeEach(() => { globalThis.fetch = vi.fn(async () => ({})) })

test('the script is told where the message is and who asks, not what it says', async () => {
  await announce('chat/m1')
  const [, options] = fetch.mock.calls[0]
  expect(JSON.parse(options.body)).toEqual({ path: 'chat/m1', idToken: 'mine' })
  expect(options).toMatchObject({ method: 'POST', credentials: 'omit', keepalive: true })
})
test('a script that does not answer disturbs nobody', async () => {
  fetch.mockRejectedValue(new Error('no connection'))
  await expect(announce('chat/m1')).resolves.toBeUndefined()
})
