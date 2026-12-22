import { useState } from 'react'
import { useData, useRun, useToast } from '../data/contexts.js'
import { createUndo } from '../data/undo.js'
import { planEverywhere, planUndo, same } from '../logic/everywhere.js'
import ConfirmButton from '../ui/ConfirmButton.jsx'
import Popup from '../ui/Popup.jsx'

/** Adds a step, with or without sub-steps, to one work in every unit of the project. */
export default function StepsEverywhere({ projectId, onClose }) {
  const { member, projects, works, trades, actions, can } = useData()
  const run = useRun()
  const toast = useToast()
  const p = projectId
  const project = projects.find((x) => x.id === p)
  const maySteps = can.may('steps', p)
  const list = trades[p].filter((t) => works[p].some((w) => w.tradeId === t.id))
  const [tradeId, setTradeId] = useState(list[0]?.id)
  const [step, setStep] = useState('')
  const [text, setText] = useState('')
  const undo = createUndo(localStorage, member.id, p)
  const [added, setAdded] = useState(undo.list)
  const last = added[0]
  const back = last && planUndo(works[p], last.items)
  const trade = list.find((t) => t.id === tradeId)
  const known = [...new Set(works[p].filter((w) => w.tradeId === tradeId && w.step).map((w) => w.step))]
  const names = text.split('\n').map((x) => x.trim()).filter(Boolean)
  const plan = step.trim() ? planEverywhere(works[p], tradeId, step, names, !maySteps) : []
  const reopened = plan.filter((c) => c.reopens).length
  const count = (n) => `${n} ${project.unitWord}${n === 1 ? '' : 's'}`
  const add = () =>
    run(() => {
      const items = actions.addEverywhere(p, trade, step, names, !maySteps)
      setAdded(undo.add({ label: `${step.trim()}${names.length ? ' (' + names.join(', ') + ')' : ''} in ${trade.name}`, items }))
      setStep('')
      setText('')
      toast(`Added to ${count(items.length)}`)
    })
  const takeBack = () =>
    run(() => {
      const { undone, kept, open } = actions.undoEverywhere(p, last.label, last.items, can.may('tick', p))
      setAdded(undo.drop())
      toast([`Undone in ${count(undone)}`, kept > 0 && `kept in ${kept}`, open > 0 && `${open} still to be ticked done again`].filter(Boolean).join(', '))
    })
  return (
    <Popup title={maySteps ? 'Add steps everywhere' : 'Add sub-steps everywhere'} subtitle={project.name} onClose={onClose}>
      {!trade ? <p className="empty">No works in this project yet.</p> : (
        <div className="form">
          <section className="blk evw">
            <label className="fl"><span>Work</span>
              <select className="fi" value={tradeId} onChange={(e) => { setTradeId(e.target.value); if (!maySteps) setStep('') }}>
                {list.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select>
            </label>
            {maySteps ? (
              <label className="fl"><span>Step, a new one or one that is already there</span>
                <input dir="auto" list="known-steps" maxLength={100} placeholder="e.g. First fix" value={step} onChange={(e) => setStep(e.target.value)} />
                <datalist id="known-steps">{known.map((s) => <option key={s} value={s} />)}</datalist>
              </label>
            ) : (
              <label className="fl"><span>Step</span>
                <select className="fi" value={step} onChange={(e) => setStep(e.target.value)}>
                  <option value="">Choose a step</option>
                  {known.filter((s, i) => known.findIndex((x) => same(x, s)) === i).map((s) => <option key={s}>{s}</option>)}
                </select>
              </label>
            )}
            {can.may('subSteps', p) && (
              <label className="fl"><span>Sub-steps, one on each line{maySteps && ' (optional)'}</span>
                <textarea dir="auto" rows={4} value={text} onChange={(e) => setText(e.target.value)} />
              </label>
            )}
          </section>
          <p className="hint">Only {project.unitWord}s that have this work get it. Nothing is added twice, and steps with an approved IR stay as they are.</p>
          {step.trim() && (maySteps || names.length > 0) && !plan.length && <p className="hint" role="status">Nothing to add: it is already there.</p>}
          {reopened > 0 && <p className="ban" role="status">{trade.name} is finished in {count(reopened)} and will open again there.</p>}
          {plan.length > 0 && <ConfirmButton key={tradeId + step + text} className="big" label={`Add to ${count(plan.length)}`} confirmLabel={`Tap again to add to ${count(plan.length)}`} onConfirm={add} />}
          {last && (
            <section className="blk evw">
              <h3 className="sec">Last added from this device</h3>
              <p dir="auto">{last.label}</p>
              {back.kept > 0 && <p className="hint">Stays in {count(back.kept)}: someone has worked on it since.</p>}
              {back.undo.length > 0
                ? <ConfirmButton key={last.items[0].id} className="ghost" label={`Undo in ${count(back.undo.length)}`} confirmLabel={`Tap again to undo in ${count(back.undo.length)}`} onConfirm={takeBack} />
                : <button className="lk" type="button" onClick={() => setAdded(undo.drop())}>Nothing left to undo. Hide this</button>}
            </section>
          )}
        </div>
      )}
    </Popup>
  )
}
