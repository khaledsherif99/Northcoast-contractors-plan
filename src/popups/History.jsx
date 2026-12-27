import { useRef, useState } from 'react'
import { useData } from '../data/contexts.js'
import { ago } from '../logic/dates.js'
import { inEntry } from '../logic/log.js'
import Popup from '../ui/Popup.jsx'

const FIRST = 100
const STEP = 500 // a search looks through this many, and each tap on the button adds as many

export default function History({ onClose }) {
  const { projects, useLog } = useData()
  const [text, setText] = useState('')
  const [max, setMax] = useState(FIRST)
  const got = useLog(max)
  const last = useRef()
  if (got) last.current = got
  const list = got ?? last.current // the entries stay while older ones load
  const find = text.trim()
  const nameOf = (e) => projects.find((p) => p.id === e.projectId)?.name
  const shown = find ? list?.filter((e) => inEntry(e, nameOf(e), find)) : list
  const search = (value) => {
    setText(value)
    if (value.trim()) setMax(Math.max(max, STEP))
  }
  return (
    <Popup title="History" subtitle="Changes by everyone, the newest first" onClose={onClose}>
      {(list?.length > 0 || find) && <input className="q hq" type="search" dir="auto" autoComplete="off" aria-label="Search the history" placeholder="Search by entrance, work or person" value={text} onChange={(e) => search(e.target.value)} />}
      {list?.length === 0 && <p className="empty">No changes yet. Tick a work or write a comment.</p>}
      {find && list?.length > 0 && <p className="hint" role="status">{got ? `${shown.length || 'Nothing'} found in the latest ${list.length} changes.` : 'Searching…'}</p>}
      {shown?.length > 0 && <div className="blk">{shown.map((e) => (
        <div className="lgi" key={e.id}>
          <span dir="auto">{e.text}</span>
          <small>{[e.name, nameOf(e), ago(e.at)].filter(Boolean).join(' · ')}</small>
        </div>
      ))}</div>}
      {got?.length >= max && <button className="chip" type="button" onClick={() => setMax(max < STEP ? STEP : max + STEP)}>{find ? 'Search older changes' : 'Show older changes'}</button>}
    </Popup>
  )
}
