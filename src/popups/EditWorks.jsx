import { useState } from 'react'
import { useData, useRun } from '../data/contexts.js'
import { todayIso } from '../logic/dates.js'
import { buildRows } from '../logic/progress.js'
import { AddRow, DateInput, SavedInput } from '../ui/fields.jsx'
import { Chevron } from '../ui/icons.jsx'
import Popup from '../ui/Popup.jsx'
import EditStep, { Remove } from './EditStep.jsx'

export default function EditWorks({ projectId, unitId, onClose }) {
  const { projects, units, works, trades, actions, can } = useData()
  const run = useRun()
  const [open, setOpen] = useState(null) // one work at a time
  const p = projectId
  const unit = units[p].find((u) => u.id === unitId)
  const word = projects.find((x) => x.id === p).unitWord
  const rows = buildRows(works[p], trades[p], unitId, todayIso())
  const mayWorks = can.may('works', p)
  const maySteps = can.may('steps', p)
  const mayDates = can.may('dates', p)
  return (
    <Popup title={'Edit ' + [mayWorks && 'works', maySteps && 'steps'].filter(Boolean).join(' and ')} subtitle={unit.title} onClose={onClose}>
      <div className="form">
        <section className="blk">
        <h3 className="sec">Works in {unit.title}</h3>
        <p className="hint">Adding and removing affect only {unit.title}.</p>
        {rows.map((row) => {
          const trade = trades[p].find((t) => t.id === row.tradeId)
          return (
            <div className={'ew' + (open === row.tradeId ? ' open' : '')} key={row.tradeId}>
              <button className="ewh" type="button" aria-expanded={open === row.tradeId} onClick={() => setOpen(open === row.tradeId ? null : row.tradeId)}>
                <span className="n" dir="auto">{row.name}</span>
                <span className="sub">{row.hasSteps ? `${row.steps.length} step${row.steps.length === 1 ? '' : 's'}` : 'No steps'}</span>
                <Chevron />
              </button>
              {open === row.tradeId && (
                <div className="ewb">
                  {mayWorks && (
                    <div className="fl"><span>Name of the work, in every {word}</span>
                      <div className="addrow">
                        {trade ? <SavedInput aria-label="Work name" maxLength={100} value={trade.name} onSave={(name) => run(() => actions.renameTrade(p, trade, name))} /> : <b>{row.name}</b>}
                        <Remove name={row.name} onConfirm={() => actions.removeCategory(p, unit, row)} />
                      </div>
                    </div>
                  )}
                  {maySteps && (
                    <div className="fl"><span>Steps, only in {unit.title}</span>
                      {row.hasSteps && row.steps.map((s) => <EditStep key={s.id} projectId={p} work={s} />)}
                      <AddRow label={`New step in ${row.name}`} placeholder="New step, e.g. First fix" onAdd={(name) => run(() => actions.addSteps(p, unit, row, [name]))} />
                    </div>
                  )}
                  {mayDates && (
                    <div className="fl"><span>Start dates. The day count, late and due soon begin on this day.</span>
                      {row.steps.map((s) => (
                        <DateInput key={s.id} label={'Start of ' + (s.step || row.name)} value={s.start} onSave={(d) => actions.setStart(p, s, d)} />
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )
        })}
        </section>
        {mayWorks && (
          <section className="blk">
            <h3 className="sec">Add a work</h3>
            <AddRow label="New work" placeholder="New work name, e.g. Waterproofing" onAdd={(name) => run(() => actions.addWork(p, unit, name))} />
          </section>
        )}
      </div>
    </Popup>
  )
}
