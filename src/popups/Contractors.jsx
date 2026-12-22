import { useState } from 'react'
import { useData, useRun, useToast } from '../data/contexts.js'
import { alive, usesOf } from '../logic/contractors.js'
import { NewContractor } from '../ui/ContractorPick.jsx'
import { SavedInput } from '../ui/fields.jsx'
import { Chevron } from '../ui/icons.jsx'
import Popup from '../ui/Popup.jsx'
import { count } from './ApplyMaster.jsx'

const NOBODY = 'nobody'

/** Shows where a contractor is used and asks who takes over. */
function DeleteContractor({ contractor, onDeleted, onClose }) {
  const data = useData()
  const run = useRun()
  const toast = useToast()
  const [next, setNext] = useState('')
  const uses = usesOf(contractor.id, data)
  const open = uses.filter((u) => u.steps || u.isDefault)
  const finished = uses.reduce((sum, u) => sum + u.finished, 0)
  const ready = !open.length || next === NOBODY || alive(data.contractors).some((c) => c.id === next)
  const remove = () =>
    run(() => {
      data.actions.removeContractor(contractor, next === NOBODY ? null : next || null)
      toast(`Deleted ${contractor.name}`)
      onDeleted()
    })
  return (
    <Popup title={`Delete ${contractor.name}?`} onClose={onClose}>
      <div className="form">
        <section className="blk" aria-label="Works that use it">
          <h3 className="sec">Works that use it</h3>
          {open.map((u) => (
            <p key={u.key}><b dir="auto">{u.trade}</b> · <bdi>{u.project}</bdi>{u.isDefault && ' · default in the Master Plan'}
              {u.steps > 0 && <span className="sub cpu" dir="auto">{u.units.join(', ')}</span>}</p>
          ))}
          {!open.length && <p className="hint">No unfinished work uses it.</p>}
          {finished > 0 && <p className="hint">{count(finished, 'finished step')} will still show this name, as history.</p>}
        </section>
        {open.length > 0 && (
          <label className="fl"><span>Who takes over these works?</span>
            <select className="fi" value={next} onChange={(e) => setNext(e.target.value)}>
              <option value="" disabled>Choose…</option>
              <option value={NOBODY}>Leave them without a contractor</option>
              {alive(data.contractors).filter((c) => c.id !== contractor.id).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </label>
        )}
        <p className="hint">This cannot be undone. Its calendar, if it has one, closes too.</p>
        <button className="big danger" type="button" disabled={!ready} onClick={remove}>Delete contractor</button>
        <button className="ghost" type="button" onClick={onClose}>Keep it</button>
      </div>
    </Popup>
  )
}

/** Every contractor: name, scope of work, and delete. */
export default function Contractors({ onClose }) {
  const { contractors, actions, can } = useData()
  const run = useRun()
  const [open, setOpen] = useState(null)
  const [adding, setAdding] = useState(false)
  const [deleting, setDeleting] = useState(null)
  const list = alive(contractors)
  return (
    <Popup title="Contractors" subtitle={count(list.length, 'contractor')} onClose={onClose}>
      <div className="form">
        <section className="blk">
          {adding ? <NewContractor onAdded={() => setAdding(false)} onCancel={() => setAdding(false)} />
            : <button className="chip" type="button" onClick={() => setAdding(true)}>+ New contractor</button>}
          {list.map((c) => (
            <div className={'ew' + (open === c.id ? ' open' : '')} key={c.id}>
              <button className="ewh cph" type="button" aria-expanded={open === c.id} onClick={() => setOpen(open === c.id ? null : c.id)}>
                <span className="n" dir="auto">{c.name}{c.scope && <span className="sub">{c.scope}</span>}</span>
                <Chevron />
              </button>
              {open === c.id && (
                <div className="ewb">
                  <label className="fl"><span>Name, in every project</span>
                    <SavedInput maxLength={100} value={c.name} onSave={(name) => run(() => actions.renameContractor(c, name))} />
                  </label>
                  <label className="fl"><span>Scope of work</span>
                    <SavedInput maxLength={200} value={c.scope ?? ''} onSave={(scope) => run(() => actions.setScope(c, scope))} />
                  </label>
                  {can.admin && <button className="rmv" type="button" onClick={() => setDeleting(c)}>Delete {c.name}</button>}
                </div>
              )}
            </div>
          ))}
        </section>
        <p className="hint">Changes save by themselves.</p>
      </div>
      {deleting && <DeleteContractor contractor={deleting} onDeleted={() => { setDeleting(null); setOpen(null) }} onClose={() => setDeleting(null)} />}
    </Popup>
  )
}
