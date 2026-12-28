import { dayFirst } from '../logic/dates.js'

/** One box of a checklist table, with the day it was ticked if there is one. Who may not change it sees it, greyed. */
export function Check({ label, text, checked, may, onChange, day }) {
  return (
    <td className="tbc">
      <label className="tbck">
        <input type="checkbox" className="form-check-input" aria-label={label} checked={checked} disabled={!may} onChange={(e) => onChange(e.target.checked)} />
        <span className="tbn">{text}</span>
        {checked && day && <span className="tbd">{dayFirst(day)}</span>}
      </label>
    </td>
  )
}

/** One check that is done by the boxes under it: [{id, name, checked, day}]. */
export function CheckGroup({ label, text, done, parts, may, onChange }) {
  return (
    <td className="tbc">
      <div className={'tbg' + (done ? ' on' : '')} role="group" aria-label={label}>
        <span className="tbn">{text}</span>
        <span className={'tag' + (done ? ' ok' : '')}>{done ? 'Done' : `${parts.filter((x) => x.checked).length} of ${parts.length}`}</span>
        {parts.map(({ id, name, checked, day }) => (
          <label className="tbs" key={id}>
            <input type="checkbox" className="form-check-input" checked={checked} disabled={!may} onChange={(e) => onChange(id, e.target.checked)} />
            <span>{name}{checked && day && <span className="tbd">{dayFirst(day)}</span>}</span>
          </label>
        ))}
      </div>
    </td>
  )
}

/** The day an entry was added, read only; older entries have none. */
export const AddedOn = ({ day }) => <td className={'tbd add' + (day ? '' : ' none')}>{day ? dayFirst(day) : '—'}</td>

/** A table on a computer; on a phone every row is a card (theme.css). */
export const TableBox = ({ label, children }) => (
  <div className="tblw" role="region" aria-label={label} tabIndex={0}>
    <table className="tbl">{children}</table>
  </div>
)
