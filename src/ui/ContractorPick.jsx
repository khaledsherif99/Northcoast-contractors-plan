import { useState } from 'react'
import { useData, useRun } from '../data/contexts.js'
import { alive } from '../logic/contractors.js'

/** Name and scope of a new contractor. onAdded receives its id. */
export function NewContractor({ start = '', onAdded, onCancel }) {
  const { actions } = useData()
  const run = useRun()
  const [name, setName] = useState(start)
  const [scope, setScope] = useState('')
  const add = () => {
    let id
    if (run(() => (id = actions.addContractor(name, scope)))) onAdded(id)
  }
  const enter = (e) => e.key === 'Enter' && add()
  return (
    <div className="cpn" role="group" aria-label="New contractor">
      <label className="fl"><span>Name</span><input data-unsent dir="auto" maxLength={100} autoFocus value={name} onChange={(e) => setName(e.target.value)} onKeyDown={enter} /></label>
      <label className="fl"><span>Scope of work</span><input data-unsent dir="auto" maxLength={200} placeholder="e.g. Plastering and painting" value={scope} onChange={(e) => setScope(e.target.value)} onKeyDown={enter} /></label>
      <div className="cpf">
        <button className="send" type="button" onClick={add}>Add contractor</button>
        <button className="lk" type="button" onClick={onCancel}>Cancel</button>
      </div>
    </div>
  )
}

/** The list under an edit icon: one contractor for a whole work, or none. onPick receives a list of ids. */
export default function ContractorPick({ label, ids, onPick }) {
  const { contractors, can } = useData()
  const [text, setText] = useState('')
  const [adding, setAdding] = useState(false)
  const find = text.trim().toLowerCase()
  const list = alive(contractors).filter((c) => [c.name, c.scope ?? ''].some((s) => s.toLowerCase().includes(find)))
  if (adding) return <div className="cpk"><NewContractor start={list.length ? '' : text.trim()} onAdded={(id) => onPick([id])} onCancel={() => setAdding(false)} /></div>
  return (
    <div className="cpk" role="group" aria-label={label}>
      <input className="q" type="search" dir="auto" autoComplete="off" aria-label="Search contractors" placeholder="Search by name or scope" value={text} onChange={(e) => setText(e.target.value)} />
      <div className="cpl">
        {list.map((c) => (
          <button type="button" key={c.id} aria-pressed={ids.includes(c.id)} onClick={() => onPick([c.id])}><bdi>{c.name}</bdi>{c.scope && <small dir="auto">{c.scope}</small>}</button>
        ))}
        {!list.length && <p className="hint">No contractor matches.</p>}
      </div>
      <div className="cpf">
        {can.may('contractorList') && <button className="chip" type="button" onClick={() => setAdding(true)}>+ New contractor</button>}
        <button className="lk" type="button" onClick={() => onPick([])}>No contractor</button>
      </div>
    </div>
  )
}
