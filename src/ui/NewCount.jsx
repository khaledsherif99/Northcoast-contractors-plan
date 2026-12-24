/** The number of messages not opened yet; nothing when there are none. */
export default function NewCount({ n }) {
  return n > 0 && <span className="bdg nw">{n > 99 ? '99+' : n}<span className="visually-hidden"> new</span></span>
}
