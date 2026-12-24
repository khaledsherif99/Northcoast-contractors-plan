import { useData } from '../data/contexts.js'
import { useSeen } from '../data/fresh.js'
import ConfirmButton from '../ui/ConfirmButton.jsx'
import { AddRow } from '../ui/fields.jsx'
import { ago } from '../logic/dates.js'

/** Any list of words with author and time: comments, notes, chat. */
export function Messages({ list, canDelete, onDelete }) {
  return (
    <div className="thr">
      {list.map((m) => (
        <div className="msg" key={m.id}>
          <div className="by">
            <b dir="auto">{m.name}</b><span>· {ago(m.at)}</span>
            {canDelete(m) && <ConfirmButton className="lk" label="Delete" confirmLabel="Tap again to delete" onConfirm={() => onDelete(m)} />}
          </div>
          <div className="tx" dir="auto">{m.text}</div>
        </div>
      ))}
    </div>
  )
}

export default function Comments({ projectId, unitId, tradeId, list }) {
  const { member, can, actions } = useData()
  useSeen(list)
  const draft = [member.id, projectId, unitId, tradeId].join('/')
  return (
    <>
      <Messages list={list} canDelete={(m) => can.admin || m.by === member.id} onDelete={(m) => actions.deleteComment(projectId, m)} />
      {!list.length && !can.may('comment', projectId) && <p className="empty">Nothing written yet.</p>}
      {can.may('comment', projectId) && (
        <AddRow key={draft} draft={draft} label="Comment" placeholder={`Write a ${tradeId ? 'comment' : 'note'} as ${member.name}`} button="Send" maxLength={500}
          onAdd={(text) => void actions.addComment(projectId, { unitId, tradeId, text })} />
      )}
    </>
  )
}
