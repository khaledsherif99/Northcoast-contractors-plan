/** One box of a checklist table, with the day it was ticked if there is one. Who may not change it sees it, greyed. */
export function Check({ label, text, checked, may, onChange, day }) {
  return (
    <td className="tbc">
      <label className="tbck">
        <input type="checkbox" className="form-check-input" aria-label={label} checked={checked} disabled={!may} onChange={(e) => onChange(e.target.checked)} />
        <span className="tbn">{text}</span>
        {checked && day && <span className="tbd">{day}</span>}
      </label>
    </td>
  )
}

/** The day an entry was added, read only; older entries have none. */
export const AddedOn = ({ day }) => <td className={'tbd add' + (day ? '' : ' none')}>{day ?? '—'}</td>

/** A table on a computer; on a phone every row is a card (theme.css). */
export const TableBox = ({ label, children }) => (
  <div className="tblw" role="region" aria-label={label} tabIndex={0}>
    <table className="tbl">{children}</table>
  </div>
)
