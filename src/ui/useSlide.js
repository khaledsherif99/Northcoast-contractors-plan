import { useEffect, useRef } from 'react'
import { useToast } from '../data/contexts.js'

const FAR = 60 // how far a finger moves before it counts as a swipe
const EDGE = 24 // the phone's own Back swipe starts here
const reduced = () => globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches

/** Whether the finger is on something that uses sideways moves itself. */
const own = (target, area) => {
  if (target.closest('.chips, input, textarea, select, .cpk, .grip')) return true
  for (let e = target; e && e !== area; e = e.parentElement) if (e.scrollWidth > e.clientWidth + 1 && /auto|scroll/.test(getComputedStyle(e).overflowX)) return true
  return false
}

/**
 * Moves to the entry before or after `id` in `list`, by a swipe and through the returned `go`; in a popup also by the arrow keys.
 * popup: returns the popup to swipe on; without it, the whole page while no popup is open.
 * body: returns what moves with the finger. top: returns what should be in view after a swipe on the page.
 */
export function useSlide({ list, id, onGo, popup, body, top }) {
  const toast = useToast()
  const at = list.findIndex((x) => x.id === id)
  const go = (step) => {
    const next = at >= 0 && list[at + step]
    if (!next) return
    const typed = [...(popup?.() ?? document).querySelectorAll('[data-unsent]')].find((x) => x.value.trim())
    if (typed) { // it would be lost
      toast('Add or clear what you typed first')
      return typed.focus()
    }
    onGo(next.id)
    requestAnimationFrame(() => {
      const box = popup?.()
      if (box) {
        box.scrollTop = 0
        if (document.activeElement === document.body || document.activeElement?.disabled) box.closest('.modal')?.focus() // the arrow keys go on working
      }
      const above = (document.querySelector('.nb')?.getBoundingClientRect().bottom ?? 0) - (top?.()?.getBoundingClientRect().top ?? Infinity)
      if (above > 0) scrollBy({ top: -above - 8, behavior: 'instant' })
      if (!reduced()) body()?.animate?.([{ transform: `translateX(${step * 60}px)`, opacity: 0.2 }, { transform: 'none', opacity: 1 }], { duration: 220, easing: 'cubic-bezier(.2,.8,.3,1)' })
    })
  }
  const latest = useRef({})
  latest.current = { go, body }

  useEffect(() => {
    const box = popup?.()
    const area = box ?? document
    let from = null
    let sideways = null // null until the direction of the finger is clear
    let moving = null
    const rest = () => {
      if (moving) moving.style.transform = ''
      from = sideways = moving = null
    }
    const start = (e) => {
      rest()
      const { clientX: x, clientY: y } = e.touches[0]
      const elsewhere = !box && (document.querySelector('.modal') || e.target.closest('.nb'))
      if (e.touches.length === 1 && !elsewhere && !own(e.target, box) && x > EDGE && x < innerWidth - EDGE) from = { x, y }
    }
    const move = (e) => {
      if (!from) return
      if (e.touches.length > 1) return rest()
      const dx = e.touches[0].clientX - from.x
      const dy = e.touches[0].clientY - from.y
      if (sideways === null && Math.hypot(dx, dy) > 10) sideways = Math.abs(dx) > Math.abs(dy) * 1.5
      if (!sideways || reduced()) return
      moving ??= latest.current.body()
      if (moving) moving.style.transform = `translateX(${dx * 0.4}px)`
    }
    const end = (e) => {
      const dx = from && sideways ? e.changedTouches[0].clientX - from.x : 0
      rest()
      if (Math.abs(dx) >= FAR) latest.current.go(dx < 0 ? 1 : -1)
    }
    const key = (e) => {
      if ((e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') || e.altKey || e.ctrlKey || e.metaKey) return
      if (!box.closest('.modal').contains(e.target)) return // another popup is on top
      if (e.target.closest('input, textarea, select')) return
      latest.current.go(e.key === 'ArrowRight' ? 1 : -1)
    }
    const quiet = { passive: true }
    const heard = [['touchstart', start], ['touchmove', move], ['touchend', end], ['touchcancel', rest]]
    heard.forEach(([name, fn]) => area.addEventListener(name, fn, quiet))
    if (box) addEventListener('keydown', key)
    return () => {
      heard.forEach(([name, fn]) => area.removeEventListener(name, fn))
      removeEventListener('keydown', key)
    }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  return { at, go }
}
