import { useState } from 'react'
import { useData } from '../data/contexts.js'
import { todayIso } from '../logic/dates.js'
import { listWorks } from '../logic/followUp.js'
import { STAGES, stageCounts } from '../logic/invoices.js'
import { buildRows, percentOf, projectProgress, unitFlags } from '../logic/progress.js'
import { checkCounts, VO_CHECKS } from '../logic/vo.js'
import { useOpen } from '../popups/open.js'
import { navigate } from '../ui/history.js'
import { askUnit } from '../ui/openUnit.js'
import { DailyChip } from '../ui/daily.jsx'
import { InstallButton } from '../ui/install.jsx'

function Card({ project, index }) {
  const { units, works, trades, newComments, useImage } = useData()
  const { id } = project
  const cover = useImage(id, 'cover')
  const plan = useImage(id, 'plan')
  const today = todayIso()
  const done = percentOf(projectProgress(units[id], works[id], trades[id], today)) + '%'
  const late = units[id].reduce((n, u) => n + unitFlags(buildRows(works[id], trades[id], u.id, today), today).late, 0)
  const count = units[id].length
  const news = newComments[id]?.length ?? 0
  return (
    <button className="pc prj" type="button" style={{ '--i': index }} onClick={() => navigate(id)}>
      {(cover ?? plan) ? <img src={cover ?? plan} alt="" /> : <span className="noimg" />}
      <span className="pcs">
        <span className="h2" dir="auto">{project.name}</span>
        <span className="p" dir="auto">{project.description}</span>
        <span className="bar"><b style={{ width: done }} /></span>
        <span className="pst">
          <span>{count} {project.unitWord}{count === 1 ? '' : 's'}</span>
          <span>{done} done</span>
          {late > 0 && <span className="lt">{late} late</span>}
          {news > 0 && <span className="nwt">{news} new comment{news > 1 && 's'}</span>}
        </span>
      </span>
    </button>
  )
}

const FIRST = 4

/** What is late or due within 3 days, in every project, the latest first. */
function FollowUp({ projects }) {
  const data = useData()
  const [all, setAll] = useState(false)
  const today = todayIso()
  const list = projects.flatMap((project) => listWorks(project.id, data, today).filter((x) => x.status).map((x) => ({ ...x, project }))).sort((a, b) => a.left - b.left)
  const late = list.filter((x) => x.status === 'late').length
  const openUnit = (x) => {
    askUnit(x.unit.id)
    navigate(x.project.id, 'week')
  }
  return (
    <section className="fu" aria-labelledby="hfu">
      <h2 className="hs" id="hfu">Needs follow-up</h2>
      {!list.length ? <p className="empty">Nothing is late or due in the next 3 days.</p> : (
        <>
          <p className="sub">{[late && `${late} late`, list.length > late && `${list.length - late} due within 3 days`].filter(Boolean).join(', ')}</p>
          <ul className="ful">
            {(all ? list : list.slice(0, FIRST)).map((x) => (
              <li key={x.project.id + x.work.id}>
                <button type="button" className={'fur ' + x.status} onClick={() => openUnit(x)}>
                  <span className="fud"><b>{Math.abs(x.left)}</b><span>{x.status === 'late' ? (x.left === -1 ? 'day late' : 'days late') : x.left === 1 ? 'day left' : 'days left'}</span></span>
                  <span className="fut"><b dir="auto">{x.name}</b><span dir="auto">{x.project.name}, {x.unit.title}</span>{(x.person || !x.work.contractorIds.length) && <span dir="auto">{x.person ?? 'Not assigned yet'}</span>}</span>
                </button>
              </li>
            ))}
          </ul>
          {list.length > FIRST && <button className="lk" type="button" aria-expanded={all} onClick={() => setAll(!all)}>{all ? 'Show less' : `Show all ${list.length}`}</button>}
        </>
      )}
    </section>
  )
}

/** A card with how many entries have each box ticked. */
function CountCard({ project, index, tab, list, counts, names }) {
  return (
    <button className="pc" type="button" style={{ '--i': index }} onClick={() => navigate(project.id, tab)}>
      <span className="pcs">
        <span className="h3" dir="auto">{project.name}</span>
        <span className="pst">
          <span>{list ? list.length : '…'} in all</span>
          {names.map(([id, , short]) => <span key={id}>{list ? counts[id] : '…'} {short}</span>)}
        </span>
      </span>
    </button>
  )
}

function InvoiceCard({ project, index }) {
  const list = useData().useInvoices(project.id)
  return <CountCard project={project} index={index} tab="invoices" list={list} counts={list && stageCounts(list)} names={STAGES} />
}

function VoCard({ project, index }) {
  const list = useData().useVo(project.id)
  return <CountCard project={project} index={index} tab="vo" list={list} counts={list && checkCounts(list)} names={VO_CHECKS.map(([id, text]) => [id, text, text])} />
}

export default function Home() {
  const { member, projects, can } = useData()
  const open = useOpen()
  const billed = projects.filter((p) => can.may('seeInvoices', p.id))
  const varied = projects.filter((p) => can.may('seeVo', p.id))
  const empty = can.admin ? 'No projects yet. Add one, or restore a backup from App, at the top.'
    : can.may('addProjects') ? 'No projects yet. Add one.'
      : can.may('allProjects') ? 'No projects yet. An admin can add one.'
        : 'You are not on a project yet. Ask an admin.'
  return (
    <main className="hm" id="home">
      <div className="box">
        <div className="hh">
          <div><div className="sub">Welcome</div><h1 dir="auto">{member.name}</h1></div>
          <div className="hha">
            <InstallButton />
            <DailyChip />
            {can.may('addProjects') && <button className="chip" type="button" onClick={() => open('newProject')}>+ Add project</button>}
          </div>
        </div>
        {!projects.length && <p className="empty">{empty}</p>}
        {projects.length > 0 && (
          <div className="hmain">
            <FollowUp projects={projects} />
            <section aria-labelledby="hprj">
              <h2 className="hs" id="hprj">Projects</h2>
              <div className="cars">{projects.map((p, i) => <Card key={p.id} project={p} index={i} />)}</div>
            </section>
          </div>
        )}
        {billed.length > 0 && (
          <section className="hinv" aria-labelledby="hinv">
            <h2 className="hs" id="hinv">Invoices</h2>
            <div className="pgrid">{billed.map((p, i) => <InvoiceCard key={p.id} project={p} index={i} />)}</div>
          </section>
        )}
        {varied.length > 0 && (
          <section className="hinv" aria-labelledby="hvo">
            <h2 className="hs" id="hvo">VO</h2>
            <div className="pgrid">{varied.map((p, i) => <VoCard key={p.id} project={p} index={i} />)}</div>
          </section>
        )}
      </div>
    </main>
  )
}
