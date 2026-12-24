import { useState } from 'react'

/** The form for a new entry. On a phone it stays behind one button, so the list comes first. */
export default function AddBox({ label, children }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button className="send addb" type="button" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? 'Close' : label}</button>
      <div className={'addf' + (open ? ' on' : '')}>{children}</div>
    </>
  )
}
