import { useData } from '../data/contexts.js'
import { todayIso } from '../logic/dates.js'
import { listWorks } from '../logic/followUp.js'
import { isProblem } from '../logic/progress.js'
import { DatesBack, useClearDates } from '../ui/clearDates.jsx'
import ConfirmButton from '../ui/ConfirmButton.jsx'
import { days } from '../ui/Tags.jsx'
import WorkSection from '../ui/WorkSection.jsx'

export default function WeekView({ projectId, onUnit }) {
  const { works, trades, units, contractors, can } = useData()
  const clearDates = useClearDates(projectId)
  const today = todayIso()
  const list = listWorks(projectId, { works, trades, units, contractors }, today)
  const sections = [
    ['Overdue', 'bad', list.filter((x) => x.status === 'late'), (x) => `${days(-x.left)} late`],
    ['Due within 3 days', 'amb', list.filter((x) => x.status === 'soon'), (x) => (x.left ? `in ${days(x.left)}` : 'today')],
    ['Problems', 'bad', list.filter((x) => isProblem(x.work)), (x) => `moved ${x.work.postponed}×`],
  ].filter(([, , items]) => items.length)
  sections.forEach(([, , items]) => items.sort((a, b) => a.left - b.left))
  return (
    <section className="view enter">
      {!sections.length && <p className="empty">Nothing urgent. No late, postponed or due-soon works.</p>}
      {sections.map(([title, style, items, note]) => <WorkSection key={title} title={title} style={style} items={items} note={note} onUnit={onUnit} />)}
      {sections.length > 0 && can.may('dates', projectId) && (
        <ConfirmButton className="lk" label="Reset all dates and problems" onConfirm={() => clearDates(works[projectId])} />
      )}
      {can.may('dates', projectId) && <DatesBack projectId={projectId} />}
    </section>
  )
}
