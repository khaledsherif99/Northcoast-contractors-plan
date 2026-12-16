import { useData } from '../data/contexts.js'
import { todayIso } from '../logic/dates.js'
import { STATUSES } from '../logic/invoices.js'
import { buildRows, percentOf, projectProgress, unitFlags } from '../logic/progress.js'
import { useOpen } from '../popups/open.js'
import { navigate } from '../ui/history.js'

function Card({ project, index }) {
  const { units, works, trades, useImage } = useData()
  const { id } = project
  const cover = useImage(id, 'cover')
  const plan = useImage(id, 'plan')
  const today = todayIso()
  const done = percentOf(projectProgress(units[id], works[id], trades[id], today)) + '%'
  const late = units[id].reduce((n, u) => n + unitFlags(buildRows(works[id], trades[id], u.id, today), today).late, 0)
  const count = units[id].length
  return (
    <button className="pc" type="button" style={{ '--i': index }} onClick={() => navigate(id)}>
      {(cover ?? plan) ? <img src={cover ?? plan} alt="" /> : <span className="noimg" />}
      <span className="pcs">
        <span className="h2" dir="auto">{project.name}</span>
        <span className="p" dir="auto">{project.description}</span>
        <span className="bar"><b style={{ width: done }} /></span>
        <span className="pst">
          <span>{count} {project.unitWord}{count === 1 ? '' : 's'}</span>
          <span>{done} done</span>
          {late > 0 && <span className="lt">{late} late</span>}
        </span>
      </span>
    </button>
  )
}

function InvoiceCard({ project, index }) {
  const list = useData().useInvoices(project.id)
  return (
    <button className="pc" type="button" style={{ '--i': index }} onClick={() => navigate(project.id, 'invoices')}>
      <span className="pcs">
        <span className="h3" dir="auto">{project.name}</span>
        <span className="pst">{STATUSES.map(([id, text]) => <span key={id}>{list ? list.filter((i) => i.status === id).length : '…'} {text}</span>)}</span>
      </span>
    </button>
  )
}

export default function Home() {
  const { member, projects, can } = useData()
  const open = useOpen()
  const billed = projects.filter((p) => can.may('seeInvoices', p.id))
  const empty = can.admin ? 'No projects yet. Add one, or restore a backup from App, at the top.'
    : can.may('addProjects') ? 'No projects yet. Add one.'
      : can.may('allProjects') ? 'No projects yet. An admin can add one.'
        : 'You are not on a project yet. Ask an admin.'
  return (
    <main className="hm" id="home">
      <div className="box">
        <div className="hh">
          <div><div className="sub">Welcome</div><h1 dir="auto">{member.name}</h1></div>
          {can.may('addProjects') && <button className="chip" type="button" onClick={() => open('newProject')}>+ Add project</button>}
        </div>
        {billed.length > 0 && <h2 className="hs">Projects</h2>}
        {projects.length ? <p className="sub">Choose a project</p> : (
          <p className="empty">{empty}</p>
        )}
        <div className="pgrid">{projects.map((p, i) => <Card key={p.id} project={p} index={i} />)}</div>
        {billed.length > 0 && (
          <section className="hinv" aria-labelledby="hinv">
            <h2 className="hs" id="hinv">Invoices</h2>
            <div className="pgrid">{billed.map((p, i) => <InvoiceCard key={p.id} project={p} index={i} />)}</div>
          </section>
        )}
      </div>
    </main>
  )
}
