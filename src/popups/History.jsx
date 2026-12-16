import { useData } from '../data/contexts.js'
import { ago } from '../logic/dates.js'
import Popup from '../ui/Popup.jsx'

export default function History({ onClose }) {
  const { projects, useLog } = useData()
  const list = useLog()
  return (
    <Popup title="History" subtitle="The latest 100 changes by everyone" onClose={onClose}>
      {list?.length === 0 && <p className="empty">No changes yet. Tick a work or write a comment.</p>}
      {list?.length > 0 && <div className="blk">{list.map((e) => (
        <div className="lgi" key={e.id}>
          <span dir="auto">{e.text}</span>
          <small>{[e.name, projects.find((p) => p.id === e.projectId)?.name, ago(e.at)].filter(Boolean).join(' · ')}</small>
        </div>
      ))}</div>}
    </Popup>
  )
}
