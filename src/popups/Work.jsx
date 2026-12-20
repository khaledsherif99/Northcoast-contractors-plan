import { useState } from 'react'
import { useData, useRun, useToast } from '../data/contexts.js'
import { daysLeft, started, startsIn, todayIso } from '../logic/dates.js'
import { hasIr } from '../logic/progress.js'
import { AddRow, ContractorInput, DateInput, SavedInput } from '../ui/fields.jsx'
import { Chevron } from '../ui/icons.jsx'
import Popup from '../ui/Popup.jsx'
import { DueTag, PostponedTag, StartTag } from '../ui/Tags.jsx'
import Tick from '../ui/Tick.jsx'
import Comments from './Comments.jsx'
import EditStep from './EditStep.jsx'

const namesOf = (work, contractors) => work.contractorIds.map((id) => contractors.find((c) => c.id === id)?.name).filter(Boolean).join(' & ')

function Fields({ projectId, work }) {
  const { contractors, actions, can } = useData()
  const run = useRun()
  const toast = useToast()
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
          {!assign && can.may('seeContractors') && <><dt>Contractor</dt><dd dir="auto">{namesOf(work, contractors) || 'Not assigned yet'}</dd></>}
          {!dates && <><dt>Start</dt><dd>{work.start ?? '—'}</dd><dt>Deadline</dt><dd>{work.deadline ?? '—'}</dd></>}
        </dl>
      )}
      {dates && (
        <div className="f2">
          <DateInput label="Start" value={work.start} onSave={(d) => actions.setStart(p, work, d)} />
          <DateInput label="Deadline" value={work.deadline} onSave={(d) => actions.setDeadline(p, work, d)} />
        </div>
      )}
      {dates && (work.start || work.deadline || work.postponed > 0) && (
        <button className="lk" type="button" onClick={() => actions.clearDates(p, [work])}>Clear start, deadline and postponed count</button>
      )}
    </>
  )
}

/** Where the inspection request of this step is. Approving it ticks the step. */
function Ir({ projectId, work }) {
  const { actions, can } = useData()
  const approve = can.may('irApprove', projectId)
  // taking back an approved one also takes back the approval
  const submit = can.may('irSubmit', projectId) && (approve || !work.irApproved)
  return (
    <div className="ir">
      {[['irSubmitted', 'IR submitted', submit], ['irApproved', 'IR approved', approve]].map(([key, text, may]) =>
        may ? (
          <label className="prow pick" key={key}><input type="checkbox" checked={work[key] === true} onChange={(e) => actions.setIr(projectId, work, key, e.target.checked)} /><span>{text}</span></label>
        ) : <p className="sub" key={key}>{work[key] ? text + ' ✓' : text + ': not yet'}</p>)}
    </div>
  )
}

/** Days left once the start date has come; before that, when it starts. */
function Countdown({ work }) {
  const today = todayIso()
  if (work.done) return null
  if (!started(work, today)) return <StartTag days={startsIn(work, today)} />
  return <DueTag left={work.deadline ? daysLeft(work.deadline, today) : null} always />
}

function Step({ projectId, work, tradeName }) {
  const { projects, contractors, actions, can } = useData()
  const [open, setOpen] = useState(false)
  const names = namesOf(work, contractors)
  return (
    <div className={'stpc' + (open ? ' open' : '')} role="group" aria-label={work.step}>
      <div className="rr">
        {can.may('tick', projectId) ? <Tick name={work.step} done={work.done} onClick={() => actions.setDone(projectId, work, !work.done)} /> : <span className="gap" />}
        <button className="nm" type="button" aria-expanded={open} onClick={() => setOpen(!open)}>
          <span className="n" dir="auto">{work.step}{work.done && !can.may('tick', projectId) && ' ✓'}</span>
          <span className="sm">
            {can.may('seeContractors') && <span dir="auto">{names || 'Not assigned yet'}</span>}
            {work.note && <span className="tag">{work.note}</span>}
            <Countdown work={work} />
            <PostponedTag times={work.postponed} />
          </span>
        </button>
        <span className="chev"><Chevron /></span>
      </div>
      {hasIr(tradeName, work.step) && <Ir projectId={projectId} work={work} />}
      {open && <div className="stpb"><Fields projectId={projectId} work={work} />{can.may('steps', projectId) && <div className="fl"><span>Name of this step in this {projects.find((p) => p.id === projectId).unitWord}</span><EditStep projectId={projectId} work={work} /></div>}</div>}
    </div>
  )
}

export default function Work({ projectId, unit, row, comments, blocked, onClose }) {
  const { projects, trades, actions, can } = useData()
  const run = useRun()
  const may = (rule) => can.may(rule, projectId)
  const trade = trades[projectId].find((t) => t.id === row.tradeId)
  const left = row.steps.filter((s) => !s.done).map((s) => s.step)
  const addSteps = (names) => run(() => actions.addSteps(projectId, unit, row, names))
  const addStep = <AddRow label="Add step" placeholder="Add your own step" onAdd={(name) => addSteps([name])} />
  return (
    <Popup title={row.name} subtitle={unit.title} onClose={onClose}>
      <div className="form">
        {blocked && left.length > 0 && <p className="ban" role="status">Finish all steps first. Left: {left.join(', ')}</p>}
        <section className="blk">
          <h3 className="sec">{row.hasSteps ? 'Steps' : may('seeContractors') ? 'Contractor and dates' : 'Dates'} {!row.hasSteps && <><Countdown work={row.steps[0]} /> <PostponedTag times={row.postponed} /></>}</h3>
          {!row.hasSteps && row.steps[0].note && <p className="sub" dir="auto">{row.steps[0].note}</p>}
          {row.hasSteps ? row.steps.map((s) => <Step key={s.id} projectId={projectId} work={s} tradeName={row.name} />) : <Fields projectId={projectId} work={row.steps[0]} />}
          {row.hasSteps && may('steps') && addStep}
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
        {['steps', 'assign', 'dates', 'weights'].some(may) && <p className="hint">Changes save by themselves.</p>}
      </div>
    </Popup>
  )
}
