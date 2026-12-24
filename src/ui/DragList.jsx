import { useEffect, useRef, useState } from 'react'
import { movedTo } from '../logic/order.js'

const NEAR = 60 // this close to the edge of the popup, it scrolls by itself

/** A list put in order by dragging: by the handle with a finger, anywhere on the row with a mouse, or with the arrow keys on the handle. */
export default function DragList({ items, onChange }) {
  const box = useRef(null)
  const [drag, setDrag] = useState(null) // {from, to, dy, height}
  const [said, setSaid] = useState('')
  const live = useRef(null)
  useEffect(() => () => cancelAnimationFrame(live.current?.frame), [])

  const measure = () => {
    const d = live.current
    const dy = d.y - d.startY + d.popup.scrollTop - d.startScroll
    const middle = d.middles[d.from] + dy
    let to = d.from
    while (to < d.middles.length - 1 && middle > (d.middles[to] + d.middles[to + 1]) / 2) to++
    while (to > 0 && middle < (d.middles[to] + d.middles[to - 1]) / 2) to--
    d.to = to
    setDrag({ from: d.from, to, dy, height: d.height })
  }
  const scroll = () => {
    const d = live.current
    if (!d) return
    const r = d.popup.getBoundingClientRect()
    const over = d.y < r.top + NEAR + 50 ? d.y - r.top - NEAR - 50 : d.y > r.bottom - NEAR - 60 ? d.y - r.bottom + NEAR + 60 : 0
    if (over) {
      const before = d.popup.scrollTop
      d.popup.scrollTop += Math.max(-10, Math.min(10, over / 5))
      if (d.popup.scrollTop !== before) measure()
    }
    d.frame = requestAnimationFrame(scroll)
  }
  const down = (from) => (e) => {
    if (live.current || e.button || (e.pointerType !== 'mouse' && !e.target.closest('.grip'))) return
    const rows = [...box.current.children]
    const popup = box.current.closest('.modal-content')
    const rects = rows.map((r) => r.getBoundingClientRect())
    e.currentTarget.setPointerCapture(e.pointerId)
    live.current = {
      from, to: from, y: e.clientY, startY: e.clientY, startScroll: popup.scrollTop, popup, id: e.pointerId,
      middles: rects.map((r) => r.top + r.height / 2), height: rects.length > 1 ? Math.abs(rects[1].top - rects[0].top) : rects[0].height,
    }
    measure()
    live.current.frame = requestAnimationFrame(scroll)
  }
  const move = (e) => {
    if (live.current?.id !== e.pointerId) return
    live.current.y = e.clientY
    measure()
  }
  const finish = (keep) => (e) => {
    const d = live.current
    if (d?.id !== e.pointerId) return
    cancelAnimationFrame(d.frame)
    live.current = null
    setDrag(null)
    if (keep && d.to !== d.from) put(d.from, d.to)
  }
  const put = (from, to) => {
    onChange(movedTo(items, from, to))
    setSaid(`${items[from].name}, place ${to + 1} of ${items.length}`)
  }
  const key = (i) => (e) => {
    const to = e.key === 'ArrowUp' ? i - 1 : e.key === 'ArrowDown' ? i + 1 : -1
    if (to < 0 || to >= items.length) return
    e.preventDefault()
    put(i, to)
  }
  const shift = (i) => {
    if (!drag) return undefined
    if (i === drag.from) return { transform: `translateY(${drag.dy}px)` }
    if (i > drag.from && i <= drag.to) return { transform: `translateY(-${drag.height}px)` }
    if (i < drag.from && i >= drag.to) return { transform: `translateY(${drag.height}px)` }
    return undefined
  }
  return (
    <>
      <ol className={'dgl' + (drag ? ' on' : '')} ref={box}>
        {items.map((item, i) => (
          <li key={item.id} className={drag?.from === i ? 'held' : ''} style={shift(i)} onPointerDown={down(i)} onPointerMove={move} onPointerUp={finish(true)} onPointerCancel={finish(false)}>
            <button className="grip" type="button" aria-label={`Move ${item.name}, place ${i + 1}. Use the up and down arrow keys`} onKeyDown={key(i)}>
              <svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M3 6h12M3 12h12" /></svg>
            </button>
            <span className="n" dir="auto">{item.name}</span>
          </li>
        ))}
      </ol>
      <span className="visually-hidden" aria-live="polite">{said}</span>
    </>
  )
}
