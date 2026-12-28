import { Fragment, useState } from 'react'
import { useData, useRun } from '../data/contexts.js'
import { checksOf, nextNumber, numbered, partsOf, VO_CHECKS } from '../logic/vo.js'
import AddBox from '../ui/AddBox.jsx'
import { AddedOn, Check, CheckGroup, TableBox } from '../ui/CheckTable.jsx'
import ConfirmButton from '../ui/ConfirmButton.jsx'
import { useDraft } from '../ui/fields.jsx'
import { navigate } from '../ui/history.js'
import ProjectTabs from '../ui/ProjectTabs.jsx'

const short = (text) => (text.length > 40 ? text.slice(0, 40) + '…' : text)

/** A longer text, saved when the field is left or closed. */
function VoText({ vo, onSave }) {
  const { shown, setDraft, commit } = useDraft(vo.text, onSave)
  return <textarea className="q" dir="auto" rows={3} maxLength={1000} aria-label={'Text of ' + short(vo.text)} value={shown} onChange={(e) => setDraft(e.target.value)} onBlur={commit} />
}

function Row({ projectId, vo, mayEdit, editing, onEdit }) {
  const { actions } = useData()
  const run = useRun()
  const done = checksOf(vo)
  const name = `VO ${vo.no}`
  return (
    <Fragment>
      <tr aria-label={name}>
        <th scope="row" className="vot"><span className="von">{vo.no}</span><span dir="auto">{vo.text}</span></th>
        {VO_CHECKS.map((check) => {
          const [id, text, parts] = check
          const shared = { text, label: `${text} for ${name}`, may: mayEdit }
          const save = (key, v) => run(() => actions.setVoCheck(projectId, vo, key, v))
          if (!parts) return <Check {...shared} key={id} checked={done[id]} day={vo[id + 'On']} onChange={(v) => save(id, v)} />
          const ticked = partsOf(vo, check)
          return <CheckGroup {...shared} key={id} done={done[id]} parts={parts.map(([part, box]) => ({ id: part, name: box, checked: ticked[part], day: vo[part + 'On'] }))} onChange={save} />
        })}
        <AddedOn day={vo.addedOn} />
        {mayEdit && <td className="tbe"><button className="lk" type="button" aria-expanded={editing} aria-label={(editing ? 'Close ' : 'Edit ') + name} onClick={onEdit}>{editing ? 'Close' : 'Edit'}</button></td>}
      </tr>
      {editing && (
        <tr className="edr">
          <td colSpan={VO_CHECKS.length + 3}>
            <div className="vonew">
              <label className="fl"><span>Text</span><VoText vo={vo} onSave={(text) => run(() => actions.saveVoText(projectId, vo, text))} /></label>
              <ConfirmButton className="lk" label="Remove" confirmLabel={'Tap again to remove ' + name} onConfirm={() => actions.removeVo(projectId, vo)} />
            </div>
          </td>
        </tr>
      )}
    </Fragment>
  )
}

function NewVo({ projectId, no }) {
  const { actions } = useData()
  const run = useRun()
  const submit = (e) => {
    e.preventDefault()
    const form = e.target
    if (!run(() => actions.addVo(projectId, form.elements.text.value, no))) return
    form.reset()
    form.elements.text.focus()
  }
  return (
    <form className="panel vonew" onSubmit={submit}>
      <label className="fl"><span>Text</span><textarea data-unsent className="q" name="text" dir="auto" rows={2} maxLength={1000} /></label>
      <button className="send" type="submit">+ Add VO</button>
    </form>
  )
}

export default function Vo({ projectId }) {
  const { projects, can, useVo } = useData()
  const stored = useVo(projectId)
  const list = stored && numbered(stored)
  const mayEdit = can.may('vo', projectId)
  const [editing, setEditing] = useState(null)
  return (
    <main className="invs">
      <div>
        <div className="sub" dir="auto">{projects.find((p) => p.id === projectId).name}</div>
        <h1>VO</h1>
      </div>
      <ProjectTabs projects={projects.filter((p) => can.may('seeVo', p.id))} id={projectId} onGo={(id) => navigate(id, 'vo')} />
      <div className="sld">
      {!list ? <p className="empty">Loading VO…</p> : (
        <>
          {mayEdit && <AddBox label="+ New VO"><NewVo projectId={projectId} no={nextNumber(list)} /></AddBox>}
          {!list.length ? <p className="empty">No VO yet.</p> : (
            <TableBox label="VO list">
              <thead>
                <tr>
                  <th scope="col">Text</th>
                  {VO_CHECKS.map(([id, text]) => <th scope="col" className="tbc" key={id}>{text}</th>)}
                  <th scope="col">Added</th>
                  {mayEdit && <th scope="col"><span className="visually-hidden">Edit</span></th>}
                </tr>
              </thead>
              <tbody>
                {list.map((v) => (
                  <Row key={v.id} projectId={projectId} vo={v} mayEdit={mayEdit}
                    editing={editing === v.id} onEdit={() => setEditing(editing === v.id ? null : v.id)} />
                ))}
              </tbody>
            </TableBox>
          )}
        </>
      )}
      </div>
    </main>
  )
}
