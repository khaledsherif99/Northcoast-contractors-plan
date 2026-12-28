import { act, fireEvent, screen, within } from '@testing-library/react'
import { describe, expect, test, vi } from 'vitest'
import { todayIso } from '../src/logic/dates.js'
import Unit from '../src/popups/Unit.jsx'
import { makeData, show } from './helpers.jsx'

const ui = <Unit projectId="p" unitId="1A" onClose={() => {}} />
const start = (more) => show(ui, makeData(more))
const openWork = (user, name) => user.click(screen.getByRole('button', { name: new RegExp('^' + name) }))

describe('done rule', () => {
  test('an unfinished category cannot be ticked; its steps open with what is left', async () => {
    const { user, data } = start()
    await user.click(screen.getByRole('button', { name: 'Mark done: Plastering' }))
    expect(data.actions.setDone).not.toHaveBeenCalled()
    const popup = screen.getByRole('dialog', { name: 'Plastering' })
    expect(within(popup).getByText('Finish all steps first. Left: Final walls')).toBeVisible()
  })
  test('finishing the last step shows the category as done, a new step reopens it', () => {
    const data = makeData()
    data.works.p[3].done = true
    const { rerender } = show(ui, data)
    expect(screen.getByRole('button', { name: 'Reopen: Plastering' })).toBeVisible()
    const more = makeData()
    more.works.p = [...data.works.p, { ...data.works.p[3], id: 'new', step: 'Extra', done: false }]
    rerender(ui, more)
    expect(screen.getByRole('button', { name: 'Mark done: Plastering' })).toBeVisible()
  })
  test('a category without steps is ticked directly', async () => {
    const { user, data } = start()
    await user.click(screen.getByRole('button', { name: 'Reopen: Block works' }))
    expect(data.actions.setDone).toHaveBeenCalledWith('p', data.works.p[0], false)
  })
  test('a step is ticked in its popup', async () => {
    const { user, data } = start()
    await openWork(user, 'Plastering')
    await user.click(screen.getByRole('button', { name: 'Mark done: Final walls' }))
    expect(data.actions.setDone).toHaveBeenCalledWith('p', data.works.p[3], true)
  })
})

test('each step shows its own contractor and deadline', async () => {
  const data = makeData()
  Object.assign(data.works.p[3], { start: '2019-12-01', deadline: '2020-01-01' })
  const { user } = show(ui, data)
  await openWork(user, 'Plastering')
  const popup = within(screen.getByRole('dialog', { name: 'Plastering' }))
  expect(popup.getByRole('group', { name: 'First fix' })).toHaveTextContent('Ann Lee')
  expect(popup.getByRole('group', { name: 'Final ceiling' })).toHaveTextContent('Bob Roy')
  expect(popup.getByRole('group', { name: 'Final walls' })).toHaveTextContent(/Late \d+ days/)
})

describe('countdown', () => {
  const day = (n) => {
    const d = new Date()
    d.setDate(d.getDate() + n)
    return todayIso(d)
  }
  const withDates = (index, dates, more) => {
    const data = makeData(more)
    Object.assign(data.works.p[index], { done: false, ...dates })
    return show(ui, data)
  }
  const row = (name) => screen.getByRole('button', { name: new RegExp('^' + name) })
  test.each([
    [12, '12 days left', 'tag'], [4, '4 days left', 'tag'], [3, 'Due in 3 days', 'tag amb'], [0, 'Due today', 'tag amb'], [-2, 'Late 2 days', 'tag bad'],
  ])('a work with both dates, %i days before its deadline', async (n, text, style) => {
    const { user } = withDates(0, { start: day(-9), deadline: day(n) })
    expect(Boolean(within(row('Block works')).queryByText(text))).toBe(n <= 3) // the list shows only what is urgent
    await openWork(user, 'Block works')
    expect(within(screen.getByRole('dialog', { name: 'Block works' })).getByText(text)).toHaveClass(style, { exact: true })
  })
  test('only a deadline shows nothing until 3 days before', () => {
    withDates(0, { deadline: day(12) })
    expect(screen.queryByText(/days left/)).toBeNull()
  })
  test.each([
    ['no dates', { deadline: null }, 'Not started'],
    ['a start date still ahead', { start: day(4), deadline: day(-5) }, 'Starts in 4 days'],
    ['a start date tomorrow', { start: day(1), deadline: day(2) }, 'Starts in 1 day'],
  ])('with %s the count has not begun: no late or soon', async (_, dates, text) => {
    const { user } = withDates(0, dates)
    expect(row('Block works')).not.toHaveTextContent(/Late|Due/)
    expect(screen.queryByText(/Overdue/)).toBeNull()
    await openWork(user, 'Block works')
    const popup = within(screen.getByRole('dialog', { name: 'Block works' }))
    expect(popup.getByText(text)).toBeVisible()
    expect(popup.queryByText(/Late|Due|left/)).toBeNull()
  })
  test.each([[-2, 'Late 2 days'], [0, 'Due today'], [12, '12 days left']])('a deadline without a start date counts too, %i days before it', async (n, text) => {
    const { user } = withDates(0, { start: null, deadline: day(n) })
    expect(Boolean(within(row('Block works')).queryByText(text))).toBe(n <= 3)
    expect(Boolean(screen.queryByText(/Overdue/))).toBe(n < 0)
    await openWork(user, 'Block works')
    expect(within(screen.getByRole('dialog', { name: 'Block works' })).getByText(text)).toBeVisible()
  })
  test('the count begins on the start date itself', async () => {
    const { user } = withDates(0, { start: day(0), deadline: day(-1) })
    expect(within(row('Block works')).getByText('Late 1 day')).toBeVisible()
    await openWork(user, 'Block works')
    expect(screen.queryByText(/Not started|Starts in/)).toBeNull()
  })
  test('a step not started yet says so, next to one that runs', async () => {
    const data = makeData()
    Object.assign(data.works.p[3], { start: day(-3), deadline: day(12) })
    Object.assign(data.works.p[2], { done: false, start: day(2), deadline: day(5) })
    const { user } = show(ui, data)
    await openWork(user, 'Plastering')
    expect(screen.getByRole('group', { name: 'Final walls' })).toHaveTextContent('12 days left')
    expect(screen.getByRole('group', { name: 'Final ceiling' })).toHaveTextContent('Starts in 2 days')
  })
  test('a finished work shows nothing', () => {
    withDates(0, { start: day(-9), deadline: day(12), done: true })
    expect(screen.queryByText(/days left/)).toBeNull()
  })
  test('a step shows its own, also to someone who only reads dates', async () => {
    const { user } = withDates(3, { start: day(-9), deadline: day(12) }, { role: 'supervisor' })
    expect(row('Plastering')).not.toHaveTextContent('12 days left')
    await openWork(user, 'Plastering')
    expect(screen.getByRole('group', { name: 'Final walls' })).toHaveTextContent('12 days left')
  })
})

test('a calm work shows only its name and contractor; its note and postponed count are inside', async () => {
  const data = makeData()
  Object.assign(data.works.p[0], { note: 'Use red bricks', postponed: 1 })
  const { user } = show(ui, data)
  expect(screen.getByRole('button', { name: /^Block works/ })).toHaveTextContent(/^Block worksAnn Lee$/)
  expect(screen.getByRole('button', { name: /^Plastering/ })).toHaveTextContent(/^Plastering$/) // who did its finished steps is inside
  await openWork(user, 'Block works')
  const popup = within(screen.getByRole('dialog', { name: 'Block works' }))
  expect(popup.getByText('Use red bricks')).toBeVisible()
  expect(popup.getByText('postponed 1×')).toBeVisible()
})

test('a finished work is no problem any more, and still tells how often it was postponed', async () => {
  const data = makeData()
  data.works.p = data.works.p.map((w) => (w.unitId === '1A' ? { ...w, done: true, postponed: 3 } : w))
  const { user } = show(<Unit projectId="p" unitId="1A" onClose={() => {}} />, data)
  expect(screen.queryByText(/Problem/)).toBeNull()
  await user.click(screen.getByRole('button', { name: /^Plastering/ }))
  expect(screen.getByRole('group', { name: 'Final walls' })).toHaveTextContent('postponed 3×')
  expect(screen.queryByText(/Problem/)).toBeNull()
})
test('a work postponed three times is shown as a problem', async () => {
  const data = makeData()
  data.works.p[3].postponed = 2
  const { user, rerender } = show(ui, data)
  expect(screen.queryByText(/Problem/)).toBeNull()
  data.works.p[3] = { ...data.works.p[3], postponed: 3 }
  rerender(ui, { ...data })
  expect(screen.getByText('Problem:').parentElement).toHaveTextContent('Problem: 1 work postponed 3 times or more.')
  expect(screen.getByRole('button', { name: /^Plastering/ })).toHaveTextContent('Problem · postponed 3×')
  await openWork(user, 'Plastering')
  expect(screen.getByRole('group', { name: 'Final walls' })).toHaveTextContent('Problem · postponed 3×')
})

describe('roles', () => {
  test('a supervisor ticks and comments but cannot edit', async () => {
    const { user, data } = start({ role: 'supervisor' })
    expect(screen.queryByRole('button', { name: /Edit works|Reset dates/ })).toBeNull()
    await openWork(user, 'Block works')
    expect(screen.queryByLabelText('Deadline')).toBeNull()
    expect(screen.queryByLabelText('Contractor')).toBeNull()
    expect(screen.queryByLabelText('Weight')).toBeNull()
    await user.type(screen.getByLabelText('Comment'), 'Looks good{Enter}')
    expect(data.actions.addComment).toHaveBeenCalledWith('p', { unitId: '1A', tradeId: 'block', text: 'Looks good' })
  })
  test('someone not on the project only reads', async () => {
    const { user } = start({ role: 'none' })
    expect(screen.queryByRole('button', { name: /Mark done|Reopen/ })).toBeNull()
    await openWork(user, 'Block works')
    expect(screen.queryByLabelText('Comment')).toBeNull()
  })
})

describe('contractor field', () => {
  const field = async (data) => {
    const s = show(ui, data)
    await openWork(s.user, 'Block works')
    return { ...s, input: screen.getByLabelText('Contractor') }
  }
  test('an existing name is reused, ignoring capitals', async () => {
    const data = makeData()
    const { user, input } = await field(data)
    await user.type(input, 'bob roy{Enter}')
    expect(data.actions.addContractor).not.toHaveBeenCalled()
    expect(data.actions.setContractors).toHaveBeenCalledWith('p', data.works.p[0], ['c1', 'c2'])
  })
  test('the list narrows while typing, and a tap picks a name', async () => {
    const data = makeData()
    const { user, input } = await field(data)
    await user.click(input)
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual(['Bob Roy']) // Ann Lee is already on it
    await user.type(input, 'ro')
    await user.click(screen.getByRole('option', { name: 'Bob Roy' }))
    expect(data.actions.setContractors).toHaveBeenCalledWith('p', data.works.p[0], ['c1', 'c2'])
    expect(data.actions.addContractor).not.toHaveBeenCalled()
  })
  test('half a search never becomes a contractor, not by leaving and not by the first Enter', async () => {
    const data = makeData()
    const { user, input } = await field(data)
    await user.type(input, 'ro{Enter}')
    expect(screen.getByRole('option', { name: 'Bob Roy' })).toHaveAttribute('aria-selected', 'true')
    await user.tab()
    expect(data.actions.addContractor).not.toHaveBeenCalled()
    expect(data.actions.setContractors).not.toHaveBeenCalled()
  })
  test('arrow keys choose, and Escape closes only the list', async () => {
    const data = makeData()
    const { user, input } = await field(data)
    await user.click(input)
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('listbox')).toBeNull()
    expect(screen.getByRole('dialog', { name: 'Block works' })).toBeVisible()
    await user.keyboard('{ArrowDown}{Enter}')
    expect(data.actions.setContractors).toHaveBeenCalledWith('p', data.works.p[0], ['c1', 'c2'])
  })
  test('a new name is added to the list', async () => {
    const data = makeData()
    data.actions.addContractor.mockReturnValue('c9')
    const { user, input } = await field(data)
    await user.type(input, 'Cy{Enter}')
    expect(data.actions.addContractor).toHaveBeenCalledWith('Cy')
    expect(data.actions.setContractors).toHaveBeenCalledWith('p', data.works.p[0], ['c1', 'c9'])
  })
  test('a contractor can be taken off', async () => {
    const data = makeData()
    const { user } = await field(data)
    await user.click(screen.getByRole('button', { name: 'Remove Ann Lee' }))
    expect(data.actions.setContractors).toHaveBeenCalledWith('p', data.works.p[0], [])
  })
})

describe('deadline field', () => {
  const field = async () => {
    const s = start()
    await openWork(s.user, 'Block works')
    return { ...s, input: screen.getByLabelText('Deadline') }
  }
  test('a date is saved once, when the field is left, so a picker passing over other dates postpones nothing', async () => {
    const { data, input } = await field()
    vi.useFakeTimers()
    for (const value of ['0202-12-20', '2027-12-05', '2026-12-05', '2026-12-20']) {
      fireEvent.change(input, { target: { value } })
      act(() => vi.advanceTimersByTime(5000))
    }
    vi.useRealTimers()
    expect(data.actions.setDeadline).not.toHaveBeenCalled()
    fireEvent.blur(input)
    expect(data.actions.setDeadline.mock.calls).toEqual([['p', data.works.p[0], '2026-12-20']])
  })
  test('closing the popup right after choosing a date still saves it', async () => {
    const { data, input, user } = await field()
    fireEvent.change(input, { target: { value: '2026-12-20' } })
    await user.click(screen.getByRole('button', { name: 'Back' }))
    expect(data.actions.setDeadline).toHaveBeenCalledOnce()
  })
  test.each(['20261-05-01', '0026-05-01'])('the year in %s is refused, and says so', async (value) => {
    const { data, input, toast } = await field()
    input.type = 'text' // the date box of the test browser refuses five digits by itself; Chrome does not
    fireEvent.change(input, { target: { value } })
    fireEvent.blur(input)
    expect(data.actions.setDeadline).not.toHaveBeenCalled()
    expect(toast).toHaveBeenCalledWith('Not saved: check the year of this date')
  })
  test('a refused date says why and keeps the old one', async () => {
    const { data, input, toast } = await field()
    data.actions.setDeadline.mockImplementation(() => { throw new Error('why') })
    fireEvent.change(input, { target: { value: '2026-12-20' } })
    fireEvent.blur(input)
    expect(toast).toHaveBeenCalledWith('why')
    expect(input).toHaveValue('')
  })
  test('someone else’s update does not replace what is being typed', async () => {
    const { data, input, rerender } = await field()
    fireEvent.change(input, { target: { value: '2026-12-20' } })
    data.works.p[0] = { ...data.works.p[0], deadline: '2027-05-05' }
    rerender(ui, { ...data })
    expect(input).toHaveValue('2026-12-20')
  })
})

test('comments can be deleted by their author or an admin', async () => {
  const comments = [{ id: 'm1', unitId: '1A', tradeId: null, by: 'other@example.com', name: 'Other', text: 'a note', at: null }]
  const { user, rerender } = start({ role: 'supervisor', useComments: () => comments })
  await user.click(screen.getByRole('button', { name: 'Notes (1)' }))
  expect(screen.getByText('a note')).toBeVisible()
  expect(screen.queryByRole('button', { name: 'Delete' })).toBeNull()
  const admin = makeData({ useComments: () => comments })
  rerender(ui, admin)
  await user.click(screen.getByRole('button', { name: 'Delete' }))
  await user.click(screen.getByRole('button', { name: 'Tap again to delete' }))
  expect(admin.actions.deleteComment).toHaveBeenCalledWith('p', comments[0])
})
test('team names are added and removed', async () => {
  const data = makeData()
  data.units.p[0].pm = ['Zed']
  const { user } = show(ui, data)
  await user.click(screen.getByRole('button', { name: 'Team' }))
  await user.type(screen.getByLabelText('Add a Supervisor name'), 'Sam{Enter}')
  expect(data.actions.addTeamName).toHaveBeenCalledWith('p', data.units.p[0], 'sup', 'Sam')
  await user.click(screen.getByRole('button', { name: 'Remove Zed' }))
  expect(data.actions.removeTeamName).toHaveBeenCalledWith('p', data.units.p[0], 'pm', 'Zed')
})
test('a work’s weight is set in its popup, by editors only', async () => {
  const { user, data } = start()
  await openWork(user, 'Block works')
  const input = screen.getByLabelText('Weight')
  expect(input).toHaveValue(3)
  await user.clear(input)
  await user.type(input, '6{Enter}')
  expect(data.actions.setWeight).toHaveBeenCalledWith('p', data.trades.p[0], '6')
})
test('a work that becomes done is marked in its new group', () => {
  const data = makeData()
  const { rerender } = show(ui, data)
  expect(document.querySelector('.item.moved')).toBeNull()
  const after = makeData()
  after.works.p = data.works.p.map((w, i) => (i === 3 ? { ...w, done: true } : w))
  rerender(ui, after)
  expect([...document.querySelectorAll('.item.moved')].map((x) => x.querySelector('.n').textContent)).toEqual(['Plastering'])
})
test('one work with two late steps is one overdue work', () => {
  const data = makeData()
  for (const i of [2, 3]) data.works.p[i] = { ...data.works.p[i], done: false, start: '2019-12-01', deadline: '2020-01-01' }
  show(ui, data)
  expect(screen.getByText('Overdue:').parentElement).toHaveTextContent('Overdue: 1 work past the deadline.')
})
test('a work belongs to who has the open steps, not to who did the finished ones', () => {
  const data = makeData()
  const group = () => screen.getByRole('button', { name: /^Plastering/ }).closest('.grp').querySelector('h3').textContent
  const { rerender } = show(ui, data)
  expect(group()).toBe('Not assigned yet 1')
  data.works.p[3] = { ...data.works.p[3], contractorIds: ['c2'] }
  rerender(ui, { ...data })
  expect(group()).toBe('In progress 1')
  expect(screen.getByRole('button', { name: /^Plastering/ })).toHaveTextContent(/^PlasteringBob Roy$/)
})
