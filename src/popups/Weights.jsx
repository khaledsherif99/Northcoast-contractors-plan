import { useData, useRun } from '../data/contexts.js'
import { usedTrades, weightShares } from '../logic/progress.js'
import { SavedInput } from '../ui/fields.jsx'
import Popup from '../ui/Popup.jsx'

export default function Weights({ projectId, onClose }) {
  const { projects, trades, works, actions } = useData()
  const run = useRun()
  const list = usedTrades(trades[projectId], works[projectId])
  const shares = weightShares(list)
  return (
    <Popup title="Weights" subtitle={projects.find((p) => p.id === projectId).name} onClose={onClose}>
      <p className="hint">A bigger weight moves the percentage more. The numbers do not need to add up to 100.</p>
      {list.length > 0 && !list.some((t) => t.weight) && <p className="ban">Nothing counts towards progress.</p>}
      {list.length > 0 && <div className="blk">{list.map((t) => (
        <label className="prow wt" key={t.id}>
          <span dir="auto">{t.name}</span>
          <SavedInput type="number" min="0" step="any" inputMode="decimal" aria-label={t.name} value={t.weight} onSave={(v) => run(() => actions.setWeight(projectId, t, v))} />
          <output data-testid="share">{Math.round(shares.get(t.id) * 100)}%</output>
        </label>
      ))}</div>}
    </Popup>
  )
}
