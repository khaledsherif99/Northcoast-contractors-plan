import { useState } from 'react'
import { createAccount } from '../data/accounts.js'
import { EMAIL } from '../data/actions.js'
import { useData, useToast } from '../data/contexts.js'
import ConfirmButton from '../ui/ConfirmButton.jsx'
import { GmailField } from '../ui/fields.jsx'
import Popup from '../ui/Popup.jsx'

const WHY = {
  'auth/email-already-in-use': 'This email already has an account. Delete it in Firebase (Authentication → Users), then try again.',
  'auth/network-request-failed': 'No connection. Try again when you are online.',
  'auth/too-many-requests': 'Too many tries. Wait a few minutes.',
  'auth/weak-password': 'Use a stronger password.',
  'auth/invalid-email': 'Check the email address.',
}
const PasswordField = ({ label }) => (
  <label className="fl"><span>{label}</span><input className="fi" name="password" type="text" autoCapitalize="none" autoComplete="off" spellCheck="false" /></label>
)

/** Runs `save(uid)` once the account exists. `error` holds the text to show. */
function useAccount() {
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const create = async (email, password, save) => {
    if (password.length < 6) return setError('Use a password of at least 6 characters.')
    setError('')
    setBusy(true)
    try {
      save(await createAccount(email, password))
    } catch (e) {
      setError(WHY[e.code] ?? 'The account was not created. Try again.')
    }
    setBusy(false)
  }
  return { error, setError, busy, create }
}

function NewPassword({ person, onClose, onDone }) {
  const { actions } = useData()
  const { error, busy, create } = useAccount()
  const submit = (e) => {
    e.preventDefault()
    const password = new FormData(e.target).get('password').trim()
    create(person.id, password, (uid) => {
      actions.updateMember(person, { uid })
      onDone(password)
      onClose()
    })
  }
  return (
    <Popup title="New password" subtitle={person.name} onClose={onClose}>
      <form className="form" onSubmit={submit} noValidate>
        <p>1. In the Firebase console, open Authentication → Users and delete {person.id}.</p>
        <p>2. Type a new password here. Their role, projects and comments stay as they are.</p>
        <PasswordField label={'New password for ' + person.name} />
        <p className="err" role="alert">{error}</p>
        <button className="big" type="submit" disabled={busy}>Save new password</button>
      </form>
    </Popup>
  )
}

/** The login itself can only be deleted in the Firebase console; without its entry here it opens nothing. */
function RemovePerson({ person, roleName, onClose }) {
  const { actions } = useData()
  const toast = useToast()
  const [withRole, setWithRole] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const remove = async () => {
    setError('')
    setBusy(true)
    try {
      await actions.removePerson(person, !!roleName && withRole)
      toast(`Removed ${person.name}`)
      onClose()
    } catch {
      setBusy(false)
      setError('Nobody was removed. Check the connection and try again.')
    }
  }
  return (
    <Popup title="Remove person" subtitle={person.name} onClose={busy ? () => false : onClose}>
      <div className="form">
        <p>{person.name} can no longer open the app and leaves every project. Their comments and history stay. This cannot be undone.</p>
        {roleName && <label className="prow pick"><input type="checkbox" checked={withRole} disabled={busy} onChange={(e) => setWithRole(e.target.checked)} />Also remove the role {roleName}. Nobody else has it.</label>}
        <p className="hint">To use {person.id} again later, first delete it in the Firebase console, under Authentication → Users.</p>
        <p className="err" role="alert">{error}</p>
        {busy ? <p role="status">Removing…</p> : <ConfirmButton className="big danger" label={'Remove ' + person.name} confirmLabel={'Tap again to remove ' + person.name} onConfirm={remove} />}
      </div>
    </Popup>
  )
}

export default function People({ onClose }) {
  const { member, roles, actions, useMembers, useGmails } = useData()
  const gmails = useGmails()
  const nameOf = (id) => roles.find((r) => r.id === id)?.name
  const options = roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)
  const list = useMembers()
  const { error, setError, busy, create } = useAccount()
  const [ready, setReady] = useState(null) // {name, id, password}: to pass on to the person
  const [renewing, setRenewing] = useState(null)
  const [removing, setRemoving] = useState(null)
  const [change, setChange] = useState(null) // {id, role}: chosen, not confirmed yet
  const add = (e) => {
    e.preventDefault()
    const form = e.target
    const fields = new FormData(form)
    const id = fields.get('email').trim().toLowerCase()
    const name = fields.get('name').trim()
    const password = fields.get('password').trim()
    setReady(null)
    if (!name) return setError('Enter a name.')
    if (!EMAIL.test(id)) return setError('Check the email address.')
    if (!list || list.some((m) => m.id === id)) return setError('This email is already on the list.')
    create(id, password, (uid) => {
      actions.addMember({ id, uid, name, role: fields.get('role'), active: true })
      setReady({ name, id, password })
      form.reset()
    })
  }
  return (
    <Popup title="People" onClose={onClose}>
      <section className="blk">
      <h3 className="sec">Who can use the app</h3>
      {list?.map((m) => {
        const self = m.id === member.id
        return (
          <details className={'person' + (m.active ? '' : ' off')} role="group" aria-label={m.name} key={m.id}>
            <summary><b dir="auto">{m.name}</b><small>{nameOf(m.role) ?? 'No role'}{!m.active && ' · switched off'}{self && ' · you'}</small></summary>
            <div className="urow">
            <small className="who">{m.id}</small>
            <select aria-label={'Role of ' + m.name} value={change?.id === m.id ? change.role : nameOf(m.role) ? m.role : ''} disabled={self}
              onChange={(e) => setChange(e.target.value === m.role ? null : { id: m.id, role: e.target.value })}>{!nameOf(m.role) && <option value="" disabled>No role</option>}{options}</select>
            {change?.id === m.id && (
              <>
                <button className="send" type="button" onClick={() => { actions.updateMember(m, { role: change.role }); setChange(null) }}>Make {m.name} {nameOf(change.role)}</button>
                <button className="lk" type="button" onClick={() => setChange(null)}>Cancel</button>
              </>
            )}
            {!self && <button className="lk" type="button" onClick={() => setRenewing(m)}>New password</button>}
            {!self && (m.active
              ? <ConfirmButton className="lk" label="Switch off" confirmLabel="Tap again to switch off" onConfirm={() => actions.updateMember(m, { active: false })} />
              : <button className="lk" type="button" onClick={() => actions.updateMember(m, { active: true })}>Switch on</button>)}
            {!self && <button className="lk" type="button" onClick={() => setRemoving(m)}>Remove person</button>}
            <GmailField kind="person" person={m} value={gmails[m.id]} />
            </div>
          </details>
        )
      })}
      </section>
      {ready && <p className="ban" role="status">Give {ready.name} this email and password: {ready.id} · {ready.password}</p>}
      <details className="blk">
      <summary>Add a person</summary>
      <form className="form" onSubmit={add} noValidate>
        <p className="hint">Choose an email and password and give them to the person. The email does not have to be a real one. Pick their projects in Project settings.</p>
        <label className="fl"><span>Name</span><input className="fi" name="name" dir="auto" maxLength={60} /></label>
        <label className="fl"><span>Email</span><input className="fi" name="email" type="text" inputMode="email" autoCapitalize="none" autoComplete="off" /></label>
        <PasswordField label="Password" />
        <label className="fl"><span>Role</span><select className="fi" name="role" defaultValue={nameOf('supervisor') ? 'supervisor' : roles.at(-1).id}>{options}</select></label>
        <p className="err" role="alert">{error}</p>
        <button className="big" type="submit" disabled={busy}>+ Add person</button>
      </form>
      </details>
      {removing && <RemovePerson person={removing} onClose={() => setRemoving(null)}
        roleName={removing.role !== 'admin' && !list.some((m) => m.role === removing.role && m.id !== removing.id) ? nameOf(removing.role) : undefined} />}
      {renewing && <NewPassword person={renewing} onClose={() => setRenewing(null)} onDone={(password) => setReady({ ...renewing, password })} />}
    </Popup>
  )
}
