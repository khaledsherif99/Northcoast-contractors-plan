import { useState } from 'react'
import { useData, useSession, useToast } from '../data/contexts.js'
import { inCalendar, toIcs } from '../logic/ics.js'
import ConfirmButton from '../ui/ConfirmButton.jsx'
import { DatesBack, useClearDates } from '../ui/clearDates.jsx'
import { DailyItem } from '../ui/daily.jsx'
import { download } from '../ui/download.js'
import { navigate } from '../ui/history.js'
import Popup from '../ui/Popup.jsx'
import { useOpen } from './open.js'

/** section: 'project' | 'app' | 'account', one for each button in the top bar */
export default function Menu({ section, projectId, onClose }) {
  const { member, roles, projects, works, trades, units, contractors, can, waiting } = useData()
  const { signOut } = useSession()
  const open = useOpen()
  const toast = useToast()
  const [leaving, setLeaving] = useState(false)
  const clearDates = useClearDates(projectId)
  const project = projects.find((p) => p.id === projectId)
  const may = (rule) => project && can.may(rule, projectId)
  const item = (label, name, note, className = 'mi') => <button className={className} type="button" aria-label={label} onClick={() => open(name, { projectId })}>{label}{note && <span>{note}</span>}</button>
  const exportCalendar = () => {
    if (!works[projectId].some(inCalendar)) return toast('No unfinished work has a deadline yet')
    download(project.name + ' deadlines.ics', 'text/calendar', toIcs(project, works[projectId], trades[projectId], units[projectId], contractors))
    onClose()
  }

  return (
    <Popup title={{ project: project?.name, app: 'App', account: 'Account' }[section]} onClose={onClose}>
      {section === 'project' && (
        <>
          <div className="blk">
          {may('details') && item('Project settings', 'projectSettings', 'Name, text and pictures')}
          {(may('steps') || may('subSteps')) && item(may('steps') ? 'Add steps everywhere' : 'Add sub-steps everywhere', 'stepsEverywhere', `The same in every ${project.unitWord}`)}
          {may('weights') && item('Weights', 'weights', 'How much each work counts')}
          <button className="mi" type="button" onClick={exportCalendar}>Add deadlines to my calendar</button>
          </div>
          <div className="blk">
          {may('dates') && (
            <ConfirmButton className="mi risk" label="Reset all dates" confirmLabel={`Tap again to reset every date in ${project.name}`}
              onConfirm={() => clearDates(works[projectId]) && onClose()} />
          )}
          {may('dates') && <DatesBack projectId={projectId} className="mi" />}
          {may('deleteProjects') && item('Delete project', 'deleteProject', '', 'mi risk')}
          </div>
        </>
      )}
      {section === 'app' && (
        <>
          <div className="blk">
          {can.admin && <button className="mi phone" type="button" aria-label="Master Plan" onClick={() => { navigate('master'); onClose() }}>Master Plan<span>Works and steps of every unit</span></button>}
          {can.admin && item('People', 'people', 'Accounts and their projects', 'mi phone')}
          {can.admin && item('Roles and access', 'access', 'Who sees and does what')}
          {can.may('contractorList') && item('Contractors', 'contractors', 'Names and scope of work')}
          {can.may('history') && item('History', 'history', 'Who changed what', can.admin ? 'mi phone' : 'mi')}
          {can.may('addProjects') && item('+ Add project', 'newProject')}
          </div>
          <div className="blk">
          {can.admin && item('Download backup', 'backup', 'A copy of everything')}
          {can.admin && item('Restore backup', 'restore', 'Put a copy back')}
          </div>
        </>
      )}
      {section === 'account' && (
        <div className="blk">
          <div className="lgi first"><b dir="auto">{member.name}</b><span className="role">{roles.find((r) => r.id === member.role)?.name}</span><small>{member.id}</small></div>
          <DailyItem />
          <button className="mi" type="button" onClick={() => (waiting ? setLeaving(true) : signOut())}>Sign out</button>
        </div>
      )}
      {leaving && (
        <Popup title="Sign out?" onClose={() => setLeaving(false)}>
          <p>Some changes have not been sent yet. Signing out will lose them.</p>
          <button className="big danger" type="button" onClick={signOut}>Sign out anyway</button>
        </Popup>
      )}
    </Popup>
  )
}
