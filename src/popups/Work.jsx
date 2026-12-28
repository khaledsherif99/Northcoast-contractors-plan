import { useState } from 'react'
import { useData, useRun, useToast } from '../data/contexts.js'
import { daysLeft, started, startsIn, todayIso } from '../logic/dates.js'
import { namesOf } from '../logic/contractors.js'
import { hasIr, irInside, irMissing, neededSubs, stepShare, subsOf, tickRule } from '../logic/progress.js'
import { useClearDates } from '../ui/clearDates.jsx'
import { AddRow, ContractorInput, DateInput, SavedInput } from '../ui/fields.jsx'
import { Chevron } from '../ui/icons.jsx'
import Popup from '../ui/Popup.jsx'
import SlideNav from '../ui/SlideNav.jsx'
import { DueTag, IrTag, PostponedTag, StartTag } from '../ui/Tags.jsx'
import Tick from '../ui/Tick.jsx'
import Comments from './Comments.jsx'
import EditSteps from './EditSteps.jsx'

function Fields({ projectId, work }) {
  const { contractors, actions, can } = useData()
  const run = useRun()
  const toast = useToast()
  const clearDates = useClearDates(projectId)
  const p = projectId
  const assign = can.may('assign', p)
  const dates = can.may('dates', p)
  const addNew = (name) => {
    if (!can.may('contractorList')) return void toast('Ask an admin to add this contractor')
    let id
    run(() => (id = actions.addContractor(name)))
    return id
  }
  return (
    <>
      {assign && <ContractorInput ids={work.contractorIds} contractors={contractors} onNew={addNew} onChange={(ids) => actions.setContractors(p, work, ids)} />}
      {((!assign && can.may('seeContractors')) || !dates) && (
        <dl className="facts">
          {!assign && can.may('seeContractors') && <><dt>Contractor</dt><dd dir="auto">{namesOf(work.contractorIds, contractors) || 'Not assigned yet'}</dd></>}
          {!dates && <><dt>Start</dt><dd>{work.start ?? '—'}</dd><dt>Deadline</dt><dd>{work.deadline ?? '—'}</dd></>}
        </dl>
      )}
      {dates && (
        <div className="f2">
          <DateInput label="Start" value={work.start} onSave={(d) => run(() => actions.setStart(p, work, d))} />
          <DateInput label="Deadline" value={work.deadline} onSave={(d) => run(() => actions.setDeadline(p, work, d))} />
        </div>
      )}
      {dates && (work.start || work.deadline || work.postponed > 0) && (
        <button className="lk" type="button" onClick={() => clearDates([work])}>Clear start, deadline and postponed count</button>
      )}
    </>
  )
}

/** Where the inspection request of this step is. It does not tick the step. */
function Ir({ projectId, work }) {
  const { actions, can } = useData()
  const run = useRun()
  const approve = can.may('irApprove', projectId)
  // taking back an approved one also takes back the approval
  const submit = can.may('irSubmit', projectId) && (approve || !work.irApproved)
  return (
    <div className="ir">
      {[['irSubmitted', 'IR submitted', submit], ['irApproved', 'IR approved', approve]].map(([key, text, may]) =>
        may ? (
          <label className="prow pick" key={key}><input type="checkbox" checked={work[key] === true} onChange={(e) => run(() => actions.setIr(projectId, work, key, e.target.checked))} /><span>{text}</span></label>
        ) : <p className="sub" key={key}>{work[key] ? text + ' ✓' : text + ': not yet'}</p>)}
    </div>
  )
}

/** Days left to the deadline; before a start date, when it starts. */
function Countdown({ work }) {
  const today = todayIso()
  if (work.done) return null
  if (!started(work, today)) return <StartTag days={startsIn(work, today)} />
  return <DueTag left={work.deadline ? daysLeft(work.deadline, today) : null} always />
}

function Step({ projectId, work, tradeName }) {
  const { contractors, actions, can } = useData()
  const run = useRun()
  const [open, setOpen] = useState(false)
  const names = namesOf(work.contractorIds, contractors)
  const subs = subsOf(work)
  const mayTick = can.may('tick', projectId)
  // with sub-steps, their ticks finish it; those of the IR do not
  const tick = () => (neededSubs(subs).length ? setOpen(true) : run(() => actions.setDone(projectId, work, !work.done)))
  return (
    <div className={'stpc' + (open ? ' open' : '')} role="group" aria-label={work.step}>
      <div className="rr">
        {mayTick ? <Tick name={work.step} done={work.done} share={stepShare(work)} onClick={tick} /> : <span className="gap" />}
        <button className="nm" type="button" aria-expanded={open} onClick={() => setOpen(!open)}>
          <span className="n" dir="auto">{work.step}{work.done && !mayTick && ' ✓'}</span>
          <span className="sm">
            {can.may('seeContractors') && <span dir="auto">{names || 'Not assigned yet'}</span>}
            {/* finished, and only the IR is under it: the tag of the IR says what is missing */}
            {subs.length > 0 && !(work.done && !neededSubs(subs).length) && <span className="tag">{subs.filter((s) => s.done).length} of {subs.length} sub-steps</span>}
            <IrTag missing={irMissing(work, tradeName)} />
            {work.note && <span className="tag">{work.note}</span>}
            <Countdown work={work} />
            <PostponedTag times={work.postponed} done={work.done} />
          </span>
        </button>
        <button className="chev" type="button" tabIndex={-1} aria-hidden="true" onClick={() => setOpen(!open)}><Chevron /></button>
      </div>
      {/* an approval locks the step, so it can be taken back here also after a new name */}
      {((hasIr(tradeName, work.step) && !irInside(work)) || work.irApproved) && <Ir projectId={projectId} work={work} />}
      {open && (
        <div className="stpb">
          {(subs.length > 0 || can.may('subSteps', projectId)) && (
            <div className="subs" role="group" aria-label={'Sub-steps of ' + work.step}>
              {subs.map((s) => (
                <div className="rr" key={s.id}>
                  {can.may(tickRule(s.name), projectId) ? <Tick name={s.name} done={s.done} onClick={() => run(() => actions.setSubDone(projectId, work, s, !s.done))} /> : <span className="gap" />}
                  <span className="n" dir="auto">{s.name}{s.done && !can.may(tickRule(s.name), projectId) && ' ✓'}</span>
                </div>
              ))}
              {can.may('subSteps', projectId) && <AddRow label={'Add sub-step to ' + work.step} placeholder="Add a sub-step" onAdd={(name) => run(() => actions.addSubs(projectId, work, [name]))} />}
            </div>
          )}
          <Fields projectId={projectId} work={work} />
        </div>
      )}
    </div>
  )
}

/** list: the works to move between, as the unit shows them. The body starts anew for each work; the popup stays. */
export default function Work({ list, onGo, onClose, ...rest }) {
  const { row, unit } = rest
  return (
    <Popup title={row.name} subtitle={unit.title} onClose={onClose}>
      {list.length > 1 && <SlideNav list={list} id={row.tradeId} word="work" onGo={onGo} />}
      <Body key={row.tradeId} {...rest} />
    </Popup>
  )
}

function Body({ projectId, unit, row, comments, blocked }) {
  const { projects, trades, actions, can } = useData()
  const run = useRun()
  const may = (rule) => can.may(rule, projectId)
  const [editing, setEditing] = useState(false)
  const mayEdit = row.hasSteps && (may('steps') || may('subSteps'))
  const trade = trades[projectId].find((t) => t.id === row.tradeId)
  const left = row.steps.filter((s) => !s.done).map((s) => s.step)
  const addSteps = (names) => run(() => actions.addSteps(projectId, unit, row, names))
  const addStep = <AddRow label="Add step" placeholder="Add your own step" onAdd={(name) => addSteps([name])} />
  return (
      <div className="form">
        {blocked && left.length > 0 && <p className="ban" role="status">Finish all steps first. Left: {left.join(', ')}</p>}
        <section className="blk">
          <div className="rhead">
            <h3 className="sec">{row.hasSteps ? 'Steps' : may('seeContractors') ? 'Contractor and dates' : 'Dates'} {!row.hasSteps && <><Countdown work={row.steps[0]} /> <PostponedTag times={row.postponed} done={row.done} /></>}</h3>
            {mayEdit && <button className="chip" type="button" aria-pressed={editing} onClick={() => setEditing(!editing)}>{editing ? 'Finish editing' : 'Edit steps'}</button>}
          </div>
          {!row.hasSteps && row.steps[0].note && <p className="sub" dir="auto">{row.steps[0].note}</p>}
          {mayEdit && editing ? <EditSteps projectId={projectId} unit={unit} row={row} /> : row.hasSteps ? row.steps.map((s) => <Step key={s.id} projectId={projectId} work={s} tradeName={row.name} />) : <Fields projectId={projectId} work={row.steps[0]} />}
          {row.hasSteps && !editing && may('steps') && addStep}
        </section>
        {may('seeComments') && (
          <section className="blk">
            <h3 className="sec">Comments <small>everyone sees the name and time</small></h3>
            <Comments projectId={projectId} unitId={unit.id} tradeId={row.tradeId} list={comments} />
          </section>
        )}
        {!row.hasSteps && may('steps') && (
          <details className="blk">
            <summary>Split into steps</summary>
            <div className="chips wrap">
              <button className="chip" type="button" onClick={() => addSteps(['First fix', 'Second fix', 'Final fix'])}>+ First, Second, Final fix</button>
              <button className="chip" type="button" onClick={() => addSteps(['First fix', 'Final fix'])}>+ First, Final fix</button>
            </div>
            {addStep}
          </details>
        )}
        {may('weights') && trade && (
          <details className="blk">
            <summary>Weight in the progress</summary>
            <label className="prow wt">
              <span className="sub">How much {trade.name} counts, in all of {projects.find((p) => p.id === projectId).name}</span>
              <SavedInput type="number" min="0" step="any" inputMode="decimal" aria-label="Weight" value={trade.weight} onSave={(v) => run(() => actions.setWeight(projectId, trade, v))} />
            </label>
          </details>
        )}
        {['steps', 'subSteps', 'assign', 'dates', 'weights'].some(may) && <p className="hint">Changes save by themselves.</p>}
      </div>
  )
}
