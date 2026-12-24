import { useRef } from 'react'
import { useSlide } from './useSlide.js'

/** At the top of a popup: goes to the unit or work before or after the open one, by arrows, a swipe or the arrow keys. list: [{id, title, label}] */
export default function SlideNav({ list, id, word, onGo }) {
  const box = useRef(null)
  const { at, go } = useSlide({ list, id, onGo, popup: () => box.current?.closest('.modal-content'), body: () => box.current?.closest('.pbody') })
  const before = list[at - 1]
  const after = list[at + 1]
  return (
    <div className="unav" ref={box} role="group" aria-label={'Move between ' + word + 's'}>
      <button type="button" disabled={!before} aria-label={before ? 'Previous: ' + before.title : 'No previous ' + word} onClick={() => go(-1)}><span aria-hidden="true">‹</span><bdi>{before?.label}</bdi></button>
      <span aria-live="polite">{at + 1} of {list.length}</span>
      <button type="button" disabled={!after} aria-label={after ? 'Next: ' + after.title : 'No next ' + word} onClick={() => go(1)}><bdi>{after?.label}</bdi><span aria-hidden="true">›</span></button>
    </div>
  )
}
