import { useState } from 'react'
import { useData, useRun, useToast } from '../data/contexts.js'
import { namesOf } from '../logic/contractors.js'
import { changesOf, wordsOf } from '../logic/master.js'
import { planMaster } from '../logic/masterPlan.js'
import ConfirmButton from '../ui/ConfirmButton.jsx'
import Popup from '../ui/Popup.jsx'

export const count = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`
export const Path = ({ names }) => names.map((name, i) => <span key={i}>{i > 0 && ' › '}<bdi>{name}</bdi></span>)

/** One change in words. where: {units, ticks} it reaches; without it, all that have it. */
export function Change({ change: { kind, path, name, to, units, ticks }, where }) {
  const { contractors } = useData()
  const all = <b><Path names={name ? [...path, name] : path} /></b>
  const at = where ?? { units, ticks }
  const reach = where ? (at.units ? ` in ${count(at.units, 'unit')}` : ': nothing to change in these units') : ''
  if (kind === 'add') return <li>Add {all}{reach}</li>
  if (kind === 'rename') return <li>Rename {all} to <b><bdi>{to}</bdi></b>{where ? reach : `, used in ${count(units, 'unit')}`}</li>
  if (kind === 'contractor') return <li>Contractor of {all}: <b><bdi>{namesOf(to, contractors) || 'none'}</bdi></b>{where && at.units ? reach : ''}</li>
  if (kind === 'remove') return <li className="err">Delete {all}{where && !at.units ? reach : `, used in ${count(at.units, 'unit')} with ${count(at.ticks, 'tick')}`}</li>
  return <li>New order {path.length ? <>in {all}</> : 'of the works'}{reach}</li>
}

const Names = ({ names }) => names.map((n, i) => <span key={i}>{i > 0 && ', '}<b><bdi>{n}</bdi></b></span>)

// [text, answer that leaves the units alone, answer that changes them too]
const ASK = {
  own: (n) => [<>Deleting <b><Path names={n.path} /></b> also reaches something most units do not have: <Names names={n.names} />.</>, 'Keep it', 'Delete it too'],
  missing: (n) => [<>These units do not have <b><Path names={n.path} /></b>, so there is no place for <Names names={n.names} />.</>, 'Leave these units as they are', 'Add it there too'],
  order: (n) => [<>These units have their own order {n.path.length ? <>in <b><Path names={n.path} /></b></> : 'of works'}.</>, 'Keep their order', 'Use the new order'],
  contractor: (n, who) => [<>These units have another contractor for <b><Path names={n.path} /></b>: <Names names={n.names.map((id) => who([id]))} />.</>, 'Keep theirs', 'Change them too'],
}
const TELL = {
  taken: (n) => <>The name <b><Path names={n.path} /></b> is already used here, so nothing is renamed.</>,
  approved: (n) => <><b><Path names={n.path} /></b> has an approved IR here, so <Names names={n.names} /> is not added.</>,
  kept: (n) => <>Not deleted here, because the IR is approved: <Names names={n.names} />. Take back the approval first.</>,
  outside: (n) => <>You did not choose these units, but <b><Path names={n.path} /></b> gets its new name here too: the name of a work is shared by its whole project.</>,
  ir: () => <>The IR boxes will disappear here. They show only on a step called First fix in a work that starts with Electric. An approved step keeps them until the approval is taken back.</>,
}

/** Chooses the units for the waiting changes, shows exactly what happens there, and applies it. project: the only one it reaches. onApplied: receives what the undo needs. */
export default function ApplyMaster({ project, draft, onApplied, onClose }) {
  const all = useData()
  const data = { ...all, projects: [project] }
  const { projects, units, actions } = data
  const run = useRun()
  const toast = useToast()
  const [targets, setTargets] = useState(() => new Set())
  const [choices, setChoices] = useState({})
  const placesOf = (p) => units[p.id].map((u) => p.id + '/' + u.id)
  const every = projects.flatMap(placesOf)
  const chosen = every.filter((x) => targets.has(x)) // a unit may be deleted meanwhile
  const switchAll = (places, on) => setTargets((old) => new Set(on ? [...old, ...places] : [...old].filter((x) => !places.includes(x))))
  const All = (label, places) => {
    const n = places.filter((x) => targets.has(x)).length
    return (
      <label className="prow pick">
        <input type="checkbox" checked={n > 0 && n === places.length} ref={(el) => { if (el) el.indeterminate = n > 0 && n < places.length }} onChange={(e) => switchAll(places, e.target.checked)} />
        <span dir="auto">{label}</span><small>{n} of {places.length}</small>
      </label>
    )
  }
  const titles = new Map(projects.flatMap((p) => units[p.id].map((u) => [p.id + '/' + u.id, { project: p.name, label: u.label }])))
  const where = (places) =>
    projects.map((p) => [p.name, places.filter((x) => x.startsWith(p.id + '/')).map((x) => titles.get(x).label)]).filter(([, list]) => list.length)
      .map(([name, list]) => `${name}: ${list.join(', ')}`).join(' · ')

  const who = (ids) => namesOf(ids, data.contractors) || 'none'
  const plan = chosen.length ? planMaster({ ...draft, data, targets: new Set(chosen), choices }) : null
  const asked = plan?.notes.filter((n) => ASK[n.kind]) ?? []
  const changes = changesOf(draft.before, draft.after)
  const defaultFor = (c) => plan.defaults.filter((d) => d.key === c.key)
  const counts = (c) => plan.hits.has(c.key) || defaultFor(c).length > 0
  const reached = new Set([...(plan?.hits.values() ?? [])].flatMap((h) => [...h.places])).size
  const deletes = plan ? changes.filter((c) => c.kind === 'remove' && plan.hits.has(c.key)) : []
  const deletedIn = new Set(deletes.flatMap((c) => [...plan.hits.get(c.key).places])).size
  const picks = changes.some((c) => c.kind === 'contractor')
  const apply = () =>
    run(() => {
      const label = `${wordsOf(changes.filter(counts), data.contractors)} (${count(reached, 'unit')})`
      onApplied({ label, items: actions.applyMaster(plan, label) })
      toast(reached ? `Applied to ${count(reached, 'unit')}` : 'Saved as the default')
      onClose()
    })
  const told = plan?.notes.filter((n) => TELL[n.kind]) ?? []
  return (
    <Popup title="Where should this go?" subtitle={`${project.name}, ${count(changes.length, 'change')}`} onClose={onClose} wide>
      <div className="form apm">
        <section className="blk">
          <h3 className="sec">Units</h3>
          {projects.map((p) => (
            <div key={p.id} role="group" aria-label={p.name}>
              {All(`All of ${p.name}`, placesOf(p))}
              <div className="chips wrap">
                {units[p.id].map((u) => {
                  const place = p.id + '/' + u.id
                  return <button className="chip" type="button" key={u.id} aria-pressed={targets.has(place)} onClick={() => switchAll([place], !targets.has(place))}>{u.label}</button>
                })}
              </div>
            </div>
          ))}
        </section>
        {!plan ? <p className="hint">Choose units to see what will change there.</p> : (
          <>
            {asked.length > 0 && (
              <section className="blk">
                <h3 className="sec">These units differ. What should happen?</h3>
                {asked.map((n) => {
                  const [text, keep, change] = ASK[n.kind](n, who)
                  return (
                    <fieldset className="tl" key={n.key}>
                      <legend>{text}</legend>
                      <p className="hint" dir="auto">{where(n.places)}</p>
                      {[[false, keep], [true, change]].map(([value, label]) => (
                        <label className="prow pick" key={label}>
                          <input type="radio" name={n.key} checked={(choices[n.key] === true) === value} onChange={() => setChoices({ ...choices, [n.key]: value })} />
                          <span>{label}</span>
                        </label>
                      ))}
                    </fieldset>
                  )
                })}
              </section>
            )}
            <section className="blk" aria-label="What will change">
              <h3 className="sec">What will change</h3>
              <ul>
                {changes.map((c) => {
                  const hit = plan.hits.get(c.key)
                  return <Change key={c.key} change={c} where={{ units: hit?.places.size ?? 0, ticks: hit?.ticks ?? 0 }} />
                })}
              </ul>
              {plan.moves.map((m) => (
                <div className="cmv" key={m.key}><bdi>{m.name}</bdi>: <bdi>{who(m.from)}</bdi> → <b><bdi>{who(m.to)}</bdi></b><div className="sub" dir="auto">{where(m.places)}</div></div>
              ))}
              {plan.defaults.map((d) => (
                <p className="hint" key={d.key + d.project}>Default of <bdi>{d.name}</bdi> in <bdi>{projects.find((p) => p.id === d.project).name}</bdi>: <bdi>{who(d.from)}</bdi> → <b><bdi>{who(d.to)}</bdi></b></p>
              ))}
              {picks && !plan.defaults.length && <p className="hint">The default stays as it is: it changes when every unit of a project that has the work is chosen.</p>}
              {plan.finished > 0 && <p className="hint">{count(plan.finished, 'finished step')} will keep the contractor who did it.</p>}
              {plan.ticks > 0 && <p className="ban r"><b>{count(plan.ticks, 'tick')} will be lost.</b></p>}
              {plan.opens > 0 && <p className="ban">{count(plan.opens, 'finished step')} will open again, because something new is added there.</p>}
              {told.map((n) => (
                <div className="ban" key={n.key}>{TELL[n.kind](n)}<div className="sub" dir="auto">{where(n.places)}</div></div>
              ))}
              <p className="hint">Everything else stays: {picks ? 'ticks, dates and comments' : 'ticks, dates, contractors and comments'}.</p>
            </section>
          </>
        )}
        {plan && (reached > 0 || plan.defaults.length > 0) && (
          <ConfirmButton key={JSON.stringify([chosen, choices, plan.ticks])} className={'big' + (deletes.length ? ' danger' : '')} label={reached ? `Apply to ${count(reached, 'unit')}` : 'Save as the default'}
            confirmLabel={deletes.length ? `Tap again to delete in ${count(deletedIn, 'unit')}, with ${count(plan.ticks, 'tick')}` : reached ? `Tap again to apply to ${count(reached, 'unit')}` : 'Tap again to save'} onConfirm={apply} />
        )}
        <p className="hint">Nothing is saved until you apply. You can undo it afterwards.</p>
      </div>
    </Popup>
  )
}
