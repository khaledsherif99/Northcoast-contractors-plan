import { daysLeft, dueStatus, started, startsIn } from './dates.js'

const byOrder = (a, b) => (a.order ?? 0) - (b.order ?? 0)

/** The sub-steps of a step, in order: [{id, name, order, done}]. Stored as subs: {id: {name, order}} and subDone: [ids]. */
export const subsOf = (work) =>
  Object.entries(work.subs ?? {})
    .filter(([, sub]) => sub.name) // moved by one person while another removed it: only its place is left
    .map(([id, sub]) => ({ id, ...sub, done: (work.subDone ?? []).includes(id) }))
    .sort(byOrder)

const IR = /^\s*IR\s+(?:(submit|submitted|submission)|approve|approved|approval)\s*$/i
/** A sub-step about the inspection request. It never holds the step: a missing one is only shown. */
export const isIr = (name) => IR.test(name)

/** Which rule lets someone tick a sub-step. firestore.rules does the same. */
export const tickRule = (name) => (!isIr(name) ? 'tick' : IR.exec(name)[1] ? 'irSubmit' : 'irApprove')

/** The sub-steps that finish a step: all but those of the IR. Without any, the step has its own tick. */
export const neededSubs = (subs) => subs.filter((s) => !isIr(s.name))

/** A step with sub-steps is done when the needed ones are, also when two people ticked the last ones at the same time. */
export const withSubs = (work) => {
  const subs = neededSubs(subsOf(work))
  return subs.length ? { ...work, done: subs.every((s) => s.done) } : work
}

export const stepShare = (work) => {
  const subs = neededSubs(subsOf(work))
  return subs.length ? subs.filter((s) => s.done).length / subs.length : work.done ? 1 : 0
}

/** What is missing of the IR of a finished step: 'Submit', 'Approve', both or nothing. */
export function irMissing(work, tradeName) {
  if (!work.done || work.irApproved) return []
  const subs = subsOf(work).filter((s) => isIr(s.name))
  if (subs.length) return ['Submit', 'Approve'].filter((what) => subs.some((s) => !s.done && (tickRule(s.name) === 'irSubmit' ? 'Submit' : 'Approve') === what))
  return work.irSubmitted ? ['Approve'] : hasIr(tradeName, work.step) ? ['Submit', 'Approve'] : []
}

export function buildRows(works, trades, unitId, today) {
  const groups = new Map() // not Map.groupBy: older iPhones lack it
  for (const w of works) if (w.unitId === unitId) groups.set(w.tradeId, [...(groups.get(w.tradeId) ?? []), w])
  return [...groups]
    .map(([tradeId, list]) => {
      const trade = trades.find((t) => t.id === tradeId) ?? { name: 'Unnamed work', weight: 1, order: Infinity }
      const steps = list.sort(byOrder)
      // the count waits for the start date of a step, if it has one
      const running = steps.filter((s) => !s.done && started(s, today))
      const open = running.filter((s) => s.deadline).map((s) => daysLeft(s.deadline, today))
      const later = steps.map((s) => startsIn(s, today)).filter((n) => n !== null)
      const due = steps.map((s) => dueStatus(s, today))
      return {
        tradeId,
        name: trade.name,
        weight: trade.weight,
        order: trade.order,
        steps,
        hasSteps: steps.some((s) => s.step),
        done: steps.every((s) => s.done),
        share: steps.reduce((sum, s) => sum + stepShare(s), 0) / steps.length,
        contractorIds: [...new Set(steps.flatMap((s) => s.contractorIds))],
        late: due.includes('late'),
        soon: due.includes('soon'),
        daysLeft: open.length ? Math.min(...open) : null,
        // open, and no step is counting yet: no late or soon
        notStarted: !steps.every((s) => s.done) && !running.length,
        startsIn: later.length ? Math.min(...later) : null,
        counted: open.length > 0,
        postponed: Math.max(...steps.map((s) => s.postponed)),
        problem: Math.max(0, ...steps.filter(isProblem).map((s) => s.postponed)), // how often the worst one was moved
      }
    })
    .sort(byOrder)
}

/** The contractors of the steps that are not finished: who has the work now. Empty when nobody has. */
export const currentOf = (row) => [...new Set(row.steps.filter((s) => !s.done).flatMap((s) => s.contractorIds))]

/** The works that some unit has. One removed from every unit keeps its name in the project, but counts nowhere. */
export const usedTrades = (trades, works) => {
  const used = new Set(works.map((w) => w.tradeId))
  return trades.filter((t) => used.has(t.id))
}

export function unitProgress(rows) {
  const total = rows.reduce((sum, r) => sum + r.weight, 0)
  return total ? rows.reduce((sum, r) => sum + r.weight * r.share, 0) / total : 0
}

/** 100 only when everything is done */
export const percentOf = (share) => (share < 1 ? Math.min(99, Math.round(share * 100)) : 100)

export function projectProgress(units, works, trades, today) {
  if (!units.length) return 0
  return units.reduce((sum, u) => sum + unitProgress(buildRows(works, trades, u.id, today)), 0) / units.length
}

export function weightShares(trades) {
  const total = trades.reduce((sum, t) => sum + t.weight, 0)
  return new Map(trades.map((t) => [t.id, total ? t.weight / total : 0]))
}

/** The electric first fix is inspected: its request is submitted, then approved. */
export const hasIr = (tradeName, step) => /^\s*electric/i.test(tradeName ?? '') && /^\s*first fix\s*$/i.test(step)

/** The IR is ticked in the sub-steps, so it is not asked for a second time. */
export const irInside = (work) => subsOf(work).some((s) => isIr(s.name))

export const PROBLEM = 3 // postponed this many times
/** Not once it is done: then nobody has to follow it up. */
export const isProblem = (work) => !work.done && work.postponed >= PROBLEM

export function unitFlags(rows, today) {
  const steps = rows.flatMap((r) => r.steps)
  const count = (status) => steps.filter((s) => dueStatus(s, today) === status).length
  return { late: count('late'), soon: count('soon'), problem: steps.filter(isProblem).length }
}
