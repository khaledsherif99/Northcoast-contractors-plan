import { useData, useToast } from '../data/contexts.js'
import { SavedInput } from '../ui/fields.jsx'
import Popup from '../ui/Popup.jsx'

function ProjectPeople({ project }) {
  const { roles, actions, useMembers } = useData()
  const list = (useMembers() ?? []).filter((m) => m.active && m.role !== 'admin')
  const chosen = project.people ?? []
  return (
    <fieldset className="blk tl">
      <legend className="sec">Who works on this project</legend>
      {list.map((m) => {
        const role = roles.find((r) => r.id === m.role)
        const everywhere = role?.rules.allProjects === true
        return (
          <label className="prow pick" key={m.id}>
            <input type="checkbox" aria-label={m.name} checked={everywhere || chosen.includes(m.id)} disabled={everywhere} onChange={() => actions.setOnProject(project, m, !chosen.includes(m.id))} />
            <span dir="auto">{m.name}</span><small>{role?.name ?? 'No role'}{everywhere && ' · sees every project'}</small>
          </label>
        )
      })}
      {!list.length && <p className="empty">Nobody to choose yet. Add them in People.</p>}
    </fieldset>
  )
}

export default function ProjectSettings({ projectId, onClose }) {
  const { projects, can, actions } = useData()
  const toast = useToast()
  const project = projects.find((p) => p.id === projectId)
  const field = (label, name, required) => (
    <label className="fl">
      <span>{label}</span>
      <SavedInput className="fi" maxLength={200} value={project[name]} onSave={(text) => {
        const value = text.trim()
        if (required && !value) return toast('This cannot be empty')
        actions.saveProject(project, { [name]: value })
      }} />
    </label>
  )
  return (
    <Popup title="Project settings" subtitle={project.name} onClose={onClose}>
      <div className="form">
        <section className="blk">
        <h3 className="sec">Details</h3>
        {field('Name', 'name', true)}
        {field('Description', 'description')}
        {field('What do you call one unit? (villa, building...)', 'unitWord', true)}
        </section>
        {can.admin && <ProjectPeople project={project} />}
        <p className="hint">Changes save by themselves.</p>
      </div>
    </Popup>
  )
}
