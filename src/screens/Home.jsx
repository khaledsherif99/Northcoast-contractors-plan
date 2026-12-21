import { useRef, useState } from 'react'
import { useData } from '../data/contexts.js'
import { todayIso } from '../logic/dates.js'
import { STAGES, stageCounts } from '../logic/invoices.js'
import { buildRows, percentOf, projectProgress, unitFlags } from '../logic/progress.js'
import { checkCounts, VO_CHECKS } from '../logic/vo.js'
import { useOpen } from '../popups/open.js'
import { navigate } from '../ui/history.js'
import { InstallButton } from '../ui/install.jsx'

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

const reduced = () => globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches

/** One project in the middle at a time: swipe, scroll, the arrows, the dots, or the arrow keys. Works the same right to left. */
function Carousel({ projects }) {
  const track = useRef(null)
  const [at, setAt] = useState(0)
  const count = projects.length
  const shown = Math.min(at, count - 1)
  const slides = () => [...track.current.children]
  const go = (i) => {
    const n = Math.max(0, Math.min(count - 1, i))
    setAt(n)
    slides()[n]?.scrollIntoView?.({ behavior: reduced() ? 'auto' : 'smooth', block: 'nearest', inline: 'center' })
    return n
  }
  // the slide nearest the middle, measured on the screen, so the reading direction does not matter
  const settle = () => {
    const box = track.current.getBoundingClientRect()
    const middle = box.left + box.width / 2
    const gaps = slides().map((s) => {
      const r = s.getBoundingClientRect()
      return Math.abs(r.left + r.width / 2 - middle)
    })
    setAt(gaps.indexOf(Math.min(...gaps)))
  }
  const key = (e) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
    e.preventDefault()
    // the arrow pointing right goes to the card on the right, also right to left
    const rtl = getComputedStyle(track.current).direction === 'rtl'
    const n = go(shown + ((e.key === 'ArrowRight') !== rtl ? 1 : -1))
    slides()[n].querySelector('button')?.focus({ preventScroll: true })
  }
  return (
    <section className="car" aria-roledescription="carousel" aria-label="Projects">
      <div className="cart" ref={track} onScroll={settle} onKeyDown={key}>
        {projects.map((p, i) => (
          <div className="cars" role="group" aria-roledescription="slide" aria-label={`${i + 1} of ${count}`} key={p.id}>
            <Card project={p} index={i} />
          </div>
        ))}
      </div>
      {count > 1 && (
        <div className="carn">
          <button className="carb" type="button" aria-label="Previous project" disabled={shown === 0} onClick={() => go(shown - 1)}><span aria-hidden="true">‹</span></button>
          <span className="carc" aria-live="polite">{shown + 1} / {count}</span>
          <span className="dots">
            {projects.map((p, i) => (
              <button type="button" key={p.id} aria-label={`Go to ${p.name}`} aria-current={i === shown ? 'true' : undefined} onClick={() => go(i)} />
            ))}
          </span>
          <button className="carb" type="button" aria-label="Next project" disabled={shown === count - 1} onClick={() => go(shown + 1)}><span aria-hidden="true">›</span></button>
        </div>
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
            {can.may('addProjects') && <button className="chip" type="button" onClick={() => open('newProject')}>+ Add project</button>}
          </div>
        </div>
        {(billed.length > 0 || varied.length > 0) && <h2 className="hs">Projects</h2>}
        {projects.length ? <p className="sub">Choose a project</p> : (
          <p className="empty">{empty}</p>
        )}
        {projects.length > 0 && <Carousel projects={projects} />}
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
