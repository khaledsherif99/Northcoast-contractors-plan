import { fireEvent, screen, within } from '@testing-library/react'
import { beforeEach, expect, test, vi } from 'vitest'
import Home from '../src/screens/Home.jsx'
import { navigate } from '../src/ui/history.js'
import { makeData, show } from './helpers.jsx'

const three = () => {
  const d = makeData()
  for (const [id, name] of [['q', 'Beta'], ['r', 'Gamma']]) {
    d.projects.push({ ...d.projects[0], id, name })
    for (const part of ['units', 'works', 'trades']) d[part][id] = d[part].p
  }
  return d
}
const carousel = () => within(screen.getByRole('region', { name: 'Projects' }))
const count = () => carousel().getByText(/^\d+ \/ \d+$/).textContent
beforeEach(() => {
  navigate(null)
  Element.prototype.scrollIntoView = vi.fn()
})

test('one project at a time, with arrows, dots and “1 / 3”', async () => {
  const { user } = show(<Home />, three())
  expect(carousel().getAllByRole('group')).toHaveLength(3)
  expect(count()).toBe('1 / 3')
  expect(carousel().getByRole('button', { name: 'Previous project' })).toBeDisabled()
  await user.click(carousel().getByRole('button', { name: 'Next project' }))
  expect(count()).toBe('2 / 3')
  expect(Element.prototype.scrollIntoView).toHaveBeenLastCalledWith(expect.objectContaining({ inline: 'center' }))
  expect(Element.prototype.scrollIntoView.mock.contexts.at(-1)).toHaveTextContent('Beta')
  await user.click(carousel().getByRole('button', { name: 'Go to Gamma' }))
  expect(count()).toBe('3 / 3')
  expect(carousel().getByRole('button', { name: 'Go to Gamma' })).toHaveAttribute('aria-current', 'true')
  expect(carousel().getByRole('button', { name: 'Next project' })).toBeDisabled()
  await user.click(carousel().getByRole('button', { name: 'Previous project' }))
  expect(count()).toBe('2 / 3')
})
test('a tap on a card still opens that project, without stepping through the others', async () => {
  const { user } = show(<Home />, three())
  await user.click(carousel().getByRole('button', { name: /^Gamma/ }))
  expect(location.hash).toBe('#/r/plan')
})
test('the arrow keys move between the cards, and the right arrow goes left when the page reads right to left', async () => {
  const { user } = show(<Home />, three())
  carousel().getByRole('button', { name: /^Alpha/ }).focus()
  await user.keyboard('{ArrowRight}')
  expect(count()).toBe('2 / 3')
  expect(carousel().getByRole('button', { name: /^Beta/ })).toHaveFocus()
  await user.keyboard('{ArrowLeft}')
  expect(count()).toBe('1 / 3')
  document.documentElement.dir = 'rtl'
  document.documentElement.style.direction = 'rtl'
  try {
    await user.keyboard('{ArrowLeft}')
    expect(count()).toBe('2 / 3')
  } finally {
    document.documentElement.dir = ''
    document.documentElement.style.direction = ''
  }
})
test('swiping updates the count to the card in the middle', () => {
  show(<Home />, three())
  const track = carousel().getAllByRole('group')[0].parentElement
  const at = (left) => ({ left, width: 100, right: left + 100, top: 0, bottom: 0, height: 0 })
  track.getBoundingClientRect = () => at(0) // its middle is at 50
  // the middles of the slides are at -150, -50 and 50: the third is in the middle
  carousel().getAllByRole('group').forEach((s, i) => (s.getBoundingClientRect = () => at([-200, -100, 0][i])))
  fireEvent.scroll(track)
  expect(count()).toBe('3 / 3')
})
test('one project: no arrows or dots', () => {
  show(<Home />)
  expect(screen.queryByRole('button', { name: 'Next project' })).toBeNull()
  expect(carousel().getAllByRole('group')).toHaveLength(1)
})
