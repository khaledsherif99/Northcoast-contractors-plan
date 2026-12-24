import { useState } from 'react'
import { useData, useRun } from '../data/contexts.js'
import DragList from '../ui/DragList.jsx'
import Popup from '../ui/Popup.jsx'

/** rows: the works of the open unit. The order belongs to the project, so every unit shows it. */
export default function OrderWorks({ project, rows, onClose }) {
  const { actions } = useData()
  const run = useRun()
  const first = rows.map((r) => ({ id: r.tradeId, name: r.name }))
  const [start] = useState(first)
  const [items, setItems] = useState(first)
  const changed = items.some((x, i) => x.id !== start[i].id)
  const save = () => run(() => actions.orderTrades(project.id, items.map((x) => x.id))) && onClose()
  return (
    <Popup title="Order of works" subtitle={`${project.name}, every ${project.unitWord}`} onClose={onClose}>
      <p className="hint">Drag a work by its handle. The new order shows in every {project.unitWord} of {project.name}, for everyone.</p>
      <DragList items={items} onChange={setItems} />
      <div className="foot ofoot">
        <button className="big" type="button" disabled={!changed} onClick={save}>Save order</button>
        {changed && <button className="lk" type="button" onClick={() => setItems(start)}>Put back</button>}
      </div>
    </Popup>
  )
}
