import { useState } from 'react'
import { useData } from '../data/contexts.js'
import { mainContractor, shortName } from '../logic/contractors.js'
import { todayIso } from '../logic/dates.js'
import { buildRows, currentOf, percentOf, unitFlags, unitProgress, usedTrades } from '../logic/progress.js'

const BANDS = ['var(--b0)', 'var(--b1)', 'var(--b2)', 'var(--b3)']
const PEOPLE = ['#2f66c9', '#e08a1e', '#1f9a8f', '#a8478c', '#5b9a2f', '#c2453d']
const DONE = 'var(--b3)', ACTIVE = 'var(--b1)', OPEN = '#e0a020', ABSENT = '#c5ced6', NOBODY = '#9aa6b0'

export function fillFor(rows, { trade, mode, contractors, mains, names = true }) {
  if (trade) {
    const row = rows.find((r) => r.tradeId === trade)
    if (!row) return { color: ABSENT, label: 'none' }
    if (row.done) return { color: DONE, label: 'done' }
    const now = currentOf(row)
    if (!names && now.length) return { color: ACTIVE, label: 'active' }
    const people = contractors.filter((c) => now.includes(c.id))
    return people.length ? { color: ACTIVE, label: shortName(people[0], contractors) + (people.length > 1 ? ` +${people.length - 1}` : '') } : { color: OPEN, label: '—' }
  }
  const percent = percentOf(unitProgress(rows))
  const label = percent + '%'
  if (mode === 'contractor') {
    const main = mains.indexOf(mainContractor(rows, contractors))
    return { color: main < 0 ? NOBODY : PEOPLE[main % PEOPLE.length], label }
  }
  return { color: BANDS[percent < 20 ? 0 : percent < 40 ? 1 : percent < 60 ? 2 : 3], label }
}

const Key = ({ items }) => (
  <div className="lg enter">
    {items.map(([color, text]) => <span key={text}><s style={{ background: color }} />{text}</span>)}
    <span><s style={{ background: '#8a4b00', borderRadius: '50%' }} />Late or problem</span>
  </div>
)

const article = (word) => (/^(?!uni)[aeiou]/i.test(word) ? 'an ' : 'a ') + word

export default function PlanView({ project, onUnit, selected }) {
  const { units, works, trades, contractors, can, newComments, useImage } = useData()
  const [picked, setTrade] = useState(null)
  const [mode, setMode] = useState('progress')
  const names = can.may('seeContractors')
  const id = project.id
  const inUse = usedTrades(trades[id], works[id])
  const trade = inUse.some((t) => t.id === picked) ? picked : null // its last unit may lose it meanwhile
  const image = useImage(id, 'plan')
  const today = todayIso()
  const wide = project.planWidth > project.planHeight * 1.3

  const list = units[id].map((unit) => {
    const rows = buildRows(works[id], trades[id], unit.id, today)
    return { unit, rows, flags: unitFlags(rows, today) }
  })
  const used = new Set(list.map((u) => mainContractor(u.rows, contractors)))
  const mains = contractors.filter((c) => used.has(c.id)).map((c) => c.id)
  const nameOf = (cid) => contractors.find((c) => c.id === cid).name

  const legend = trade
    ? [[DONE, 'Done'], [ACTIVE, names ? 'In progress (contractor name)' : 'In progress'], [OPEN, 'Not assigned'], [ABSENT, 'Not on this ' + project.unitWord]]
    : mode === 'progress'
      ? BANDS.map((c, i) => [c, ['0–19%', '20–39%', '40–59%', '60%+'][i]])
      : [...mains.map((c, i) => [PEOPLE[i % PEOPLE.length], nameOf(c)]), [NOBODY, 'Not assigned']]

  return (
    <section className="view" id="v-plan">
      <div className="panel pick1">
      <div className="cb show">
        Show
        <div className="chips" id="chips" role="group" aria-label="Work">
          {[{ id: null, name: 'All works' }, ...inUse].map((t) => (
            <button className="chip" type="button" key={t.id} aria-pressed={trade === t.id} onClick={() => setTrade(t.id)}>{t.name}</button>
          ))}
        </div>
      </div>
      {!trade && names && (
        <div className="cb">
          Color by
          <div className="seg" role="group" aria-label="Color by" style={{ '--n': 2, '--at': mode === 'progress' ? 0 : 1 }}>
            {[['progress', 'Progress'], ['contractor', 'Contractor']].map(([m, text]) => (
              <button type="button" key={m} aria-pressed={mode === m} onClick={() => setMode(m)}>{text}</button>
            ))}
          </div>
        </div>
      )}
      <Key key={trade ?? mode} items={legend} />
      </div>
      <p className="hint">{wide && <span className="swipe">Swipe the plan sideways to see everything. </span>}Tap {article(project.unitWord)} to {trade ? 'open it' : 'see its works'}.</p>
      <div className="pb">
        <div className="plan" style={{ minWidth: wide ? 640 : undefined, aspectRatio: `${project.planWidth}/${project.planHeight}` }}>
          {image && <img src={image} alt={project.name + ' master plan'} />}
          <svg viewBox={`0 0 ${project.planWidth} ${project.planHeight}`}>
            {list.map(({ unit, rows, flags }) => {
              const { x, y, w, h } = unit.rect
              const { color, label } = fillFor(rows, { trade, mode, contractors, mains, names })
              const size = Math.min(w * 0.185, h * 0.25)
              const radius = size / 2
              const marked = flags.late > 0 || flags.problem > 0
              const news = (newComments[id] ?? []).filter((c) => c.unitId === unit.id).length
              const open = () => onUnit(unit.id)
              return (
                <g
                  key={unit.id}
                  id={'lot-' + unit.id}
                  className={'lot' + (selected === unit.id ? ' sel' : '')}
                  role="button"
                  tabIndex={0}
                  aria-label={`${unit.title}, ${percentOf(unitProgress(rows))} percent done${marked ? ', late or problem' : ''}${news ? `, ${news} new comment${news > 1 ? 's' : ''}` : ''}`}
                  onClick={open}
                  onKeyDown={(e) => {
                    if (e.key !== 'Enter' && e.key !== ' ') return
                    e.preventDefault()
                    open()
                  }}
                >
                  <rect x={x} y={y} width={w} height={h} rx={size / 4} style={{ fill: color }} strokeDasharray={unit.mock ? '5 3' : undefined} />
                  <text x={x + w / 2} y={y + h / 2 - 2} style={{ fontSize: size }}>{unit.label}</text>
                  <text x={x + w / 2} y={y + h / 2 + size + 2} style={{ fontSize: Math.min(size * 0.92, (w * 1.55) / label.length) }}>{label}</text>
                  {marked && (
                    <g>
                      <circle cx={x + w - radius - 2} cy={y + radius + 2} r={radius} fill="#8a4b00" stroke="#fff" strokeWidth="2" />
                      <text x={x + w - radius - 2} y={y + radius * 1.5 + 2} style={{ fontSize: radius * 1.5, stroke: 'none' }}>!</text>
                    </g>
                  )}
                  {news > 0 && (
                    <g>
                      <circle cx={x + radius + 2} cy={y + radius + 2} r={radius} fill="#c62828" stroke="#fff" strokeWidth="2" />
                      <text x={x + radius + 2} y={y + radius * 1.5 + 2} style={{ fontSize: radius * 1.4, stroke: 'none' }}>{Math.min(news, 99)}</text>
                    </g>
                  )}
                </g>
              )
            })}
          </svg>
        </div>
      </div>
    </section>
  )
}
