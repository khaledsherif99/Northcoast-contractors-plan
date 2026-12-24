import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, expect, test, vi } from 'vitest'
import { datesBack, datesOf } from '../src/logic/dates.js'
import { shortName } from '../src/logic/contractors.js'
import { useToast } from '../src/data/contexts.js'
import Chat from '../src/popups/Chat.jsx'
import Comments from '../src/popups/Comments.jsx'
import Home from '../src/screens/Home.jsx'
import WeekView from '../src/screens/WeekView.jsx'
import { fillFor } from '../src/screens/PlanView.jsx'
import Toasts from '../src/ui/Toasts.jsx'
import { makeData, show, work } from './helpers.jsx'

vi.mock('../src/data/firebase.js', () => ({ db: {}, auth: {}, app: {}, local: true }))
vi.mock('../src/ui/confirmAfter.js', () => ({ CONFIRM_AFTER: 0 }))
beforeEach(() => { localStorage.clear(); sessionStorage.clear() })

const late = (id, more) => work('1A', 'block', { id, deadline: '2020-01-05', start: null, postponed: 1, ...more })
const cleared = (id) => late(id, { deadline: null, postponed: 0 })

test('only dates that were there are kept, and only works still without one get them back', () => {
  const items = datesOf([late('a'), late('b'), late('gone'), cleared('none')])
  expect(items).toEqual(['a', 'b', 'gone'].map((id) => ({ id, start: null, deadline: '2020-01-05', postponed: 1 })))
  expect(datesBack([cleared('a'), late('b', { deadline: '2027-01-01' })], items).map((i) => i.id)).toEqual(['a'])
})
test('clearing offers Undo in the message, and in This week after the message is closed', async () => {
  const data = makeData({ works: { p: [late('a'), late('b')] } })
  data.actions.clearDates.mockImplementation((_, list) => datesOf(list))
  data.actions.restoreDates.mockReturnValue(2)
  const view = show(<WeekView projectId="p" onUnit={() => {}} />, data)
  const back = () => screen.queryByRole('button', { name: /put back the dates of 2 works/ })
  expect(back()).toBeNull()
  await view.user.click(screen.getByRole('button', { name: /Reset all dates/ }))
  await view.user.click(screen.getByRole('button', { name: /again/ }))
  const items = datesOf(data.works.p)
  const [text, action] = view.toast.mock.lastCall
  expect([text, action.label]).toEqual(['Cleared the dates of 2 works', 'Undo'])
  view.rerender(<WeekView projectId="p" onUnit={() => {}} />, { ...data, works: { p: [cleared('a'), cleared('b')] } })
  await view.user.click(back())
  expect(data.actions.restoreDates).toHaveBeenCalledWith('p', items)
  expect(back()).toBeNull() // used once
})
test('without the right to dates there is no Undo', () => {
  localStorage.setItem('everywhere/me@example.com/dates/p', JSON.stringify([{ at: 1, items: datesOf([late('a')]) }]))
  show(<WeekView projectId="p" onUnit={() => {}} />, makeData({ role: 'supervisor', works: { p: [cleared('a')] } }))
  expect(screen.queryByRole('button', { name: /put back/ })).toBeNull()
})
test('the button of a message closes it', async () => {
  const run = vi.fn()
  const Say = () => { const toast = useToast(); return <button onClick={() => toast('Cleared', { label: 'Undo', run })}>go</button> }
  render(<Toasts><Say /></Toasts>)
  await userEvent.click(screen.getByText('go'))
  await userEvent.click(screen.getByText('Undo'))
  expect(run).toHaveBeenCalledOnce()
  expect(screen.queryByText('Cleared')).toBeNull()
})

test('an unsent message is there again, and gone once sent', async () => {
  const box = () => screen.getByLabelText('Message')
  const first = show(<Chat onClose={() => {}} />)
  await first.user.type(box(), 'not sent yet')
  first.rerender(null)
  const { user, data, rerender } = show(<Chat onClose={() => {}} />)
  expect(box()).toHaveValue('not sent yet')
  await user.click(screen.getByRole('button', { name: 'Send' }))
  expect(data.actions.sendChat).toHaveBeenCalledWith('not sent yet')
  rerender(null)
  show(<Chat onClose={() => {}} />)
  expect(box()).toHaveValue('')
})
test('an unsent comment stays with its own work', async () => {
  const of = (tradeId) => <Comments projectId="p" unitId="1A" tradeId={tradeId} list={[]} />
  const { user, rerender } = show(of('block'))
  await user.type(screen.getByLabelText('Comment'), 'for block')
  rerender(of('plas'))
  expect(screen.getByLabelText('Comment')).toHaveValue('')
  rerender(of('block'))
  expect(screen.getByLabelText('Comment')).toHaveValue('for block')
})

test('a late work shows all its contractors', () => {
  const data = makeData({ works: { p: [late('a', { contractorIds: ['c1', 'c2'] })] } })
  show(<Home />, data)
  expect(screen.getByRole('button', { name: /days late.*Ann Lee & Bob Roy/ })).toBeInTheDocument()
  show(<WeekView projectId="p" onUnit={() => {}} />, data)
  expect(within(screen.getByRole('region', { name: 'Overdue' })).getByText(/Ann Lee & Bob Roy/)).toBeInTheDocument()
})

const people = ['Ahmed Kotb', 'ahmed el baramawy', 'Ahmed Sakr', 'Ahmed Samir Sheta', 'Namos', 'Akra Paints', 'Ali', 'Ali Hassan', 'Ali Has'].map((name, i) => ({ id: 'c' + i, name }))
test('names on the plan tell people with the same first name apart', () => {
  expect(people.map((c) => shortName(c, people))).toEqual(['Ahmed K.', 'ahmed b.', 'Ahmed Sak.', 'Ahmed Sam.', 'Namos', 'Akra', 'Ali', 'Ali Hass.', 'Ali Has'])
})
test('the plan says when there is more than one', () => {
  const rows = [{ tradeId: 't', done: false, steps: [{ done: false, contractorIds: ['c0', 'c4'] }] }]
  expect(fillFor(rows, { trade: 't', contractors: people }).label).toBe('Ahmed K. +1')
})
