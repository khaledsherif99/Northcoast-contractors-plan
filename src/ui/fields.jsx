import { useEffect, useId, useRef, useState } from 'react'
import { useData, useRun, useToast } from '../data/contexts.js'
import { alive } from '../logic/contractors.js'

/** Keeps what is being typed until it is saved, so live updates never overwrite it. Closing the popup also saves. */
export function useDraft(value, save) {
  const [draft, setDraft] = useState(null)
  const latest = useRef({})
  latest.current = { value, save, draft }
  const commit = () => {
    const { value, save, draft } = latest.current
    latest.current.draft = null
    setDraft(null)
    if (draft !== null && draft !== value) save(draft)
  }
  useEffect(() => () => commit(), []) // eslint-disable-line react-hooks/exhaustive-deps
  return { shown: draft ?? value, setDraft, commit }
}

export function SavedInput({ value, onSave, ...rest }) {
  const { shown, setDraft, commit } = useDraft(String(value), onSave)
  return <input dir="auto" {...rest} value={shown} onChange={(e) => setDraft(e.target.value)} onBlur={commit} onKeyDown={(e) => e.key === 'Enter' && commit()} />
}

const LAST = '2099-12-31'
const realDate = (text) => /^\d{4}-\d\d-\d\d$/.test(text) && text >= '2000-01-01' && text <= LAST

/** onSave receives YYYY-MM-DD or null, once the field is left: pickers pass over other dates on the way, and a later one would count as postponed. */
export function DateInput({ label, value, onSave }) {
  const id = useId()
  const toast = useToast()
  const { shown, setDraft, commit } = useDraft(value ?? '', (text) => (text === '' || realDate(text) ? onSave(text || null) : toast('Not saved: check the year of this date')))
  const leave = (e) => (e.target.validity.badInput ? setDraft(null) : commit())
  return (
    <label className="fl" htmlFor={id}>
      <span>{label}</span>
      <input id={id} type="date" max={LAST} value={shown} onChange={(e) => setDraft(e.target.value)} onBlur={leave} />
    </label>
  )
}

/** One line of text and a button. Keeps the text when onAdd returns false.
 * draft: a name to keep unsent text under, so that closing the popup does not lose it. */
export function AddRow({ label, placeholder, button = '+ Add', onAdd, maxLength = 100, draft }) {
  const [text, setState] = useState(() => (draft && sessionStorage.getItem('np_draft/' + draft)) || '')
  const setText = (value) => {
    setState(value)
    if (draft) sessionStorage.setItem('np_draft/' + draft, value)
  }
  const add = () => text.trim() && onAdd(text.trim()) !== false && setText('')
  return (
    <div className="addrow">
      <input data-unsent={draft ? undefined : true} dir="auto" aria-label={label} placeholder={placeholder} maxLength={maxLength} value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && add()} />
      <button className="send" type="button" onClick={add}>{button}</button>
    </div>
  )
}

const same = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase()

/** Type to search, then pick. A new name is added only on purpose: half a search must not become a contractor. */
export function ContractorInput({ ids, contractors, onChange, onNew }) {
  const id = useId()
  const [text, setText] = useState('')
  const [open, setOpen] = useState(false)
  const [at, setAt] = useState(-1) // the option chosen with the arrow keys
  const people = ids.map((c) => contractors.find((x) => x.id === c)).filter(Boolean)
  const find = text.trim()
  const options = alive(contractors).filter((c) => !ids.includes(c.id) && c.name.toLowerCase().includes(find.toLowerCase())).map((c) => ({ id: c.id, text: c.name }))
  const known = alive(contractors).find((c) => same(c.name, find))
  if (find && !known) options.push({ id: null, text: `+ Add “${find}” as a new contractor` })
  const shown = open && options.length > 0
  const reset = () => {
    setText('')
    setAt(-1)
    setOpen(false)
  }
  const pick = (chosen) => {
    const added = chosen ?? onNew(find)
    if (added && !ids.includes(added)) onChange([...ids, added])
    reset()
  }
  const leave = () => {
    setOpen(false)
    setAt(-1)
    if (known) pick(known.id)
  }
  const key = (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      setOpen(true)
      const next = at + (e.key === 'ArrowDown' ? 1 : -1)
      setAt(next < 0 ? options.length - 1 : next % options.length || 0)
    } else if (e.key === 'Enter') {
      if (shown && options[at]) pick(options[at].id)
      else if (known || options.length === 1) find && pick(known?.id ?? options[0].id)
      else if (find) setAt(0) // some names match: show the first instead of guessing
    } else if (e.key === 'Escape' && shown) {
      e.stopPropagation() // closes the list, not the popup
      setOpen(false)
    }
  }
  return (
    <div className="fl">
      <label htmlFor={id}>Contractor</label>
      {people.length > 0 && (
        <div className="ulist">
          {people.map((c) => (
            <span className="chip" key={c.id}>
              <bdi>{c.name}</bdi>
              <button className="lk" type="button" aria-label={'Remove ' + c.name} onClick={() => onChange(ids.filter((x) => x !== c.id))}>×</button>
            </span>
          ))}
        </div>
      )}
      <div className="cbx">
        <input id={id} dir="auto" role="combobox" aria-expanded={shown} aria-controls={id + 'l'} aria-autocomplete="list" aria-activedescendant={shown && options[at] ? id + at : undefined}
          autoComplete="off" maxLength={100} placeholder={people.length ? 'Add another' : 'Search or type a name'} value={text}
          onFocus={() => setOpen(true)} onClick={() => setOpen(true)} onBlur={leave} onKeyDown={key}
          onChange={(e) => { setText(e.target.value); setAt(-1); setOpen(true) }} />
        {shown && (
          <ul className="opts" id={id + 'l'} role="listbox" aria-label="Contractors" onMouseDown={(e) => e.preventDefault()}>
            {options.map((o, i) => (
              <li key={o.id ?? 'new'} id={id + i} role="option" aria-selected={i === at} className={o.id ? '' : 'new'} dir="auto"
                ref={i === at ? (el) => el?.scrollIntoView?.({ block: 'nearest' }) : undefined} onClick={() => pick(o.id)}>{o.text}</li>
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}

/** Where a person's calendar goes; admins only. */
export function GmailField({ kind, person, value = '' }) {
  const { actions } = useData()
  const run = useRun()
  return (
    <label className="fl gm">
      <span>Gmail for the calendar</span>
      <SavedInput dir="ltr" type="text" inputMode="email" autoCapitalize="none" autoComplete="off" spellCheck="false" maxLength={254}
        aria-label={`Gmail for ${person.name}’s calendar`} value={value} onSave={(text) => run(() => actions.setGmail(kind, person, text))} />
    </label>
  )
}
