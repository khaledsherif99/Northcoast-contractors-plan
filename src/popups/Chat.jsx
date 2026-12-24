import { useEffect, useRef } from 'react'
import { useData } from '../data/contexts.js'
import { useSeen } from '../data/fresh.js'
import { AddRow } from '../ui/fields.jsx'
import Popup from '../ui/Popup.jsx'
import { Messages } from './Comments.jsx'

export default function Chat({ onClose }) {
  const { member, can, actions, useChat } = useData()
  const list = useChat()
  useSeen(list)
  const end = useRef(null)
  useEffect(() => void end.current?.scrollIntoView?.({ block: 'end' }), [list?.length]) // newer browsers return a promise here
  return (
    <Popup title="Team chat" onClose={onClose}>
      {list?.length === 0 && <p className="empty">No messages yet. Say hi to the team.</p>}
      <Messages list={list ?? []} canDelete={(m) => can.admin || m.by === member.id} onDelete={(m) => actions.deleteChat(m)} />
      <div className="foot" ref={end}>
        <AddRow label="Message" placeholder={'Message as ' + member.name} button="Send" maxLength={500} onAdd={(text) => void actions.sendChat(text)} />
      </div>
    </Popup>
  )
}
