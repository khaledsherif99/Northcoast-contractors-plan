import { useData, useRun } from '../data/contexts.js'
import ConfirmButton from '../ui/ConfirmButton.jsx'
import { SavedInput } from '../ui/fields.jsx'

export const Remove = ({ name, onConfirm }) => (
  <ConfirmButton className="rmv" label={<><span aria-hidden="true">Remove</span><span className="visually-hidden">Remove {name}</span></>} confirmLabel="Tap again" onConfirm={onConfirm} />
)

export default function EditStep({ projectId, work }) {
  const { actions } = useData()
  const run = useRun()
  return (
    <div className="addrow">
      <SavedInput aria-label="Step name" maxLength={100} value={work.step} onSave={(name) => run(() => actions.renameStep(projectId, work, name))} />
      <Remove name={work.step} onConfirm={() => actions.removeStep(projectId, work)} />
    </div>
  )
}
