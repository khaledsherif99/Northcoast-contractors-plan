import { useState } from 'react'
import { useData, useRun } from '../data/contexts.js'
import { groupByContractor } from '../logic/contractors.js'
import { GmailField, SavedInput } from '../ui/fields.jsx'

function Card({ group, gmail, onUnit }) {
  const { can, actions } = useData()
  const run = useRun()
  const [editing, setEditing] = useState(false)
  const { contractor, pending, total, jobs } = group
  const rename = can.may('contractorList') && !contractor.deleted
  return (
    <article className={'ccard' + (pending ? '' : ' dn')} aria-label={contractor.name}>
      <h3>
        <span className="cap" dir="auto">{contractor.name}</span>
        <small>{pending ? `${pending} of ${total} left` : `all ${total} done`}{contractor.deleted && ', deleted'}</small>
        {(rename || (can.admin && !contractor.deleted)) && <button className="lk" type="button" aria-label={(editing ? 'Close ' : 'Edit ') + contractor.name} aria-expanded={editing} onClick={() => setEditing(!editing)}>{editing ? 'Close' : 'Edit'}</button>}
      </h3>
      {editing && (
        <div className="cedit">
          {rename && (
            <label className="fl"><span>Name, in every project</span>
              <SavedInput aria-label="New name" maxLength={100} autoFocus value={contractor.name} onSave={(name) => run(() => actions.renameContractor(contractor, name))} />
            </label>
          )}
          {can.admin && <GmailField kind="contractor" person={contractor} value={gmail} />}
        </div>
      )}
      {jobs.map(({ trade, units }) => (
        <div className="job" key={trade.id}>
          <div dir="auto">{trade.name}</div>
          <div className="units">
            {units.map(({ unit, done }) => (
              <button type="button" key={unit.id} className={done ? 'dn' : ''} aria-label={`${unit.label}, ${trade.name}${done ? ', done' : ''}`} onClick={() => onUnit(unit.id)}>{unit.label}</button>
            ))}
          </div>
        </div>
      ))}
    </article>
  )
}

export default function ContractorView({ projectId, onUnit }) {
  const { works, trades, units, contractors, projects, useGmails } = useData()
  const gmails = useGmails()
  const [text, setText] = useState('')
  const word = projects.find((p) => p.id === projectId).unitWord
  const find = text.trim().toLowerCase()
  const groups = groupByContractor(works[projectId], trades[projectId], units[projectId], contractors).filter((g) =>
    [g.contractor.name, ...g.jobs.flatMap((j) => [j.trade.name, ...j.units.map((u) => u.unit.label)])].some((s) => s.toLowerCase().includes(find)))
  const label = `Search by contractor, work or ${word}`
  return (
    <section className="view enter">
      <input className="q" id="q" type="search" dir="auto" autoComplete="off" aria-label={label} placeholder={label} value={text} onChange={(e) => setText(e.target.value)} />
      {groups.length > 0 && <p className="hint">Crossed out means done.</p>}
      <div className="cards">{groups.map((g) => <Card key={g.contractor.id} group={g} gmail={gmails[g.contractor.id]} onUnit={onUnit} />)}</div>
      {!groups.length && <p className="empty">{find ? 'No contractor matches.' : 'No contractors assigned yet.'}</p>}
    </section>
  )
}
