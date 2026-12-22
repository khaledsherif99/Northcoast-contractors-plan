import { useState } from 'react'
import { useData, useRun, useToast } from '../data/contexts.js'
import { createUndo } from '../data/undo.js'
import { addItem, changesOf, masterOf, moveItem, removeItem, renameItem } from '../logic/master.js'
import { planMasterUndo } from '../logic/masterUndo.js'
import ApplyMaster, { Change, count } from '../popups/ApplyMaster.jsx'
import { Line } from '../popups/EditSteps.jsx'
import ConfirmButton from '../ui/ConfirmButton.jsx'
import { AddRow } from '../ui/fields.jsx'
import { Chevron } from '../ui/icons.jsx'

/** Where a name is used, only when that is not everywhere its parent is. */
function Where({ item, parent }) {
  if (!item.units) return <p className="hint">New</p>
  if (item.units === parent.units || !parent.units) return null
  return <p className="hint">Only in {item.units} of {count(parent.units, 'unit')} with <bdi>{parent.name}</bdi></p>
}

/** The last Apply from this device, to take back. */
function LastApplied({ last, onDone }) {
  const data = useData()
  const run = useRun()
  const toast = useToast()
  const back = planMasterUndo(last.items, data)
  const some = back.works.length + back.trades.length > 0
  const undo = () =>
    run(() => {
      const { units, kept, names } = data.actions.undoMaster(last.items, last.label)
      onDone()
      toast([units ? `Undone in ${count(units, 'unit')}` : 'Undone', kept > 0 && `kept in ${kept}`, names.length > 0 && `still named ${names.join(', ')}`].filter(Boolean).join(', '))
    })
  return (
    <section className="blk">
      <h2 className="sec">Last applied from this device</h2>
      <p dir="auto" className="lbl">{last.label}</p>
      {back.kept > 0 && <p className="hint">Something stays in {count(back.kept, 'unit')}: someone has worked on it since.</p>}
      {back.names.length > 0 && <p className="hint">Renamed again since, so the name stays: <bdi>{back.names.join(', ')}</bdi></p>}
      {some ? <ConfirmButton className="ghost" label="Undo" confirmLabel="Tap again to undo" onConfirm={undo} />
        : <button className="lk" type="button" onClick={onDone}>Nothing left to undo. Hide this</button>}
    </section>
  )
}

/** Every work, step and sub-step once, for all projects. draft: {before, after}, or null while nothing is changed. */
export default function MasterPlan({ draft, onDraft }) {
  const data = useData()
  const run = useRun()
  const [open, setOpen] = useState(null) // one work at a time
  const [choosing, setChoosing] = useState(false)
  const toast = useToast()
  const undo = createUndo(localStorage, data.member.id, 'master')
  const [applied, setApplied] = useState(undo.list)
  const onApplied = (result) => {
    const entry = { ...result, at: Date.now() }
    const list = undo.add(entry)
    // a full storage: the undo still works until this screen is left
    if (list[0]?.at !== entry.at) toast('Applied, but this device is full: undo works only until you leave this screen')
    setApplied(list[0]?.at === entry.at ? list : [entry, ...list])
    onDraft(null)
  }
  const forget = () => setApplied(undo.list()[0]?.at === applied[0].at ? undo.drop() : applied.slice(1))
  const before = draft?.before ?? masterOf(data)
  const items = draft?.after ?? before
  const changes = changesOf(before, items)
  const edit = (change, ...args) =>
    run(() => {
      const after = change(items, ...args)
      onDraft(changesOf(before, after).length ? { before, after } : null)
    })
  const line = (label, path, list, i) => (
    <Line label={label} name={list[i].name} first={i === 0} last={i === list.length - 1}
      onRename={(name) => edit(renameItem, path, list[i].id, name)} onMove={(by) => edit(moveItem, path, list[i].id, by)} onRemove={() => edit(removeItem, path, list[i].id)} />
  )
  return (
    <main className="invs mst">
      <div>
        <div className="sub">All projects</div>
        <h1>Master Plan</h1>
      </div>
      <p className="hint">Every work, step and sub-step, each name once. Changes wait here until you apply them.</p>
      {applied[0] && !draft && <LastApplied key={applied[0].at} last={applied[0]} onDone={forget} />}
      <section className="blk">
        <h2 className="sec">Works</h2>
        {items.map((work, i) => (
          <div className={'ew' + (open === work.id ? ' open' : '')} key={work.id}>
            <button className="ewh" type="button" aria-expanded={open === work.id} onClick={() => setOpen(open === work.id ? null : work.id)}>
              <span className="n" dir="auto">{work.name}</span>
              <span className="sub">{work.units ? `${work.projects.join(', ')} · ${count(work.units, 'unit')}` : 'New'}</span>
              <Chevron />
            </button>
            {open === work.id && (
              <div className="ewb">
                <div className="fl eds"><span>Name of the work</span>{line('Work name', [], items, i)}</div>
                <div className="fl"><span>Steps</span>
                  {work.items.map((step, j) => (
                    <div className="eds" role="group" aria-label={'Edit ' + step.name} key={step.id}>
                      {line('Step name', [work.id], work.items, j)}
                      <Where item={step} parent={work} />
                      <div className="subs">
                        {step.items.map((sub, k) => (
                          <div key={sub.id}>
                            {line('Sub-step name in ' + step.name, [work.id, step.id], step.items, k)}
                            <Where item={sub} parent={step} />
                          </div>
                        ))}
                        <AddRow label={'New sub-step in ' + step.name} placeholder="New sub-step" onAdd={(name) => edit(addItem, [work.id, step.id], name)} />
                      </div>
                    </div>
                  ))}
                  <AddRow label={'New step in ' + work.name} placeholder="New step, e.g. First fix" onAdd={(name) => edit(addItem, [work.id], name)} />
                </div>
              </div>
            )}
          </div>
        ))}
        {!items.length && <p className="empty">No works yet.</p>}
        <AddRow label="New work" placeholder="New work, e.g. Waterproofing" onAdd={(name) => edit(addItem, [], name)} />
      </section>
      {changes.length > 0 && (
        <section className="foot mstc" aria-label="Changes waiting">
          <details>
            <summary role="status">{count(changes.length, 'change')} waiting</summary>
            <ul>{changes.map((c) => <Change key={c.key} change={c} />)}</ul>
          </details>
          <button className="ghost" type="button" onClick={() => onDraft(null)}>Cancel changes</button>
          <button className="big" type="button" onClick={() => setChoosing(true)}>Choose units</button>
        </section>
      )}
      {choosing && draft && <ApplyMaster draft={draft} onApplied={onApplied} onClose={() => setChoosing(false)} />}
    </main>
  )
}
