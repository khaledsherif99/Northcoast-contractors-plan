import { useEffect, useRef, useState } from 'react'
import { useData } from '../data/contexts.js'
import { todayIso } from '../logic/dates.js'
import { buildRows, percentOf, PROBLEM, unitProgress } from '../logic/progress.js'
import ConfirmButton from '../ui/ConfirmButton.jsx'
import { Chevron } from '../ui/icons.jsx'
import Popup from '../ui/Popup.jsx'
import { DueTag, PostponedTag } from '../ui/Tags.jsx'
import Tick from '../ui/Tick.jsx'
import Comments from './Comments.jsx'
import EditWorks from './EditWorks.jsx'
import Team from './Team.jsx'
import Work from './Work.jsx'

const GROUPS = [
  ['In progress', (r) => !r.done && r.contractorIds.length, 'go'],
  ['Not assigned yet', (r) => !r.done && !r.contractorIds.length, 'wait'],
  ['Done', (r) => r.done, 'ok'],
]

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

export default function Unit({ projectId, unitId, onClose }) {
  const { projects, units, works, trades, contractors, actions, can, useComments } = useData()
  const [inner, setInner] = useState(null) // {name: 'work'|'team'|'notes'|'edit', tradeId, blocked}
  const p = projectId
  const comments = useComments(p, unitId) ?? []
  const project = projects.find((x) => x.id === p)
  const unit = units[p].find((u) => u.id === unitId)
  const today = todayIso()
  const rows = buildRows(works[p], trades[p], unitId, today)
  // works, not steps: one work with two late steps is one work
  const problem = rows.filter((r) => r.postponed >= PROBLEM).length
  const late = rows.filter((r) => r.late).length
  const percent = percentOf(unitProgress(rows))
  const moved = useMoved(unitId, rows)
  const mayEdit = [can.may('works', p) && 'works', (can.may('steps', p) || can.may('subSteps', p)) && 'steps'].filter(Boolean).join(' and ')
  const notes = comments.filter((c) => !c.tradeId)
  const on = (tradeId) => comments.filter((c) => c.tradeId === tradeId)
  const close = () => setInner(null)
  const row = inner?.name === 'work' && rows.find((r) => r.tradeId === inner.tradeId)

  const tick = (r) => (r.hasSteps ? setInner({ name: 'work', tradeId: r.tradeId, blocked: !r.done }) : actions.setDone(p, r.steps[0], !r.done))

  return (
    <Popup title={unit.title} subtitle={`${percent}% done · ${rows.filter((r) => r.done).length} of ${rows.length} works`} onClose={onClose} sheet wide>
      <div className="bar"><b style={{ width: percent + '%' }} /></div>
      {unit.mock && <p className="ban"><b>Mock-up {project.unitWord}.</b></p>}
      {problem > 0 && <p className="ban r"><b>Problem: </b>{problem} work{problem > 1 && 's'} postponed 3 times or more.</p>}
      {late > 0 && <p className="ban"><b>Overdue: </b>{late} work{late > 1 && 's'} past the deadline.</p>}
      {!rows.length && <p className="empty">No works yet.{can.may('works', p) && ` Use Edit ${mayEdit} to add some.`}</p>}
      {GROUPS.map(([title, belongs, look]) => {
        const list = rows.filter(belongs)
        return list.length > 0 && (
          <div className={'grp ' + look} key={title}>
            <h3>{title} <span>{list.length}</span></h3>
            {list.map((r) => (
              <div className={'item' + (r.done ? ' dn' : '') + (moved.includes(r.tradeId) ? ' moved' : '')} key={r.tradeId}>
                <div className="rr">
                  {can.may('tick', p) ? <Tick name={r.name} done={r.done} share={r.share} onClick={() => tick(r)} /> : <span className="gap" />}
                  <button className="nm" type="button" onClick={() => setInner({ name: 'work', tradeId: r.tradeId })}>
                    <span className="n" dir="auto">{r.name}</span>
                    <span className="sm">
                      {can.may('seeContractors') && r.contractorIds.length > 0 && (
                        <span dir="auto">{contractors.filter((c) => r.contractorIds.includes(c.id)).map((c) => c.name).join(' & ')}</span>
                      )}
                      {/* only what needs attention; the rest is in the popup of the work */}
                      <DueTag left={r.daysLeft} />
                      {r.postponed >= PROBLEM && <PostponedTag times={r.postponed} />}
                      {on(r.tradeId).length > 0 && <span className="tag nt">{on(r.tradeId).length} comment{on(r.tradeId).length > 1 && 's'}</span>}
                    </span>
                  </button>
                  <span className="chev"><Chevron /></span>
                </div>
              </div>
            ))}
          </div>
        )
      })}
      <div className="tools last">
        <button className="chip" type="button" onClick={() => setInner({ name: 'team' })}>Team</button>
        {can.may('seeComments', p) && <button className="chip" type="button" onClick={() => setInner({ name: 'notes' })}>Notes{notes.length > 0 && ` (${notes.length})`}</button>}
        {mayEdit && <button className="chip" type="button" onClick={() => setInner({ name: 'edit' })}>Edit {mayEdit}</button>}
        {can.may('dates', p) && rows.length > 0 && <ConfirmButton key={unitId} className="lk" label={`Reset dates of ${unit.title}`} onConfirm={() => actions.clearDates(p, works[p].filter((w) => w.unitId === unitId))} />}
      </div>
      {row && <Work projectId={p} unit={unit} row={row} comments={on(row.tradeId)} blocked={inner.blocked} onClose={close} />}
      {inner?.name === 'team' && <Team projectId={p} unit={unit} onClose={close} />}
      {inner?.name === 'edit' && <EditWorks projectId={p} unitId={unitId} onClose={close} />}
      {inner?.name === 'notes' && (
        <Popup title="Notes – ملاحظات" subtitle={unit.title} onClose={close}>
          <Comments projectId={p} unitId={unitId} tradeId={null} list={notes} />
        </Popup>
      )}
    </Popup>
  )
}
