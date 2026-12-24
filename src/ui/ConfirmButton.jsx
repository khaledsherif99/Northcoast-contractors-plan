import { useEffect, useRef, useState } from 'react'
import { CONFIRM_AFTER } from './confirmAfter.js'

export default function ConfirmButton({ label, confirmLabel = 'Tap again to confirm', onConfirm, className = 'chip' }) {
  const [armed, setArmed] = useState(false)
  const since = useRef(0)
  useEffect(() => {
    if (!armed) return
    const timer = setTimeout(() => setArmed(false), 3000)
    return () => clearTimeout(timer)
  }, [armed])
  const tap = () => {
    if (armed && Date.now() - since.current < CONFIRM_AFTER) return // the second half of a double tap
    since.current = Date.now()
    if (armed) onConfirm()
    setArmed(!armed)
  }
  return <button type="button" className={className + (armed ? ' armed' : '')} onClick={tap}>{armed ? confirmLabel : label}</button>
}
