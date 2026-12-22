import { namesOf } from './contractors.js'
import { MAX_SUBS, moved, named, same } from './everywhere.js'
import { subsOf } from './progress.js'

/*
 * The master plan is one tree of names: works > steps > sub-steps. It is not stored: it is read from what the units have,
 * so it can never disagree with them. Every level is {id, name, projects, units, ticks, items}.
 */

export const ticksOf = (work) => {
  const subs = subsOf(work)
  return subs.length ? subs.filter((s) => s.done).length : work.done ? 1 : 0
}

function put(map, name, { order, unit, project, ticks }) {
  const id = name.trim().toLowerCase()
  if (!map.has(id)) map.set(id, { id, name: name.trim(), projects: new Set(), units: new Set(), ticks: 0, orders: [], items: new Map() })
  const node = map.get(id)
  node.projects.add(project)
  node.units.add(unit)
  node.ticks += ticks
  node.orders.push(order ?? 0)
  return node.items
}

// not the average: one unit with an odd order must not move the others
const middle = (list) => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)]
const toList = (map, level = 0) =>
  [...map.values()]
    .sort((a, b) => middle(a.orders) - middle(b.orders))
    .map(({ id, name, projects, units, ticks, items }) => ({ id, name, level, projects: [...projects], units: units.size, ticks, items: toList(items, level + 1) }))

/** Everything the units of these projects have, each name once. `units` counts those that have it, `ticks` what is ticked in them. */
export function masterOf({ projects, units, trades, works }) {
  const all = new Map()
  for (const { id: p, name: project } of projects)
    for (const work of works[p]) {
      const trade = trades[p].find((t) => t.id === work.tradeId)
      if (!trade || !units[p].some((u) => u.id === work.unitId)) continue
      const from = { unit: p + '/' + work.unitId, project, ticks: ticksOf(work) }
      const steps = put(all, trade.name, { ...from, order: trade.order })
      if (!work.step) continue
      const subs = put(steps, work.step, { ...from, order: work.order })
      for (const s of subsOf(work)) put(subs, s.name, { ...from, order: s.order, ticks: s.done ? 1 : 0 })
    }
  return toList(all)
}

/** path: the ids of the work and the step around the list to change; empty for the works themselves. */
const within = (items, path, change) =>
  path.length ? items.map((x) => (x.id === path[0] ? { ...x, items: within(x.items, path.slice(1), change) } : x)) : change(items)

const free = (list, text, id) => {
  const name = named(text)
  const mine = list.find((x) => x.id === id)?.projects ?? []
  // works of different projects may get the same name: that is how two spellings become one
  const apart = (x) => mine.length > 0 && x.projects.length > 0 && !x.projects.some((p) => mine.includes(p))
  if (list.some((x) => x.id !== id && same(x.name, name) && !(x.level === 0 && apart(x)))) throw new Error('This name is already in the list')
  return name
}

let count = 0
export const addItem = (items, path, text) =>
  within(items, path, (list) => {
    if (path.length === 2 && list.length >= MAX_SUBS) throw new Error(`A step can have ${MAX_SUBS} sub-steps at most`)
    // the ids of the others are trimmed names, so one with a space in front is never taken
    return [...list, { id: ' ' + ++count, name: free(list, text), projects: [], units: 0, ticks: 0, items: [] }]
  })
export const renameItem = (items, path, id, text) =>
  within(items, path, (list) => list.map((x) => (x.id === id ? { ...x, name: free(list, text, id) } : x)))
export const moveItem = (items, path, id, by) => within(items, path, (list) => moved(list, id, by) ?? list)
export const removeItem = (items, path, id) => within(items, path, (list) => list.filter((x) => x.id !== id))

/** ids: the contractor for this work; undefined takes the choice back. */
export const pickContractor = (items, id, ids) => items.map((x) => (x.id === id ? { ...x, pick: ids } : x))

const has = (list, x) => list.some((y) => y.id === x.id)
/** Without any moving, what stays keeps its order and what is new comes last. */
export const reordered = (before, after) =>
  [...before.filter((x) => has(after, x)), ...after.filter((x) => !has(before, x))].some((x, i) => x.id !== after[i].id)

/** Names one change. ids: of the item and what is around it; for a new order, of the item it is in. */
export const keyOf = (kind, ids) => [kind, ...ids].join('\n')

/** What was changed, in words the preview needs: {key, kind, path, name, to, units, ticks}; for a contractor, `to` is a list of ids. path: the names of what is around it. */
export function changesOf(before, after, path = [], ids = []) {
  const key = (kind, x) => keyOf(kind, [...ids, x.id])
  const found = before.filter((x) => !has(after, x)).map((x) => ({ key: key('remove', x), kind: 'remove', path, name: x.name, units: x.units, ticks: x.ticks }))
  for (const item of after) {
    const old = before.find((x) => x.id === item.id)
    if (!old) found.push({ key: key('add', item), kind: 'add', path, name: item.name })
    else if (old.name !== item.name) found.push({ key: key('rename', item), kind: 'rename', path, name: old.name, to: item.name, units: old.units })
    if (item.pick) found.push({ key: key('contractor', item), kind: 'contractor', path, name: item.name, to: item.pick })
    found.push(...changesOf(old?.items ?? [], item.items, [...path, item.name], [...ids, item.id]))
  }
  if (reordered(before, after)) found.push({ key: keyOf('order', ids), kind: 'order', path })
  return found
}

/** The changes in one line, for History and the undo. contractors: only needed when one was chosen. */
export const wordsOf = (changes, contractors = []) =>
  changes.map(({ kind, path, name, to }) => {
    const item = [...path, ...(name ? [name] : [])].join(' › ')
    return { add: `added ${item}`, rename: `renamed ${item} to ${to}`, remove: `deleted ${item}`, contractor: `contractor of ${item}: ${kind === 'contractor' && namesOf(to, contractors) || 'none'}`, order: `new order ${item ? 'in ' + item : 'of works'}` }[kind]
  }).join(', ')
