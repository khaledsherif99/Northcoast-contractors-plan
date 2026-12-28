import { useData } from '../data/contexts.js'
import { todayIso } from '../logic/dates.js'
import { listWorks } from '../logic/followUp.js'
import WorkSection from '../ui/WorkSection.jsx'

/** The finished works that still need their IR, by unit. */
export default function IrView({ projectId, onUnit }) {
  const { works, trades, units, contractors } = useData()
  const waiting = listWorks(projectId, { works, trades, units, contractors }, todayIso())
    .filter((x) => x.missing.length)
    .sort((a, b) => a.unit.label.localeCompare(b.unit.label, undefined, { numeric: true }) || a.name.localeCompare(b.name))
  return (
    <section className="view enter">
      {waiting.length
        ? <WorkSection title="IR required" style="amb" items={waiting} note={(x) => x.missing.join(' and ')} onUnit={onUnit} />
        : <p className="empty">No finished work is waiting for its IR.</p>}
    </section>
  )
}
