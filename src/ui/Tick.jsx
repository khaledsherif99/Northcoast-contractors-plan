import { Check } from './icons.jsx'

/** `share`: how much of it is done, so a work with steps fills up as they are ticked. */
export default function Tick({ name, done, share = 0, onClick }) {
  return (
    <button className="ck" type="button" aria-pressed={done} aria-label={`${done ? 'Reopen' : 'Mark done'}: ${name}`} onClick={onClick}>
      <span className={'bx' + (done ? ' d pop' : '')} style={{ '--p': share * 100 + '%' }}>{done && <Check />}</span>
    </button>
  )
}
