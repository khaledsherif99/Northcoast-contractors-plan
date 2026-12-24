import { useSlide } from './useSlide.js'

/** One tab for each project, also reached by a swipe on the page; the part that changes is the element .sld. badge: a number to show on a tab. */
export default function ProjectTabs({ projects, id, onGo, badge = () => 0, badgeWords }) {
  useSlide({ list: projects, id, onGo, body: () => document.querySelector('.sld'), top: () => document.querySelector('.ptabs') })
  if (projects.length < 2) return null
  const few = projects.length <= 3 // they fit beside each other on a phone
  return (
    <div className={'ptabs ' + (few ? 'seg mtabs' : 'chips')} role="group" aria-label="Project" style={few ? { '--n': projects.length, '--at': projects.findIndex((p) => p.id === id) } : undefined}>
      {projects.map((p) => (
        <button className={few ? undefined : 'chip'} type="button" key={p.id} aria-pressed={p.id === id} onClick={() => onGo(p.id)}>
          <bdi>{p.name}</bdi>{badge(p) > 0 && <span className="bdg" aria-label={badgeWords(badge(p))}>{badge(p)}</span>}
        </button>
      ))}
    </div>
  )
}
