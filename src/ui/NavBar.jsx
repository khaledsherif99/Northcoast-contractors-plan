import { useData } from '../data/contexts.js'
import { useOpen } from '../popups/open.js'
import { navigate } from './history.js'
import NewCount from './NewCount.jsx'
import { Bubble, Building, House, Person, Sheet, Sliders } from './icons.jsx'
import SyncBadge from './SyncBadge.jsx'

function MenuButton({ text, icon, popup = 'menu', ...props }) {
  const open = useOpen()
  return <button className="ib mb" type="button" aria-haspopup="dialog" onClick={() => open(popup, props)}>{icon}<span>{text}</span></button>
}

/** projectId: the open project, undefined on the home screen */
export default function NavBar({ projectId, master }) {
  const { can, online, waiting, newChat, projects } = useData()
  const open = useOpen()
  return (
    <header className="nb">
      <div className="nbi">
        <button className="lgb" type="button" onClick={() => navigate(null)}><img className="lgo" src={import.meta.env.BASE_URL + 'logo.png'} alt="SCAS Residential" /></button>
        <nav aria-label="Main">
          <button className="chip" type="button" aria-current={projectId || master ? undefined : 'page'} onClick={() => navigate(null)}><House />Home</button>
          {can.admin && <button className="chip wide" type="button" aria-current={master ? 'page' : undefined} onClick={() => navigate('master')}>Master Plan</button>}
          {can.may('chat') && <button className="chip" type="button" onClick={() => open('chat')}><Bubble />Chat<NewCount n={newChat.length} /></button>}
          {can.may('history') && <button className="chip wide" type="button" onClick={() => open('history')}>History</button>}
          {can.admin && <button className="chip wide" type="button" onClick={() => open('people')}>People</button>}
        </nav>
        <SyncBadge online={online} waiting={waiting} />
        {can.may('report') && projects.length > 0 && <MenuButton text="Report" icon={<Sheet />} popup="report" projectId={projectId} />}
        {projectId && <MenuButton text="Project" icon={<Building />} section="project" projectId={projectId} />}
        {['history', 'addProjects', 'contractorList'].some((rule) => can.may(rule)) && <MenuButton text="App" icon={<Sliders />} section="app" />}
        <MenuButton text="Account" icon={<Person />} section="account" />
      </div>
    </header>
  )
}
