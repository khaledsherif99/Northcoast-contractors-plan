import { useData } from '../data/contexts.js'
import { todayIso } from '../logic/dates.js'
import { listWorks } from '../logic/followUp.js'
import { isProblem } from '../logic/progress.js'
import { DatesBack, useClearDates } from '../ui/clearDates.jsx'
import ConfirmButton from '../ui/ConfirmButton.jsx'
import { days } from '../ui/Tags.jsx'

export default function WeekView({ projectId, onUnit }) {
  const { works, trades, units, contractors, can } = useData()
  const clearDates = useClearDates(projectId)
  const today = todayIso()
  const list = listWorks(projectId, { works, trades, units, contractors }, today)
  const urgent = [
    ['Overdue', 'bad', list.filter((x) => x.status === 'late'), (x) => `${days(-x.left)} late`],
    ['Due within 3 days', 'amb', list.filter((x) => x.status === 'soon'), (x) => (x.left ? `in ${days(x.left)}` : 'today')],
    ['Problems', 'bad', list.filter((x) => isProblem(x.work)), (x) => `moved ${x.work.postponed}×`],
  ].filter(([, , items]) => items.length)
  urgent.forEach(([, , items]) => items.sort((a, b) => a.left - b.left))
  // finished works: nothing about them is late, so they come by entrance
  const waiting = list.filter((x) => x.missing.length).sort((a, b) => a.unit.label.localeCompare(b.unit.label, undefined, { numeric: true }) || a.name.localeCompare(b.name))
  // after what is late, not under the long list of what is due
  const sections = [...urgent]
  if (waiting.length) sections.splice(urgent[0]?.[0] === 'Overdue' ? 1 : 0, 0, ['IR required', 'amb', waiting, (x) => x.missing.join(' and ')])
  return (
    <section className="view enter">
      {!sections.length && <p className="empty">Nothing urgent. No late, postponed or due-soon works.</p>}
      {sections.map(([title, style, items, note]) => (
        <section className="panel wk" key={title} aria-label={title}>
          <h3 className={'cap1 ' + style}>{title} <small>{items.length}</small></h3>
          {items.map((x) => (
            <button type="button" className="rr" key={x.work.id} onClick={() => onUnit(x.unit.id)}>
              <span className="nm"><span className="n" dir="auto">{x.name}</span><span className="sm" dir="auto">{x.where}</span></span>
              <span className={'tag ' + style}>{note(x)}</span>
            </button>
          ))}
        </section>
      ))}
      {urgent.length > 0 && can.may('dates', projectId) && (
        <ConfirmButton className="lk" label="Reset all dates and problems" onConfirm={() => clearDates(works[projectId])} />
      )}
      {can.may('dates', projectId) && <DatesBack projectId={projectId} />}
    </section>
  )
}
