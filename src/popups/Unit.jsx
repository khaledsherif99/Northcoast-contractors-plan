import { useEffect, useRef, useState } from 'react'
import { useData, useRun } from '../data/contexts.js'
import { differs, namesOf, sameIds } from '../logic/contractors.js'
import { todayIso } from '../logic/dates.js'
import { buildRows, currentOf, irMissing, neededSubs, percentOf, subsOf, unitProgress } from '../logic/progress.js'
import { useClearDates } from '../ui/clearDates.jsx'
import ConfirmButton from '../ui/ConfirmButton.jsx'
import NewCount from '../ui/NewCount.jsx'
import ContractorPick from '../ui/ContractorPick.jsx'
import { Chevron, Pencil } from '../ui/icons.jsx'
import Popup from '../ui/Popup.jsx'
import { DueTag, IrTag, PostponedTag } from '../ui/Tags.jsx'
import Tick from '../ui/Tick.jsx'
import SlideNav from '../ui/SlideNav.jsx'
import Comments from './Comments.jsx'
import EditWorks from './EditWorks.jsx'
import OrderWorks from './OrderWorks.jsx'
import Team from './Team.jsx'
import Work from './Work.jsx'

const GROUPS = [
  ['In progress', (r) => !r.done && currentOf(r).length, 'go'],
  ['Not assigned yet', (r) => !r.done && !currentOf(r).length, 'wait'],
  ['Done', (r) => r.done, 'ok'],
]

/** What the IR of its finished steps still needs. */
const missingOf = (r) => ['Submit', 'Approve'].filter((what) => r.steps.some((s) => irMissing(s, r.name).includes(what)))

const FILTERS = [['Late', (r) => r.late], ...GROUPS.map(([title, belongs]) => [title, belongs]), ['IR required', (r) => missingOf(r).length > 0]]

const groupOf = (r) => GROUPS.findIndex(([, belongs]) => belongs(r))

/** The works that just went to another group, e.g. to Done, so the eye can follow them. */
function useMoved(unitId, rows) {
  const last = useRef(null)
  const [moved, setMoved] = useState([])
  useEffect(() => {
    const before = last.current
    const groups = new Map(rows.map((r) => [r.tradeId, groupOf(r)]))
    last.current = { unitId, groups }
    if (!before) return
    if (before.unitId !== unitId) return setMoved([])
    const now = [...groups].filter(([id, g]) => before.groups.has(id) && before.groups.get(id) !== g).map(([id]) => id)
    if (now.length) setMoved(now)
  })
  return moved
}

/** Who has the work now, or who did it once it is done. */
const peopleOf = (row) => (row.done ? row.contractorIds : currentOf(row))

/** The contractor of every step that is not finished, when it is the same one. */
const common = (row) => {
  const open = row.steps.filter((s) => !s.done)
  return open.length && open.every((s) => sameIds(s.contractorIds, open[0].contractorIds)) ? open[0].contractorIds : []
}

export default function Unit({ projectId, unitId, onGo, onClose }) {
  const { projects, units, works, trades, contractors, actions, can, newComments, useComments } = useData()
  const [inner, setInner] = useState(null) // {name: 'work'|'team'|'notes'|'edit', tradeId, blocked}
  const [picking, setPicking] = useState(null) // the work whose contractor is being chosen
  const [filter, setFilter] = useState('All')
  useEffect(() => setPicking(null), [unitId])
  const run = useRun()
  const clearDates = useClearDates(projectId)
  const p = projectId
  const comments = useComments(p, unitId) ?? []
  const project = projects.find((x) => x.id === p)
  const unit = units[p].find((u) => u.id === unitId)
  const today = todayIso()
  const rows = buildRows(works[p], trades[p], unitId, today)
  // works, not steps: one work with two late steps is one work
  const problem = rows.filter((r) => r.problem).length
  const late = rows.filter((r) => r.late).length
  const matches = FILTERS.find(([name]) => name === filter)?.[1] ?? (() => true)
  const shown = rows.filter(matches)
  const percent = percentOf(unitProgress(rows))
  const moved = useMoved(unitId, rows)
  const mayEdit = [can.may('works', p) && 'works', (can.may('steps', p) || can.may('subSteps', p)) && 'steps'].filter(Boolean).join(' and ')
  const notes = comments.filter((c) => !c.tradeId)
  const on = (tradeId) => comments.filter((c) => c.tradeId === tradeId)
  const newOn = (tradeId) => (newComments[p] ?? []).filter((c) => c.unitId === unitId && (c.tradeId ?? null) === tradeId).length
  const close = () => setInner(null)
  const row = inner?.name === 'work' && rows.find((r) => r.tradeId === inner.tradeId)

  // the order on the screen now: a tick may move a work to another group, and must not change what comes next
  const openWork = (tradeId, blocked) => setInner({ name: 'work', tradeId, blocked, order: GROUPS.flatMap(([, belongs]) => shown.filter(belongs)).map((r) => r.tradeId) })
  const tick = (r) => (r.steps.length > 1 || neededSubs(subsOf(r.steps[0])).length ? openWork(r.tradeId, !r.done) : run(() => actions.setDone(p, r.steps[0], !r.done)))

  return (
    <Popup title={unit.title} subtitle={`${percent}% done · ${rows.filter((r) => r.done).length} of ${rows.length} works`} onClose={onClose} sheet wide>
      {units[p].length > 1 && <SlideNav list={units[p]} id={unitId} word={project.unitWord} onGo={onGo} />}
      <div className="bar"><b style={{ width: percent + '%' }} /></div>
      {unit.mock && <p className="ban"><b>Mock-up {project.unitWord}.</b></p>}
      {problem > 0 && <p className="ban r"><b>Problem: </b>{problem} work{problem > 1 && 's'} postponed 3 times or more.</p>}
      {late > 0 && <p className="ban"><b>Overdue: </b>{late} work{late > 1 && 's'} past the deadline.</p>}
      {!rows.length && <p className="empty">No works yet.{can.may('works', p) && ` Use Edit ${mayEdit} to add some.`}</p>}
      {rows.length > 0 && (
        <div className="chips ufil" role="group" aria-label="Show works">
          {[['All', () => true], ...FILTERS].map(([name, fits]) => [name, rows.filter(fits).length]).filter(([name, n]) => n > 0 || name === filter).map(([name, n]) => (
            <button className={'chip' + (name === 'Late' ? ' lt' : '')} type="button" key={name} aria-pressed={filter === name} onClick={() => setFilter(name)}>{name} <span>{n}</span></button>
          ))}
        </div>
      )}
      {can.admin && rows.length > 1 && <button className="lk ordb" type="button" onClick={() => setInner({ name: 'order' })}>Change order</button>}
      {rows.length > 0 && !shown.length && <p className="empty">No works here now. Choose All to see the rest.</p>}
      {GROUPS.map(([title, belongs, look]) => {
        const list = shown.filter(belongs)
        return list.length > 0 && (
          <div className={'grp ' + look} key={title}>
            <h3>{title} <span>{list.length}</span></h3>
            {list.map((r) => {
              const trade = trades[p].find((t) => t.id === r.tradeId)
              const assign = can.may('assign', p)
              const setContractor = (ids) => run(() => actions.setWorkContractors(p, r, ids)) && setPicking(null)
              return (
              <div className={'item' + (r.done ? ' dn' : '') + (moved.includes(r.tradeId) ? ' moved' : '')} key={r.tradeId}>
                <div className="rr">
                  {can.may('tick', p) ? <Tick name={r.name} done={r.done} share={r.share} onClick={() => tick(r)} /> : <span className="gap" />}
                  <button className="nm" type="button" onClick={() => openWork(r.tradeId)}>
                    <span className="n" dir="auto">{r.name}<NewCount n={newOn(r.tradeId)} /></span>
                    <span className="sm">
                      {can.may('seeContractors') && peopleOf(r).length > 0 && (
                        <span dir="auto">{namesOf(peopleOf(r), contractors)}</span>
                      )}
                      {/* only what needs attention; the rest is in the popup of the work */}
                      <DueTag left={r.daysLeft} />
                      <IrTag missing={missingOf(r)} />
                      {r.problem > 0 && <PostponedTag times={r.problem} />}
                      {on(r.tradeId).length > 0 && <span className="tag nt">{on(r.tradeId).length} comment{on(r.tradeId).length > 1 && 's'}</span>}
                    </span>
                  </button>
                  {assign && <button className="ib ced" type="button" aria-label={'Change contractor of ' + r.name} aria-expanded={picking === r.tradeId} onClick={() => setPicking(picking === r.tradeId ? null : r.tradeId)}><Pencil /></button>}
                  <button className="chev" type="button" tabIndex={-1} aria-hidden="true" onClick={() => openWork(r.tradeId)}><Chevron /></button>
                </div>
                {can.may('seeContractors') && differs(r.steps, trade) && (
                  <div className="cdf">
                    <span className="tag amb">Not as master</span><span className="sub">Master: <bdi>{namesOf(trade.contractorIds, contractors)}</bdi></span>
                    {assign && <button className="lk" type="button" aria-label={`Reset ${r.name} to master`} onClick={() => setContractor(trade.contractorIds)}>Reset</button>}
                  </div>
                )}
                {assign && picking === r.tradeId && (r.done ? <p className="hint cdf">Every step is finished, so it keeps its contractor.</p> : (
                  <>
                    {r.steps.some((s) => s.done) && <p className="hint cdf">Finished steps keep their contractor.</p>}
                    <ContractorPick label={'Contractor of ' + r.name} ids={common(r)} onPick={setContractor} />
                  </>
                ))}
              </div>
              )
            })}
          </div>
        )
      })}
      <div className="tools last">
        <button className="chip" type="button" onClick={() => setInner({ name: 'team' })}>Team</button>
        {can.may('seeComments', p) && <button className="chip" type="button" onClick={() => setInner({ name: 'notes' })}>Notes{notes.length > 0 && ` (${notes.length})`}<NewCount n={newOn(null)} /></button>}
        {mayEdit && <button className="chip" type="button" onClick={() => setInner({ name: 'edit' })}>Edit {mayEdit}</button>}
        {can.may('dates', p) && rows.length > 0 && <ConfirmButton key={unitId} className="lk" label={`Reset dates of ${unit.title}`} onConfirm={() => clearDates(works[p].filter((w) => w.unitId === unitId))} />}
      </div>
      {row && <Work projectId={p} unit={unit} row={row} comments={on(row.tradeId)} blocked={inner.blocked} onClose={close}
        list={inner.order.map((id) => rows.find((r) => r.tradeId === id)).filter(Boolean).map((r) => ({ id: r.tradeId, title: r.name, label: r.name }))} onGo={(tradeId) => setInner({ ...inner, tradeId, blocked: false })} />}
      {inner?.name === 'team' && <Team projectId={p} unit={unit} onClose={close} />}
      {inner?.name === 'order' && <OrderWorks project={project} rows={rows} onClose={close} />}
      {inner?.name === 'edit' && <EditWorks projectId={p} unitId={unitId} onClose={close} />}
      {inner?.name === 'notes' && (
        <Popup title="Notes – ملاحظات" subtitle={unit.title} onClose={close}>
          <Comments projectId={p} unitId={unitId} tradeId={null} list={notes} />
        </Popup>
      )}
    </Popup>
  )
}
