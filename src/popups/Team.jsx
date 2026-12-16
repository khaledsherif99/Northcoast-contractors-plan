import { useData, useRun } from '../data/contexts.js'
import { AddRow } from '../ui/fields.jsx'
import Popup from '../ui/Popup.jsx'

export default function Team({ projectId, unit, onClose }) {
  const { actions, can } = useData()
  const run = useRun()
  const edit = can.may('details', projectId)
  return (
    <Popup title="Team · مدير المشروع / المشرف" subtitle={unit.title} onClose={onClose}>
      {[['Project manager', 'pm'], ['Supervisor', 'sup']].map(([label, field]) => (
        <div className="blk" key={field}>
          <h3 className="sec">{label}</h3>
          {unit[field].map((name) => (
            <div className="prow" key={name}>
              <span dir="auto">{name}</span>
              {edit && <button className="lk" type="button" aria-label={'Remove ' + name} onClick={() => actions.removeTeamName(projectId, unit, field, name)}>Remove ×</button>}
            </div>
          ))}
          {!unit[field].length && !edit && <p className="empty">Nobody yet</p>}
          {edit && <AddRow label={`Add a ${label} name`} placeholder={`Add a ${label} name`} onAdd={(name) => run(() => actions.addTeamName(projectId, unit, field, name))} />}
        </div>
      ))}
    </Popup>
  )
}
