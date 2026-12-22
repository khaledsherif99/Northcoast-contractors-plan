import { sameIds } from './contractors.js'
import { same } from './everywhere.js'

/** What a work holds, without who changed it last. */
export const stateOf = ({ id, updatedBy, updatedAt, ...rest }) => rest // eslint-disable-line no-unused-vars

const nothing = (v) => v == null || v === false || (typeof v === 'object' && !Object.keys(v).length)
const sorted = (v) =>
  Array.isArray(v) ? [...v].sort() : v && typeof v === 'object' ? Object.entries(v).filter(([, x]) => !nothing(x)).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, x]) => [k, sorted(x)]) : v
/** Missing, empty and false are the same: older works lack some fields. */
const equal = (a, b) => JSON.stringify(sorted(a)) === JSON.stringify(sorted(b))

/**
 * What undoing one Apply comes to. items: what applyMaster returned, {works, trades}, each {p, id, was, now}; null is "not there".
 * A step someone changed since is kept, and so is its work in that unit when the two would not fit together.
 * Returns {works, trades, units, kept, names}: what to write, in how many units, in how many something stays, and the names that stay.
 */
export function planMasterUndo(items, { units, trades, works }) {
  const kept = new Set()
  const groups = new Map()
  const blocked = (p, tradeId) => {
    const gone = items.trades.find((t) => t.p === p && t.id === tradeId && !t.now)
    return gone && trades[p].some((t) => t.id !== tradeId && same(t.name, gone.was.name))
  }
  for (const item of items.works) {
    const { p, id, was, now } = item
    const { unitId, tradeId } = now ?? was
    if (!works[p] || !units[p].some((u) => u.id === unitId)) continue
    const work = works[p].find((w) => w.id === id)
    if (work ? was && equal(stateOf(work), was) : !was) continue // so already
    const place = p + '/' + unitId
    if (work ? !now || !equal(stateOf(work), now) : now) kept.add(place)
    else {
      const key = place + '/' + tradeId
      if (!groups.has(key)) groups.set(key, { p, unitId, tradeId, place, items: [] })
      groups.get(key).items.push(item)
    }
  }
  const undo = []
  const places = new Set()
  for (const { p, unitId, tradeId, place, items: list } of groups.values()) {
    const steps = [
      ...works[p].filter((w) => w.unitId === unitId && w.tradeId === tradeId && !list.some((i) => i.id === w.id)),
      ...list.map((i) => i.was).filter(Boolean),
    ].map((w) => w.step)
    // a work without steps is alone, and no two steps have one name
    const fits = steps.every((s, i) => (s || steps.length === 1) && steps.findIndex((x) => same(x, s)) === i)
    if (!fits || blocked(p, tradeId)) {
      kept.add(place)
      continue
    }
    undo.push(...list)
    places.add(place)
  }

  const names = []
  const back = []
  for (const { p, id, was, now } of items.trades) {
    if (!trades[p]) continue
    const trade = trades[p].find((t) => t.id === id)
    if (!now) {
      if (!trade && undo.some((i) => i.p === p && i.was?.tradeId === id)) back.push({ p, id, set: was })
    } else if (!trade) continue
    else if (!was) {
      if (works[p].every((w) => w.tradeId !== id || undo.some((i) => i.id === w.id && !i.was))) back.push({ p, id, remove: true })
    } else {
      const change = {}
      if (was.order !== now.order && trade.order === now.order) change.order = was.order
      if (!sameIds(was.contractorIds, now.contractorIds) && sameIds(trade.contractorIds, now.contractorIds)) change.contractorIds = was.contractorIds ?? []
      if (was.name !== now.name && trade.name !== was.name) {
        // the name may be taken by one that is itself going back to another name
        const taken = trades[p].some((t) => t.id !== id && same(t.name, was.name) && !items.trades.some((x) => x.p === p && x.id === t.id && x.now && !same(x.was?.name ?? '', was.name)))
        if (trade.name !== now.name || taken) names.push(trade.name)
        else change.name = was.name
      }
      if (Object.keys(change).length) back.push({ p, id, change })
    }
  }
  return { works: undo, trades: back, units: places.size, kept: kept.size, names }
}
