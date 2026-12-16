import { useState } from 'react'
import { useData, useRun } from '../data/contexts.js'
import { STATUSES } from '../logic/invoices.js'
import ConfirmButton from '../ui/ConfirmButton.jsx'
import { SavedInput } from '../ui/fields.jsx'

function Invoice({ projectId, invoice, list, mayEdit }) {
  const { actions } = useData()
  const run = useRun()
  const [editing, setEditing] = useState(false)
  const { code, name, status } = invoice
  const save = (change) => run(() => actions.saveInvoice(projectId, invoice, change, list))
  return (
    <div className="inv" role="group" aria-label={code}>
      <div className="invt">
        <span className="who"><b dir="auto">{code}</b><span dir="auto">{name}</span></span>
        {mayEdit && <button className="lk" type="button" aria-expanded={editing} onClick={() => setEditing(!editing)}>{editing ? 'Close' : 'Edit'}</button>}
      </div>
      {mayEdit && (
        <div className="seg" role="group" aria-label={'Status of ' + code}>
          {STATUSES.map(([id, text]) => (
            <button type="button" key={id} aria-pressed={id === status} onClick={() => id !== status && save({ status: id })}>{text}</button>
          ))}
        </div>
      )}
      {editing && (
        <>
          <label className="fl"><span>Code</span><SavedInput aria-label={'Code of ' + code} maxLength={60} value={code} onSave={(v) => save({ code: v })} /></label>
          <label className="fl"><span>Name</span><SavedInput aria-label={'Name of ' + code} maxLength={200} value={name} onSave={(v) => save({ name: v })} /></label>
          <ConfirmButton className="lk" label="Remove" confirmLabel={'Tap again to remove ' + code} onConfirm={() => actions.removeInvoice(projectId, invoice)} />
        </>
      )}
    </div>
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
      <label className="fl"><span>Code</span><input name="code" dir="auto" maxLength={60} autoComplete="off" /></label>
      <label className="fl"><span>Name</span><input name="name" dir="auto" maxLength={200} autoComplete="off" /></label>
      <button className="send" type="submit">+ Add invoice</button>
    </form>
  )
}

export default function Invoices({ projectId }) {
  const { projects, can, useInvoices } = useData()
  const list = useInvoices(projectId)
  const mayEdit = can.may('invoices', projectId)
  return (
    <main className="invs">
      <div>
        <div className="sub" dir="auto">{projects.find((p) => p.id === projectId).name}</div>
        <h1>Invoices</h1>
      </div>
      {!list ? <p className="empty">Loading invoices…</p> : (
        <>
          {mayEdit && <NewInvoice projectId={projectId} list={list} />}
          <div className="invg">
            {STATUSES.map(([id, text]) => {
              const some = list.filter((i) => i.status === id)
              return (
                <section className="panel" aria-label={text} key={id}>
                  <h2 className={'cap1 ' + id}>{text} <small>{some.length}</small></h2>
                  {some.map((i) => <Invoice key={i.id} projectId={projectId} invoice={i} list={list} mayEdit={mayEdit} />)}
                  {!some.length && <p className="empty">None</p>}
                </section>
              )
            })}
          </div>
        </>
      )}
    </main>
  )
}
