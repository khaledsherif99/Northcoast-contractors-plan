import { useRef, useState } from 'react'
import { useData } from '../data/contexts.js'
import { ago } from '../logic/dates.js'
import { aboutUnit, inEntry } from '../logic/log.js'
import Popup from '../ui/Popup.jsx'

const FIRST = 100
const STEP = 500 // a search looks through this many, and each tap on the button adds as many

export default function History({ onClose }) {
  const { projects, units, useLog } = useData()
  const [text, setText] = useState('')
  const [place, setPlace] = useState('') // projectId/unitId
  const [max, setMax] = useState(FIRST)
  const got = useLog(max)
  const last = useRef()
  if (got) last.current = got
  const list = got ?? last.current // the entries stay while older ones load
  const find = text.trim()
  const narrowed = Boolean(find || place)
  const places = projects.map((p) => ({ ...p, units: units[p.id] ?? [] })).filter((p) => p.units.length)
  const word = places[0]?.unitWord
  const chosen = places.flatMap((p) => p.units.map((u) => ({ key: p.id + '/' + u.id, projectId: p.id, title: u.title }))).find((x) => x.key === place)
  const nameOf = (e) => projects.find((p) => p.id === e.projectId)?.name
  const shown = list?.filter((e) => (!chosen || aboutUnit(e, chosen.projectId, chosen.title)) && (!find || inEntry(e, nameOf(e), find)))
  const narrow = (set, value) => {
    set(value)
    if (value.trim()) setMax(Math.max(max, STEP))
  }
  return (
    <Popup title="History" subtitle="Changes by everyone, the newest first" onClose={onClose}>
      {list?.length > 0 && places.length > 0 && (
        <select className="fi hq" aria-label={`Changes of one ${word}`} value={place} onChange={(e) => narrow(setPlace, e.target.value)}>
          <option value="">Every {word}</option>
          {places.map((p) => <optgroup key={p.id} label={p.name}>{p.units.map((u) => <option key={u.id} value={p.id + '/' + u.id}>{u.title}</option>)}</optgroup>)}
        </select>
      )}
      {(list?.length > 0 || find) && <input className="q hq" type="search" dir="auto" autoComplete="off" aria-label="Search the history" placeholder="Search by work, contractor or person" value={text} onChange={(e) => narrow(setText, e.target.value)} />}
      {list?.length === 0 && <p className="empty">No changes yet. Tick a work or write a comment.</p>}
      {narrowed && list?.length > 0 && <p className="hint" role="status">{got ? `${shown.length || 'Nothing'} found in the latest ${list.length} changes.` : 'Searching…'}</p>}
      {shown?.length > 0 && <div className="blk">{shown.map((e) => (
        <div className="lgi" key={e.id}>
          <span dir="auto">{e.text}</span>
          <small>{[e.name, nameOf(e), ago(e.at)].filter(Boolean).join(' · ')}</small>
        </div>
      ))}</div>}
      {got?.length >= max && <button className="chip" type="button" onClick={() => setMax(max < STEP ? STEP : max + STEP)}>{narrowed ? 'Search older changes' : 'Show older changes'}</button>}
    </Popup>
  )
}
