import { useState } from 'react'
import { useData } from '../data/contexts.js'
import { RULES, setRule } from '../logic/access.js'
import ConfirmButton from '../ui/ConfirmButton.jsx'
import Popup from '../ui/Popup.jsx'

const GROUPS = [['where', 'Where'], ['see', 'See'], ['do', 'Do']]
const people = (n) => `${n} ${n === 1 ? 'person' : 'people'}`

function NameForm({ label, value = '', button, busy, onSave, onCancel }) {
  const submit = (e) => {
    e.preventDefault()
    onSave(new FormData(e.target).get('name'))
  }
  return (
    <form className="addrow" onSubmit={submit}>
      <input name="name" dir="auto" aria-label={label} placeholder={label} maxLength={40} defaultValue={value} autoFocus autoComplete="off" />
      <button className="send" type="submit" disabled={busy}>{button}</button>
      <button className="ghost" type="button" onClick={onCancel}>Cancel</button>
    </form>
  )
}

/** What each role sees and does. One wrong tap could show private data, so changes wait for Save. */
export default function Access({ onClose }) {
  const { roles, actions, useMembers } = useData()
  const members = useMembers() ?? []
  const [chosen, setChosen] = useState(roles[1]?.id)
  const [edited, setEdited] = useState({}) // {rule: on}
  const [naming, setNaming] = useState(null) // 'add' | 'rename'
  const [leaving, setLeaving] = useState(null) // {go}: what to do after leaving the changes
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const role = roles.find((r) => r.id === chosen) ?? roles[0]
  const locked = role.id === 'admin'
  // compared with the role as it is now: another admin may have made the same change
  const changes = Object.fromEntries(Object.entries(role.id === chosen ? edited : {}).filter(([key, on]) => on !== (role.rules[key] === true)))
  const count = Object.keys(changes).length
  const rules = { ...role.rules, ...changes }

  const flip = (key) => {
    const next = setRule(rules, key, rules[key] !== true)
    // only what this tap changed: everything else stays as other admins save it
    const tapped = RULES.filter((r) => (next[r.key] === true) !== (rules[r.key] === true)).map((r) => [r.key, next[r.key]])
    setEdited({ ...changes, ...Object.fromEntries(tapped) })
    setError('')
  }
  const show = (id) => {
    setChosen(id)
    setEdited({})
    setNaming(null)
    setError('')
  }
  const ask = (go) => (count ? void setLeaving({ go }) : go())
  const run = async (change, done) => {
    setBusy(true)
    setError('')
    try {
      done(await change())
    } catch (e) {
      // our own messages say what is wrong; the rest is the connection
      setError(e.code || e.message === 'offline' ? 'Not saved. Check the connection and try again.' : e.message)
    }
    setBusy(false)
  }

  return (
    <Popup title="Roles and access" onClose={() => (count ? (setLeaving({ go: onClose }), false) : onClose())}>
      <div className="form">
        <div className="chips wrap" role="group" aria-label="Role">
          {roles.map((r) => (
            <button className="chip" type="button" key={r.id} aria-pressed={r === role} disabled={busy} onClick={() => r !== role && ask(() => show(r.id))}>{r.name}</button>
          ))}
          <button className="chip" type="button" disabled={busy} onClick={() => ask(() => (setEdited({}), setError(''), setNaming('add')))}>+ Add role</button>
        </div>
        {naming === 'add' && (
          <NameForm label="Name of the new role" button="Add" busy={busy} onCancel={() => setNaming(null)} onSave={(name) => run(() => actions.addRole(name), show)} />
        )}
        <div className="rhead">
          <h3 className="sec" dir="auto">{role.name} · {people(members.filter((m) => m.role === role.id).length)}</h3>
          {!locked && (
            <>
              <button className="lk" type="button" onClick={() => setNaming('rename')}>Rename</button>
              <ConfirmButton className="lk" label="Remove" confirmLabel={'Tap again to remove ' + role.name} onConfirm={() => run(() => actions.removeRole(role), () => show(roles[1].id))} />
            </>
          )}
        </div>
        {naming === 'rename' && (
          <NameForm key={role.id} label={'New name for ' + role.name} value={role.name} button="Save name" busy={busy} onCancel={() => setNaming(null)} onSave={(name) => run(() => actions.renameRole(role, name), () => setNaming(null))} />
        )}
        {locked && <p className="hint">Admins can see and do everything. This cannot be changed.</p>}
        {GROUPS.map(([group, title]) => (
          <fieldset className="blk tl" key={group}>
            <legend className="sec">{title}</legend>
            {RULES.filter((r) => r.group === group).map((r) => (
              <label className="prow sw form-switch" key={r.key}>
                <span>{r.text}{r.note && <small id={'note-' + r.key}>{r.note}</small>}</span>
                <input className="form-check-input" type="checkbox" role="switch" aria-label={r.text} aria-describedby={r.note && 'note-' + r.key}
                  checked={locked || rules[r.key] === true} disabled={locked || busy} onChange={() => flip(r.key)} />
              </label>
            ))}
          </fieldset>
        ))}
        <p className="hint">People, backups and this list are for admins only.</p>
        {(count > 0 || error) && (
          <div className="foot">
            {error && <p className="err" role="alert">{error}</p>}
            {count > 0 && (
              <div className="rhead">
                <span role="status">{count} change{count > 1 && 's'} not saved</span>
                <button className="ghost" type="button" disabled={busy} onClick={() => show(role.id)}>Undo</button>
                <button className="send" type="button" disabled={busy} onClick={() => run(() => actions.saveRules(role, changes), () => setEdited({}))}>Save changes</button>
              </div>
            )}
          </div>
        )}
      </div>
      {leaving && (
        <Popup title="Leave without saving?" onClose={() => setLeaving(null)}>
          <div className="form">
            <p>The changes to {role.name} are not saved yet.</p>
            <button className="big" type="button" onClick={() => setLeaving(null)}>Keep editing</button>
            <button className="ghost" type="button" onClick={() => { setLeaving(null); leaving.go() }}>Leave</button>
          </div>
        </Popup>
      )}
    </Popup>
  )
}
