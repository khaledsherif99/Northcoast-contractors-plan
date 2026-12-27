import { sameIds } from './contractors.js'
import { isIr, subsOf } from './progress.js'

export const same = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase()

export const named = (text) => {
  const name = text.trim()
  if (!name) throw new Error('Type a name first')
  return name
}

export const MAX_SUBS = 50 // firestore.rules has the same limit

/** The list with one item moved up (-1) or down (1), or null when it cannot. */
export const moved = (list, id, by) => {
  const from = list.findIndex((x) => x.id === id)
  if (from < 0 || !list[from + by]) return null
  const next = list.filter((x) => x.id !== id)
  next.splice(from + by, 0, list[from])
  return next
}

/**
 * What adding a step, with or without sub-steps, to one work in every unit comes to. One entry per unit that changes:
 * {unitId, work, step, names}: `work` is the document to change, null for a new step; `names` are the missing sub-steps.
 * onlyExisting: units without this step are left alone.
 */
export function planEverywhere(works, tradeId, step, subs, onlyExisting = false) {
  const units = new Map()
  for (const w of works) if (w.tradeId === tradeId) units.set(w.unitId, [...(units.get(w.unitId) ?? []), w])
  return [...units].flatMap(([unitId, list]) => {
    const found = list.find((w) => w.step && same(w.step, step))
    if (found) {
      const names = subs.filter((n) => !subsOf(found).some((s) => same(s.name, n)))
      return names.length && !found.irApproved ? [{ unitId, work: found, names }] : [] // what was inspected stays as it was
    }
    if (onlyExisting) return []
    // a work without steps becomes its first step and keeps its contractor and dates
    const work = list.find((w) => !w.step) ?? null
    return [{ unitId, work, step, names: subs, order: Math.max(0, ...list.map((w) => w.order)) + 1, reopens: list.every((w) => w.done) }]
  }).map((c) => ({ ...c, reopens: c.reopens ?? (c.work.done && !c.names.every(isIr)) }))
}

/**
 * What undoing one of those additions comes to. items: what addEverywhere returned.
 * Where someone has worked on what was added (ticked, renamed, assigned, dated, added to), it is kept.
 */
export function planUndo(works, items) {
  const undo = []
  let kept = 0
  for (const item of items) {
    const work = works.find((w) => w.id === item.id)
    if (!work) continue // removed by hand already
    const subs = subsOf(work)
    const added = subs.filter((s) => s.id in item.subs)
    const asAdded = work.step === item.step && added.every((s) => !s.done && s.name === item.subs[s.id])
    const onlyOurs = !work.done && !work.irSubmitted && !work.irApproved && subs.length === added.length
    const untouched = {
      new: () => onlyOurs && sameIds(work.contractorIds, item.contractorIds) && !work.start && !work.deadline && !work.note,
      // it becomes a work without steps again, so it must be the only step; its contractor and dates stay
      split: () => onlyOurs && !works.some((w) => w.id !== work.id && w.unitId === work.unitId && w.tradeId === work.tradeId),
      step: () => !work.irApproved,
    }[item.kind]()
    if (!asAdded || !untouched) kept++
    else if (item.kind !== 'step' || added.length) undo.push({ item, work, added, rest: subs.filter((s) => !(s.id in item.subs)) })
  }
  return { undo, kept }
}
