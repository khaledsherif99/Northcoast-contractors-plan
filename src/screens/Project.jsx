import { useEffect, useState } from 'react'
import { useData, useToast } from '../data/contexts.js'
import { todayIso } from '../logic/dates.js'
import { shrinkImage } from '../logic/image.js'
import { buildRows, irMissing, percentOf, projectProgress, unitFlags } from '../logic/progress.js'
import Unit from '../popups/Unit.jsx'
import { navigate } from '../ui/history.js'
import { Camera } from '../ui/icons.jsx'
import NewCount from '../ui/NewCount.jsx'
import { askUnit, wantedUnit } from '../ui/openUnit.js'
import { useSlide } from '../ui/useSlide.js'
import ContractorView from './ContractorView.jsx'
import IrView from './IrView.jsx'
import PlanView from './PlanView.jsx'
import WeekView from './WeekView.jsx'

function Photo({ project, slot, index, plan }) {
  const { can, actions, useImage } = useData()
  const toast = useToast()
  const own = useImage(project.id, slot)
  // without a photo, show a different part of the plan in each place
  const tall = project.planHeight > project.planWidth * 1.5
  const part = tall ? ['50% 6%', '50% 50%', '50% 94%'] : ['0% 50%', '50% 50%', '100% 50%']
  const picture = own ?? plan
  const style = { '--i': index, backgroundImage: picture ? `url("${picture}")` : undefined, ...(!own && { backgroundSize: tall ? '100% auto' : '230% auto', backgroundPosition: part[index] }) }
  const change = async (e) => {
    const file = e.target.files[0]
    e.target.value = ''
    if (!file) return
    try {
      actions.setImage(project.id, slot, (await shrinkImage(file)).data)
    } catch (error) {
      toast(error.message)
    }
  }
  return (
    <div className={'ph' + (index ? '' : ' big')} style={style}>
      {can.may('details', project.id) && (
        <label className="cam" title={`Change photo ${index + 1}`}>
          <Camera /><input className="visually-hidden" type="file" accept="image/*" aria-label={`Change photo ${index + 1}`} onChange={change} />
        </label>
      )}
    </div>
  )
}

const TABS = [['plan', 'Plan'], ['contractors', 'By contractor'], ['week', 'This week'], ['ir', 'IR']]

export default function Project({ projectId, tab: asked }) {
  const { projects, units, works, trades, can, newComments, useImage } = useData()
  const tabs = TABS.filter(([name]) => name !== 'contractors' || can.may('seeContractors'))
  const tab = tabs.some(([name]) => name === asked) ? asked : 'plan'
  const [unitId, setUnitId] = useState(wantedUnit)
  useSlide({ list: tabs.map(([id]) => ({ id })), id: tab, onGo: (name) => navigate(projectId, name), body: () => document.querySelector('main > .view'), top: () => document.getElementById('tabs') })
  useEffect(() => askUnit(null), [])
  const project = projects.find((p) => p.id === projectId)
  const plan = useImage(projectId, 'plan')
  const today = todayIso()
  const flags = units[projectId].map((u) => unitFlags(buildRows(works[projectId], trades[projectId], u.id, today), today))
  const late = flags.reduce((n, f) => n + f.late, 0)
  const soon = flags.reduce((n, f) => n + f.soon, 0)
  const urgent = late + soon
  const tradeName = Object.fromEntries(trades[projectId].map((t) => [t.id, t.name]))
  const badge = { week: urgent, ir: works[projectId].filter((w) => irMissing(w, tradeName[w.tradeId]).length).length }
  const done = percentOf(projectProgress(units[projectId], works[projectId], trades[projectId], today)) + '%'
  const count = units[projectId].length
  const news = units[projectId].map((u) => ({ unit: u, n: (newComments[projectId] ?? []).filter((c) => c.unitId === u.id).length })).filter((x) => x.n)

  useEffect(() => {
    if (!unitId) return
    const phone = innerWidth < 700
    document.getElementById('lot-' + unitId)?.scrollIntoView?.({ behavior: 'smooth', block: phone ? 'start' : 'center', inline: 'center' })
  }, [unitId, tab])

  // the open unit lies over the plan: a tap on another unit goes there instead of only closing
  useEffect(() => {
    if (!unitId) return
    const tap = (e) => {
      if (!e.target.matches?.('.modal.low')) return
      const id = document.elementsFromPoint(e.clientX, e.clientY).map((x) => x.closest('.lot')).find(Boolean)?.id.slice('lot-'.length)
      if (!id || id === unitId) return
      e.stopPropagation()
      e.target.querySelector('.modal-content').scrollTop = 0
      setUnitId(id)
    }
    addEventListener('click', tap, true)
    return () => removeEventListener('click', tap, true)
  }, [unitId])

  return (
    <main className="app">
      <div className="lside">
        <div className="hero">{['photo1', 'photo2', 'photo3'].map((slot, i) => <Photo key={slot} project={project} slot={slot} index={i} plan={plan} />)}</div>
        <div className="top">
          <div className="tt"><h1 dir="auto">{project.name}</h1><div className="sub2" dir="auto">{project.description}</div></div>
        </div>
        <div className="pover">
          <div className="pst">
            <b>{done} done</b>
            <span>{count} {project.unitWord}{count === 1 ? '' : 's'}</span>
            {urgent > 0 && <button className="lk lt" type="button" onClick={() => navigate(projectId, 'week')}>{[late && `${late} late`, soon && `${soon} due soon`].filter(Boolean).join(', ')}</button>}
          </div>
          <div className="bar"><b style={{ width: done }} /></div>
        </div>
        {news.length > 0 && (
          <div className="nws" role="group" aria-label="New comments">
            <span className="sub">New comments</span>
            {news.map(({ unit, n }) => <button className="chip" type="button" key={unit.id} onClick={() => setUnitId(unit.id)}>{unit.title}<NewCount n={n} /></button>)}
          </div>
        )}
        <div className="seg" id="tabs" role="group" aria-label="View" style={{ '--n': tabs.length, '--at': tabs.findIndex(([name]) => name === tab) }}>
          {tabs.map(([name, text]) => (
            <button type="button" key={name} aria-pressed={tab === name} onClick={() => navigate(projectId, name)}>
              {text}{badge[name] > 0 && <span className="bdg">{badge[name]}</span>}
            </button>
          ))}
        </div>
      </div>
      {tab === 'plan' && <PlanView project={project} onUnit={setUnitId} selected={unitId} />}
      {tab === 'contractors' && <ContractorView projectId={projectId} onUnit={setUnitId} />}
      {tab === 'week' && <WeekView projectId={projectId} onUnit={setUnitId} />}
      {tab === 'ir' && <IrView projectId={projectId} onUnit={setUnitId} />}
      {unitId && units[projectId].some((u) => u.id === unitId) && <Unit projectId={projectId} unitId={unitId} onGo={setUnitId} onClose={() => setUnitId(null)} />}
    </main>
  )
}
