import { useCallback, useRef, useState } from 'react'
import { ToastContext } from '../data/contexts.js'

const SHOW_MS = 4000
const mustSee = (text) => text.startsWith('Not saved') // often arrives with the phone in a pocket

export default function Toasts({ children }) {
  const [list, setList] = useState([])
  const next = useRef(0)
  // an action or a lost change keeps the message open until it is used or dismissed
  const toast = useCallback((text, action) => {
    const id = next.current++
    const close = () => setList((l) => l.filter((t) => t.id !== id))
    setList((l) => [...l, { id, text, action, close }])
    if (!action && !mustSee(text)) setTimeout(close, SHOW_MS)
  }, [])
  return (
    <ToastContext value={toast}>
      {children}
      <div className="tsts" role="status">
        {list.map((t) => (
          <div className="tst" key={t.id}>
            {t.text}
            {t.action && <button type="button" onClick={() => { t.close(); t.action.run() }}>{t.action.label}</button>}
            <button type="button" aria-label="Dismiss" onClick={t.close}>×</button>
          </div>
        ))}
      </div>
    </ToastContext>
  )
}
