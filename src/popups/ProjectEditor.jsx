import { useState } from 'react'
import { useData, useToast } from '../data/contexts.js'
import { shrinkImage } from '../logic/image.js'
import { navigate } from '../ui/history.js'
import Popup from '../ui/Popup.jsx'

const WIDTH = 700 // plan units; the height follows the picture
const SMALLEST = 8
const box = ([x1, y1], [x2, y2]) => ({
  x: Math.round(Math.min(x1, x2)), y: Math.round(Math.min(y1, y2)), w: Math.round(Math.abs(x1 - x2)), h: Math.round(Math.abs(y1 - y2)),
})
const same = (a, b) => a.toLowerCase() === b.toLowerCase()

export default function ProjectEditor({ onClose }) {
  const { actions } = useData()
  const toast = useToast()
  const [text, setText] = useState({ name: '', description: '', unitWord: 'unit', works: 'Block Work, Plastering, Electrical, Plumbing, Painting' })
  const [plan, setPlan] = useState(null) // {data, height}
  const [units, setUnits] = useState([])
  const [corner, setCorner] = useState(null)
  const [rect, setRect] = useState(null)
  const [label, setLabel] = useState('')
  const [error, setError] = useState('')
  const [leaving, setLeaving] = useState(false)
  const word = text.unitWord.trim() || 'unit'

  const choose = async (e) => {
    const file = e.target.files[0]
    if (!file) return
    try {
      const { data, width, height } = await shrinkImage(file)
      setPlan({ data, height: Math.round((WIDTH * height) / width) })
      setUnits([])
      setCorner(null)
      setRect(null)
      setError('')
    } catch (problem) {
      setError(problem.message + '.')
    }
  }
  const tap = (e) => {
    const r = e.currentTarget.getBoundingClientRect()
    const point = [((e.clientX - r.left) * WIDTH) / r.width, ((e.clientY - r.top) * plan.height) / r.height]
    setRect(null)
    if (!corner) return setCorner(point)
    setCorner(null)
    const next = box(corner, point)
    if (next.w < SMALLEST || next.h < SMALLEST) return toast('Too small, try again')
    setRect(next)
  }
  const addUnit = () => {
    const name = label.trim()
    if (!name) return toast('Type a name first')
    if (units.some((u) => same(u.label, name))) return toast('This name already exists')
    setUnits([...units, { label: name, rect }])
    setRect(null)
    setLabel('')
  }
  const create = () => {
    const name = text.name.trim()
    if (!name) return setError('Enter a project name.')
    if (!plan) return setError('Add the picture of the master plan first.')
    if (!units.length) return setError('Mark at least one unit on the plan.')
    const works = text.works.split(',').map((w) => w.trim()).filter(Boolean)
    const id = actions.createProject({
      project: { name, description: text.description.trim(), unitWord: word, planWidth: WIDTH, planHeight: plan.height },
      image: plan.data,
      units,
      tradeNames: works.filter((w, i) => works.findIndex((x) => same(x, w)) === i),
    })
    onClose()
    navigate(id)
  }
  // a tap outside must not throw away a marked plan
  const leave = () => {
    if (!plan && !text.name.trim()) return onClose()
    setLeaving(true)
    return false
  }
  const field = (name, title, placeholder) => (
    <label className="fl"><span>{title}</span><input className="fi" dir="auto" maxLength={300} placeholder={placeholder} value={text[name]} onChange={(e) => setText({ ...text, [name]: e.target.value })} /></label>
  )
  return (
    <Popup title="Add project" onClose={leave} wide>
      <div className="form">
        <section className="blk">
        <h3 className="sec">1. Details</h3>
        {field('name', 'Name', 'Project name, e.g. Palm Hills')}
        {field('description', 'Description', 'Short description (optional)')}
        {field('unitWord', 'What do you call one unit? (villa, building...)', 'villa, building, entrance...')}
        </section>
        <section className="blk">
        <h3 className="sec">2. Works</h3>
        {field('works', 'Works for every unit, with a comma between them. You can change them later.')}
        </section>
        <section className="blk">
        <h3 className="sec">3. Plan</h3>
        <label className="fl"><span>Picture of the master plan</span><input className="fi" type="file" accept="image/*" onChange={choose} /></label>
        {plan && (
          <>
            <p className="hint">Mark each {word} on the plan: tap one corner, then the opposite corner, then type its name.</p>
            <div className="dplan">
              <img src={plan.data} alt="" />
              <svg viewBox={`0 0 ${WIDTH} ${plan.height}`} onClick={tap}>
                {units.map(({ label, rect: { x, y, w, h } }) => (
                  <g key={label}>
                    <rect x={x} y={y} width={w} height={h} fill="#2f77a8" fillOpacity=".55" stroke="#fff" strokeWidth="2" />
                    <text x={x + w / 2} y={y + h / 2 + 5} textAnchor="middle">{label}</text>
                  </g>
                ))}
                {rect && <rect x={rect.x} y={rect.y} width={rect.w} height={rect.h} fill="#e0a020" fillOpacity=".5" stroke="#fff" strokeWidth="2" strokeDasharray="5 3" />}
                {corner && <circle cx={corner[0]} cy={corner[1]} r="5" fill="#e0a020" stroke="#fff" strokeWidth="2" />}
              </svg>
            </div>
            {rect && (
              <div className="addrow">
                <input key={rect.x + '-' + rect.y} autoFocus dir="auto" maxLength={30} aria-label={'Name of this ' + word} placeholder={'Name of this ' + word} value={label} onChange={(e) => setLabel(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && addUnit()} />
                <button className="send" type="button" onClick={addUnit}>+ Add</button>
                <button className="ghost" type="button" onClick={() => setRect(null)}>Cancel</button>
              </div>
            )}
            {corner && <button className="ghost" type="button" onClick={() => setCorner(null)}>Cancel corner</button>}
            <div className="ulist">
              {units.map((u) => (
                <span className="chip" key={u.label}><bdi>{u.label}</bdi><button className="lk" type="button" aria-label={'Remove ' + u.label} onClick={() => setUnits(units.filter((x) => x !== u))}>×</button></span>
              ))}
            </div>
          </>
        )}
        </section>
        <p className="err" role="alert">{error}</p>
        <button className="big" type="button" onClick={create}>Create project</button>
      </div>
      {leaving && (
        <Popup title="Leave without creating?" onClose={() => setLeaving(false)}>
          <div className="form">
            <p>What you entered for this project will be lost.</p>
            <button className="big" type="button" onClick={() => setLeaving(false)}>Keep editing</button>
            <button className="ghost" type="button" onClick={onClose}>Leave</button>
          </div>
        </Popup>
      )}
    </Popup>
  )
}
