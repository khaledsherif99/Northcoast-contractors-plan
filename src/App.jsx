import { useCallback, useEffect, useState } from 'react'
import { DataProvider } from './data/DataProvider.jsx'
import { SessionProvider } from './data/session.jsx'
import { useData, useSession } from './data/contexts.js'
import { POPUPS } from './popups/index.js'
import { OpenContext } from './popups/open.js'
import { todayIso } from './logic/dates.js'
import ConfirmButton from './ui/ConfirmButton.jsx'
import { useKeepDaily } from './ui/daily.jsx'
import { useNotified } from './ui/notified.js'
import { askUnit } from './ui/openUnit.js'
import Crash from './ui/Crash.jsx'
import Home from './screens/Home.jsx'
import Invoices from './screens/Invoices.jsx'
import MasterPlan from './screens/MasterPlan.jsx'
import Project from './screens/Project.jsx'
import Vo from './screens/Vo.jsx'
import SignIn from './screens/SignIn.jsx'
import { navigate, useRoute } from './ui/history.js'
import NavBar from './ui/NavBar.jsx'
import Toasts from './ui/Toasts.jsx'
import Update from './ui/Update.jsx'

export function Main() {
  const { projects, can } = useData()
  useKeepDaily()
  const { projectId, tab } = useRoute()
  const [popup, setPopup] = useState(null)
  const [draft, setDraft] = useState(null) // of the master plan; here, so that looking at another screen does not lose it
  const master = projectId === 'master' && can.admin
  const [, setDay] = useState(todayIso)
  useEffect(() => { // a new day draws the screen again, so days left stay right
    const timer = setInterval(() => setDay(todayIso()), 60_000)
    return () => clearInterval(timer)
  }, [])
  const open = useCallback((name, props) => setPopup(name ? { name, props } : null), [])
  const [taps, setTaps] = useState(0)
  useNotified((link) => {
    if (link === 'chat') return can.may('chat') && open('chat')
    const [p, unit] = link.split('/')
    if (!projects.some((x) => x.id === p)) return
    open(null)
    askUnit(unit)
    navigate(p)
    setTaps((n) => n + 1) // the project may be open already: it starts again, at this unit
  })
  // someone else may delete the project while its popup is open; the delete popup itself must stay to report
  const gone = popup?.props?.projectId && popup.name !== 'deleteProject' && !projects.some((p) => p.id === popup.props.projectId)
  const Shown = popup && !gone && POPUPS[popup.name]
  const current = projects.find((p) => p.id === projectId)?.id
  return (
    <OpenContext value={open}>
      <NavBar projectId={current} master={master} />
      {master ? <MasterPlan draft={draft} onDraft={setDraft} />
        : !current ? <Home />
        : tab === 'invoices' && can.may('seeInvoices', projectId) ? <Invoices key={projectId} projectId={projectId} />
          : tab === 'vo' && can.may('seeVo', projectId) ? <Vo key={projectId} projectId={projectId} />
          : <Project key={projectId + '/' + taps} projectId={projectId} tab={tab} />}
      {Shown && <Shown key={popup.name + JSON.stringify(popup.props)} {...popup.props} onClose={() => open(null)} />}
    </OpenContext>
  )
}

const Sending = ({ onSkip }) => (
  <div className="empty loading" role="status">
    <p>Your access has changed. Sending your changes first…</p>
    <p>If this takes long, check the connection.</p>
    <ConfirmButton className="ghost" label="Continue without sending" confirmLabel="Tap again. Changes not sent yet will be lost" onConfirm={onSkip} />
  </div>
)

function Gate() {
  const { state, member, skipSending } = useSession()
  if (state === 'sending') return <Sending onSkip={skipSending} />
  if (state === 'loading') return <p className="empty loading">Loading…</p>
  if (state !== 'ready') return <SignIn />
  return <DataProvider member={member}><Main /></DataProvider>
}

export default function App() {
  return (
    <SessionProvider>
      <Toasts>
        <Update />
        <Crash><Gate /></Crash>
      </Toasts>
    </SessionProvider>
  )
}
