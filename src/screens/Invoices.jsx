import { Fragment, useState } from 'react'
import { useData, useRun } from '../data/contexts.js'
import { HEAD_OFFICE, STAGES, stagesOf } from '../logic/invoices.js'
import AddBox from '../ui/AddBox.jsx'
import { AddedOn, Check, TableBox } from '../ui/CheckTable.jsx'
import ConfirmButton from '../ui/ConfirmButton.jsx'
import { navigate } from '../ui/history.js'
import ProjectTabs from '../ui/ProjectTabs.jsx'
import { SavedInput } from '../ui/fields.jsx'

function Invoice({ projectId, invoice, list, mayEdit, editing, onEdit }) {
  const { actions } = useData()
  const run = useRun()
  const { code, name } = invoice
  const done = stagesOf(invoice)
  const save = (change) => run(() => actions.saveInvoice(projectId, invoice, change, list))
  const tick = (stage, value) => run(() => actions.setInvoiceStage(projectId, invoice, stage, value))
  return (
    <Fragment>
      <tr aria-label={code}>
        <th scope="row"><span className="tbct"><b dir="auto">{code}</b><span dir="auto">{name}</span></span></th>
        {STAGES.map(([id, text]) => (
          <Check key={id} text={text} label={`${text} for ${code}`} checked={done[id]} day={invoice[id + 'On']} may={mayEdit} onChange={(v) => tick(id, v)} />
        ))}
        <AddedOn day={invoice.addedOn} />
        {mayEdit && <td className="tbe"><button className="lk" type="button" aria-expanded={editing} aria-label={(editing ? 'Close ' : 'Edit ') + code} onClick={onEdit}>{editing ? 'Close' : 'Edit'}</button></td>}
      </tr>
      {editing && (
        <tr className="edr">
          <td colSpan={STAGES.length + 3}>
            <div className="invnew">
              <label className="fl"><span>Code</span><SavedInput aria-label={'Code of ' + code} maxLength={60} value={code} onSave={(v) => save({ code: v })} /></label>
              <label className="fl"><span>Name</span><SavedInput aria-label={'Name of ' + code} maxLength={200} value={name} onSave={(v) => save({ name: v })} /></label>
              <ConfirmButton className="lk" label="Remove" confirmLabel={'Tap again to remove ' + code} onConfirm={() => actions.removeInvoice(projectId, invoice)} />
            </div>
          </td>
        </tr>
      )}
    </Fragment>
  )
}

function NewInvoice({ projectId, list }) {
  const { actions } = useData()
  const run = useRun()
  const submit = (e) => {
    e.preventDefault()
    const form = e.target
    if (!run(() => actions.addInvoice(projectId, Object.fromEntries(new FormData(form)), list))) return
    form.reset()
    form.elements.code.focus()
  }
  return (
    <form className="panel invnew" onSubmit={submit}>
      <label className="fl"><span>Code</span><input data-unsent name="code" dir="auto" maxLength={60} autoComplete="off" /></label>
      <label className="fl"><span>Name</span><input data-unsent name="name" dir="auto" maxLength={200} autoComplete="off" /></label>
      <button className="send" type="submit">+ Add invoice</button>
    </form>
  )
}

export default function Invoices({ projectId }) {
  const { projects, can, useInvoices } = useData()
  const list = useInvoices(projectId)
  const mayEdit = can.may('invoices', projectId)
  const [editing, setEditing] = useState(null)
  return (
    <main className="invs">
      <div>
        <div className="sub" dir="auto">{projects.find((p) => p.id === projectId).name}</div>
        <h1>Invoices</h1>
      </div>
      <ProjectTabs projects={projects.filter((p) => can.may('seeInvoices', p.id))} id={projectId} onGo={(id) => navigate(id, 'invoices')} />
      <div className="sld">
      {!list ? <p className="empty">Loading invoices…</p> : (
        <>
          {mayEdit && <AddBox label="+ New invoice"><NewInvoice projectId={projectId} list={list} /></AddBox>}
          {!list.length ? <p className="empty">No invoices yet.</p> : (
            <TableBox label="Invoices">
              <thead>
                <tr>
                  <th scope="col">{HEAD_OFFICE}</th>
                  {STAGES.map(([id, text]) => <th scope="col" className="tbc" key={id}>{text}</th>)}
                  <th scope="col">Added</th>
                  {mayEdit && <th scope="col"><span className="visually-hidden">Edit</span></th>}
                </tr>
              </thead>
              <tbody>
                {list.map((i) => (
                  <Invoice key={i.id} projectId={projectId} invoice={i} list={list} mayEdit={mayEdit}
                    editing={editing === i.id} onEdit={() => setEditing(editing === i.id ? null : i.id)} />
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
