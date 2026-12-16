import { useData } from '../data/contexts.js'
import { daysLeft, dueStatus, todayIso } from '../logic/dates.js'
import { PROBLEM } from '../logic/progress.js'
import ConfirmButton from '../ui/ConfirmButton.jsx'
import { days } from '../ui/Tags.jsx'

export default function WeekView({ projectId, onUnit }) {
  const { works, trades, units, contractors, can, actions } = useData()
  const today = todayIso()
  const list = works[projectId].flatMap((work) => {
    const unit = units[projectId].find((u) => u.id === work.unitId)
    if (!unit) return []
    const trade = trades[projectId].find((t) => t.id === work.tradeId)
    const person = contractors.find((c) => c.id === work.contractorIds[0])?.name
    const name = (trade?.name ?? 'Unnamed work') + (work.step && ' – ' + work.step)
    return [{ work, unit, name, where: [unit.title, person].filter(Boolean).join(' · '), left: work.deadline ? daysLeft(work.deadline, today) : 0, status: dueStatus(work, today) }]
  })
  const sections = [
    ['Overdue', 'bad', list.filter((x) => x.status === 'late'), (x) => `${days(-x.left)} late`],
    ['Due within 3 days', 'amb', list.filter((x) => x.status === 'soon'), (x) => (x.left ? `in ${days(x.left)}` : 'today')],
    ['Problems', 'bad', list.filter((x) => x.work.postponed >= PROBLEM), (x) => `moved ${x.work.postponed}×`],
  ].filter(([, , items]) => items.length)
  return (
    <section className="view enter">
      {!sections.length && <p className="empty">Nothing urgent. No late, postponed or due-soon works.</p>}
      {sections.map(([title, style, items, note]) => (
        <section className="panel wk" key={title} aria-label={title}>
          <h3 className={'cap1 ' + style}>{title} <small>{items.length}</small></h3>
          {items.sort((a, b) => a.left - b.left).map((x) => (
            <button type="button" className="rr" key={x.work.id} onClick={() => onUnit(x.unit.id)}>
              <span className="nm"><span className="n" dir="auto">{x.name}</span><span className="sm" dir="auto">{x.where}</span></span>
              <span className={'tag ' + style}>{note(x)}</span>
            </button>
          ))}
        </section>
      ))}
      {sections.length > 0 && can.may('dates', projectId) && (
        <ConfirmButton className="lk" label="Reset all dates and problems" onConfirm={() => actions.clearDates(projectId, works[projectId])} />
      )}
    </section>
  )
}
