import { useData, useRun } from '../data/contexts.js'
import { subsOf } from '../logic/progress.js'
import ConfirmButton from '../ui/ConfirmButton.jsx'
import { AddRow, SavedInput } from '../ui/fields.jsx'

export const Remove = ({ name, onConfirm }) => (
  <ConfirmButton className="rmv" label={<><span aria-hidden="true">Remove</span><span className="visually-hidden">Remove {name}</span></>} confirmLabel="Tap again" onConfirm={onConfirm} />
)

/** One name with everything that can be done to it. Without onMove it has no arrows. */
export function Line({ label, name, first, last, onRename, onMove, onRemove }) {
  return (
    <div className="addrow">
      <SavedInput aria-label={label} maxLength={100} value={name} onSave={onRename} />
      {onMove && <button className="mv" type="button" aria-label={`Move ${name} up`} disabled={first} onClick={() => onMove(-1)}>↑</button>}
      {onMove && <button className="mv" type="button" aria-label={`Move ${name} down`} disabled={last} onClick={() => onMove(1)}>↓</button>}
      <Remove name={name} onConfirm={onRemove} />
    </div>
  )
}

/** The steps and sub-steps of one work in one unit: add, rename, move and remove. */
export default function EditSteps({ projectId, unit, row }) {
  const { actions, can } = useData()
  const run = useRun()
  const p = projectId
  const maySteps = can.may('steps', p)
  const maySubs = can.may('subSteps', p)
  return (
    <>
      {row.hasSteps && row.steps.map((step, i) => {
        const subs = subsOf(step)
        return (
          <div className="eds" role="group" aria-label={'Edit ' + step.step} key={step.id}>
            {maySteps ? (
              <Line label="Step name" name={step.step} first={i === 0} last={i === row.steps.length - 1}
                onRename={(name) => run(() => actions.renameStep(p, step, name))} onMove={(by) => actions.moveStep(p, row, step, by)} onRemove={() => run(() => actions.removeStep(p, step))} />
            ) : <b dir="auto">{step.step}</b>}
            {maySubs && (
              <div className="subs">
                {subs.map((sub, j) => (
                  <Line key={sub.id} label={'Sub-step name in ' + step.step} name={sub.name} first={j === 0} last={j === subs.length - 1}
                    onRename={(name) => run(() => actions.renameSub(p, step, sub, name))} onMove={(by) => actions.moveSub(p, step, sub, by)} onRemove={() => actions.removeSub(p, step, sub)} />
                ))}
                <AddRow label={'New sub-step in ' + step.step} placeholder="New sub-step" onAdd={(name) => run(() => actions.addSubs(p, step, [name]))} />
              </div>
            )}
          </div>
        )
      })}
      {maySteps && <AddRow label={'New step in ' + row.name} placeholder="New step, e.g. First fix" onAdd={(name) => run(() => actions.addSteps(p, unit, row, [name]))} />}
      {!maySteps && !row.hasSteps && <p className="hint">Sub-steps go inside a step, and this work has none yet.</p>}
    </>
  )
}
