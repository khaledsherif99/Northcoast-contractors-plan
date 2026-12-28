/** A titled list of works; each opens its unit. */
export default function WorkSection({ title, style, items, note, onUnit }) {
  return (
    <section className="panel wk" aria-label={title}>
      <h3 className={'cap1 ' + style}>{title} <small>{items.length}</small></h3>
      {items.map((x) => (
        <button type="button" className="rr" key={x.work.id} onClick={() => onUnit(x.unit.id)}>
          <span className="nm"><span className="n" dir="auto">{x.name}</span><span className="sm" dir="auto">{x.where}</span></span>
          <span className={'tag ' + style}>{note(x)}</span>
        </button>
      ))}
    </section>
  )
}
