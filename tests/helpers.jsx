import { render } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { vi } from 'vitest'
import { makeCan, STARTING_ROLES } from '../src/logic/access.js'
import { DataContext, SessionContext, ToastContext } from '../src/data/contexts.js'
import { OpenContext } from '../src/popups/open.js'

let n = 0
export const work = (unitId, tradeId, more) => ({
  id: 'w' + ++n, unitId, tradeId, step: '', order: n, contractorIds: [], done: false, start: null, deadline: null, postponed: 0, note: '', ...more,
})
const unit = (id, more) => ({ id, label: id, building: '', title: 'Unit ' + id, rect: { x: 10, y: 10, w: 100, h: 80 }, mock: false, pm: [], sup: [], ...more })

/** One project, two units: 1A has Block works done and Plastering at 2 of 3 steps; 2A has Painting open. */
export function makeData({ role = 'admin', rules, ...more } = {}) {
  const member = { id: 'me@example.com', name: 'Me', role }
  const people = role === 'none' ? [] : [member.id]
  const roles = STARTING_ROLES.map((r) => (r.id === role ? { ...r, rules: { ...r.rules, ...rules } } : r))
  const data = {
    member,
    roles,
    projects: [{ id: 'p', name: 'Alpha', description: 'Two units', unitWord: 'villa', people, planWidth: 700, planHeight: 400 }],
    contractors: [{ id: 'c1', name: 'Ann Lee' }, { id: 'c2', name: 'Bob Roy' }],
    units: { p: [unit('1A'), unit('2A')] },
    trades: {
      p: [
        { id: 'block', name: 'Block works', weight: 3, order: 0 },
        { id: 'plas', name: 'Plastering', weight: 5, order: 1 },
        { id: 'paint', name: 'Painting', weight: 2, order: 2 },
      ],
    },
    works: {
      p: [
        work('1A', 'block', { done: true, contractorIds: ['c1'] }),
        work('1A', 'plas', { step: 'First fix', done: true, contractorIds: ['c1'] }),
        work('1A', 'plas', { step: 'Final ceiling', done: true, contractorIds: ['c2'] }),
        work('1A', 'plas', { step: 'Final walls' }),
        work('2A', 'paint'),
      ],
    },
    actions: new Proxy({}, { get: (t, k) => (t[k] ??= vi.fn()) }),
    online: true,
    waiting: false,
    newChat: [],
    newComments: {},
    markSeen: vi.fn(),
    useComments: () => [],
    useChat: () => [],
    useLog: () => [],
    useLogSince: () => [],
    useMembers: () => [],
    useImage: () => null,
    useInvoices: () => [],
    useVo: () => [],
    useGmails: () => ({}),
    ...more,
  }
  data.can = makeCan(member, roles, data.projects)
  return data
}

export function show(ui, data = makeData(), session = { signOut: vi.fn() }) {
  const toast = vi.fn()
  const open = vi.fn()
  const wrap = (x) => (
    <SessionContext value={session}>
      <ToastContext value={toast}>
        <OpenContext value={open}>
          <DataContext value={data}>{x}</DataContext>
        </OpenContext>
      </ToastContext>
    </SessionContext>
  )
  const view = render(wrap(ui))
  return { user: userEvent.setup(), data, toast, open, session, rerender: (x, d) => { data = d ?? data; view.rerender(wrap(x)) } }
}
