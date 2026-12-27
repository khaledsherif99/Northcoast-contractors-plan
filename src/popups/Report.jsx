import { useState } from 'react'
import { useData, useToast } from '../data/contexts.js'
import { todayIso } from '../logic/dates.js'
import { DAYS, logFrom, reportText, weekOf, weekReport } from '../logic/report.js'
import Popup from '../ui/Popup.jsx'

const day = (iso, options) => new Date(iso + 'T00:00').toLocaleDateString('en-GB', options)
const works = (n) => `${n} work${n === 1 ? '' : 's'}`

function Part({ title, list, empty, bad }) {
  return (
    <section className="rpp" aria-label={title}>
      <h3>{title}</h3>
      {!list ? <p className="empty">Loading…</p> : !list.length ? <p className="empty">{empty}</p> : (
        <div className="blk">{list.map((g) => (
          <div className="rpg" key={g.title}>
            <h4><span dir="auto">{g.title}</span> <small className={bad ? 'bad' : ''}>{works(g.count)}</small></h4>
            <ul>{g.rows.map((r) => (
              <li key={r.name + r.note}><span><span dir="auto">{r.name}</span><small className={bad ? 'bad' : ''} dir="auto">{r.note}</small></span>{r.units.length > 0 && <b>{r.units.join(', ')}</b>}</li>
            ))}</ul>
          </div>
        ))}</div>
      )}
    </section>
  )
}

/** What was finished in the last 7 days, or in the week of a chosen day, and what was late at its end. */
export default function Report({ projectId, onClose }) {
  const data = useData()
  const toast = useToast()
  const { projects, online, useLogSince } = data
  const [id, setId] = useState(projectId ?? projects[0]?.id)
  const [chosen, setChosen] = useState('')
  const today = todayIso()
  const week = weekOf(chosen, today)
  const answer = useLogSince(logFrom(week, today), id)
  const log = answer ?? undefined
  const project = projects.find((p) => p.id === id)
  if (!project) return <Popup title="Weekly report" onClose={onClose}><p className="empty">This project is not there any more.</p></Popup>
  const report = weekReport(id, data, log, today, week)
  const dates = `${day(report.from, { day: 'numeric', month: 'long' })} to ${day(report.to, { day: 'numeric', month: 'long', year: 'numeric' })}`
  const missing = report.begins > report.to // nothing is known of this week
  const text = log && !missing && reportText(project.name, dates, report)
  const copy = () => navigator.clipboard.writeText(text).then(() => toast('Report copied'), () => toast('Could not copy. Use Send by WhatsApp'))
  const { counts } = report
  return (
    <Popup title={`${project.name}, weekly report`} subtitle={dates} onClose={onClose} wide>
      <div className="rpt">
        {projects.length > 1 && (
          <select className="fi hq" aria-label="Project" value={id} onChange={(e) => setId(e.target.value)}>
            {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        )}
        <div className="rpw">
          <label>Week of <input className="fi" type="date" value={chosen} max={today} onChange={(e) => setChosen(e.target.value > today ? today : e.target.value)} /></label>
          {chosen && <button className="chip" type="button" onClick={() => setChosen('')}>Last {DAYS} days</button>}
        </div>
        {report.begins && <p className="ban" role="status">The history begins on {day(report.begins, { day: 'numeric', month: 'long', year: 'numeric' })}. {missing ? 'There is no report for this week.' : 'What was finished before that day is not here.'}</p>}
        {report.later > 0 && !missing && <p className="hint">{works(report.later)} got a deadline after this week, or a new one, and the one before is not known. They are not counted as late.</p>}
        {answer === null && <p className="ban" role="alert">The history could not be read, so the report is not complete. Ask an admin.</p>}
        {!online && <p className="ban" role="status">You are offline. Finished works may be missing.</p>}
        {text && (
          <div className="rpa">
            <a className="chip" href={'https://wa.me/?text=' + encodeURIComponent(text)} target="_blank" rel="noreferrer">Send by WhatsApp</a>
            <button className="chip" type="button" onClick={copy}>Copy text</button>
            <button className="chip" type="button" onClick={() => window.print()}>Save as PDF</button>
          </div>
        )}
        {!missing && <><dl className={report.now ? 'rpn' : 'rpn two'}>
          <div><dt>finished {report.now && !chosen ? `in ${DAYS} days` : 'in the week'}</dt><dd>{counts.done ?? '…'}</dd></div>
          <div className={counts.late ? 'bad' : ''}><dt>{report.now ? 'late now' : 'late at its end'}</dt><dd>{counts.late ?? '…'}</dd></div>
          {report.now && <div><dt>of the project done</dt><dd>{report.percent}%</dd></div>}
        </dl>
        <Part title="Late, by contractor" list={report.late} empty={`Nothing ${report.now ? 'is' : 'was'} late.`} bad />
        <Part title={`Finished, by ${project.unitWord}`} list={report.done && report.done.map((g) => ({ ...g, rows: g.rows.map((r) => ({ ...r, units: [] })) }))} empty={`Nothing was marked done in ${chosen ? 'this week' : `the last ${DAYS} days`}.`} /></>}
      </div>
    </Popup>
  )
}
