/** One box of a checklist table. Who may not change it sees it, greyed. */
export function Check({ label, checked, may, onChange, children }) {
  return (
    <td className="tbc">
      <label className="tbck">
        {children}
        <input type="checkbox" className="form-check-input" aria-label={label} checked={checked} disabled={!may} onChange={(e) => onChange(e.target.checked)} />
      </label>
    </td>
  )
}

/** The day an entry was added, read only; older entries have none. */
export const AddedOn = ({ day }) => <td className="tbd">{day ?? '—'}</td>

/** Scrolls sideways on a phone; the first column stays in place. */
export const TableBox = ({ label, children }) => (
  <div className="tblw" role="region" aria-label={label} tabIndex={0}>
    <table className="tbl">{children}</table>
  </div>
)
