/** A deleted contractor stays in the list, so finished steps still show the name. These can be chosen. */
export const alive = (contractors) => contractors.filter((c) => !c.deleted)
export const namesOf = (ids, contractors) => ids.map((id) => contractors.find((c) => c.id === id)?.name).filter(Boolean).join(' & ')

const parts = (name) => {
  const [first, ...rest] = name.trim().split(/\s+/)
  return { first, rest: rest.join(' ').replace(/^(el|al)[ -]+(?=.)/i, '') }
}
/** The first name; with as many letters of the rest as it takes when others share it: "Ahmed K." */
export function shortName(contractor, contractors) {
  const { first, rest } = parts(contractor.name)
  const others = contractors.filter((c) => c.id !== contractor.id).map((c) => parts(c.name)).filter((o) => o.first.toLowerCase() === first.toLowerCase()).map((o) => o.rest.toLowerCase())
  if (!others.length || !rest) return first
  let n = 1
  while (n < rest.length && others.some((o) => o.startsWith(rest.slice(0, n).toLowerCase()))) n++
  return `${first} ${rest.slice(0, n).trim()}${n < rest.length ? '.' : ''}`
}
export const sameIds = (a = [], b = []) => a.length === b.length && a.every((id) => b.includes(id))
export const replaced = (ids, id, next) => [...new Set(ids.flatMap((x) => (x === id ? next : [x])))]

/** Whether a work in one unit is not as the master plan says. trade.contractorIds is the default of the project; without one nothing differs. */
export const differs = (steps, trade) => !!trade?.contractorIds?.length && steps.some((s) => !s.done && !sameIds(s.contractorIds, trade.contractorIds))

/** The default of one master work in each project that has it: [{project, ids}]. id: its name in small letters, as in masterOf. */
export const defaultsOf = (id, { projects, trades }) =>
  projects.flatMap((p) => trades[p.id].filter((t) => t.name.trim().toLowerCase() === id).map((t) => ({ project: p.name, ids: t.contractorIds ?? [] })))

/** Where a contractor is used: [{key, project, trade, units, steps, finished, isDefault}]. units and steps: only what is not finished. */
export const usesOf = (id, { projects, trades, units, works }) =>
  projects.flatMap((p) => trades[p.id].map((t) => {
    const mine = works[p.id].filter((w) => w.tradeId === t.id && w.contractorIds.includes(id))
    const open = mine.filter((w) => !w.done)
    return {
      key: p.id + '/' + t.id, project: p.name, trade: t.name, units: units[p.id].filter((u) => open.some((w) => w.unitId === u.id)).map((u) => u.label),
      steps: open.length, finished: mine.length - open.length, isDefault: t.contractorIds?.includes(id) ?? false,
    }
  })).filter((x) => x.steps || x.finished || x.isDefault)

const byName = (a, b) => a.name.localeCompare(b.name)

export function mainContractor(rows, contractors) {
  const count = {}
  rows.flatMap((r) => r.steps).forEach((s) => s.contractorIds.forEach((id) => (count[id] = (count[id] ?? 0) + 1)))
  const found = contractors.filter((c) => count[c.id]).sort((a, b) => count[b.id] - count[a.id] || byName(a, b))
  return found[0]?.id ?? null
}

export function groupByContractor(works, trades, units, contractors) {
  return contractors
    .map((contractor) => {
      const mine = works.filter((w) => w.contractorIds.includes(contractor.id))
      const jobs = trades
        .map((trade) => ({
          trade,
          units: units
            .map((unit) => ({ unit, steps: mine.filter((w) => w.tradeId === trade.id && w.unitId === unit.id) }))
            .filter((u) => u.steps.length)
            .map(({ unit, steps }) => ({ unit, done: steps.every((s) => s.done) })),
        }))
        .filter((j) => j.units.length)
      return { contractor, pending: mine.filter((w) => !w.done).length, total: mine.length, jobs }
    })
    .filter((g) => g.total)
    .sort((a, b) => byName(a.contractor, b.contractor))
}
