import { daysLeft, dueStatus, started, startsIn } from './dates.js'

const byOrder = (a, b) => (a.order ?? 0) - (b.order ?? 0)

/** The sub-steps of a step, in order: [{id, name, order, done}]. Stored as subs: {id: {name, order}} and subDone: [ids]. */
export const subsOf = (work) =>
  Object.entries(work.subs ?? {})
    .filter(([, sub]) => sub.name) // moved by one person while another removed it: only its place is left
    .map(([id, sub]) => ({ id, ...sub, done: (work.subDone ?? []).includes(id) }))
    .sort(byOrder)

/** The sub-steps that finish a step: all of them but the approval of the IR, which comes later. An approval alone counts. */
export const neededSubs = (subs) => {
  const needed = subs.filter((s) => !/^\s*IR\s+approv(e|ed|al)\s*$/i.test(s.name))
  return needed.length ? needed : subs
}

/** A step with sub-steps is done when the needed ones are, also when two people ticked the last ones at the same time. */
export const withSubs = (work) => {
  const subs = subsOf(work)
  return subs.length ? { ...work, done: neededSubs(subs).every((s) => s.done) } : work
}

export const stepShare = (work) => {
  const subs = neededSubs(subsOf(work))
  return subs.length ? subs.filter((s) => s.done).length / subs.length : work.done ? 1 : 0
}

/** Done, and its IR is not approved yet. */
export const waitsApproval = (work) => work.done && !work.irApproved && (work.irSubmitted === true || subsOf(work).some((s) => !s.done))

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
export const irInside = (work) => subsOf(work).some((s) => /^\s*IR\s+(submi|approv)/i.test(s.name))

export const PROBLEM = 3 // postponed this many times

export function unitFlags(rows, today) {
  const steps = rows.flatMap((r) => r.steps)
  const count = (status) => steps.filter((s) => dueStatus(s, today) === status).length
  return { late: count('late'), soon: count('soon'), problem: steps.filter((s) => s.postponed >= PROBLEM).length }
}
