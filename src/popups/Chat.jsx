import { useEffect, useRef } from 'react'
import { useData } from '../data/contexts.js'
import { useSeen } from '../data/fresh.js'
import { AddRow } from '../ui/fields.jsx'
import Popup from '../ui/Popup.jsx'
import { Messages } from './Comments.jsx'

export default function Chat({ onClose }) {
  const { member, can, actions, newChat, useChat } = useData()
  const list = useChat()
  useSeen(list && [...list, ...newChat]) // also those too old for the list: they cannot be reached any more
  const end = useRef(null)
  useEffect(() => { // the box to type in always shows, so scrolling to it would stay at the oldest message
    const popup = end.current?.closest('.modal-content')
    if (popup) popup.scrollTop = popup.scrollHeight
  }, [list?.at(-1)?.id])
  return (
    <Popup title="Team chat" onClose={onClose}>
      {list?.length === 0 && <p className="empty">No messages yet. Say hi to the team.</p>}
      <Messages list={list ?? []} canDelete={(m) => can.admin || m.by === member.id} onDelete={(m) => actions.deleteChat(m)} />
      <div className="foot" ref={end}>
        <AddRow draft={member.id + '/chat'} label="Message" placeholder={'Message as ' + member.name} button="Send" maxLength={500} onAdd={(text) => void actions.sendChat(text)} />
      </div>
    </Popup>
  )
}
