import { listWorks } from './followUp.js'
import { percentOf, projectProgress } from './progress.js'

export const DAYS = 7

/** The day `n` days after a YYYY-MM-DD day; before it when n is negative. */
export const dayAfter = (day, n) => new Date(Date.parse(day) + n * 864e5).toISOString().slice(0, 10)

/** The latest entry that ticked this work or its last sub-step. The history names a work, it has no id of it. */
const tickOf = (name, unit, log) => {
  const where = `${name} · ${unit.title}`
  return log.find((e) => e.text.split(':')[0].endsWith('marked done') && (e.text.endsWith(': ' + where) || e.text.endsWith(', ' + where)))
}

/** Rows with the same work and note become one, with all their entrances. */
function groups(list, titleOf, noteOf) {
  const all = new Map()
  for (const x of list) {
    const title = titleOf(x), key = JSON.stringify([x.name, noteOf(x)])
    if (!all.has(title)) all.set(title, new Map())
    const rows = all.get(title)
    if (!rows.has(key)) rows.set(key, { name: x.name, note: noteOf(x), units: [] })
    rows.get(key).units.push(x.unit.label)
  }
  return [...all].map(([title, rows]) => ({ title, count: [...rows.values()].reduce((n, r) => n + r.units.length, 0), rows: [...rows.values()] }))
}

const byUnit = (a, b) => a.unit.label.localeCompare(b.unit.label, undefined, { numeric: true })

/**
 * The last 7 days with today, and the next 7 with today. log: the history of those days, the newest first; undefined while it loads.
 * late, done and next are [{title, count, rows: [{name, note, units}]}], under a contractor, an entrance and a day.
 */
export function weekReport(projectId, data, log, today) {
  const list = listWorks(projectId, data, today).sort(byUnit)
  const who = (x) => x.person ?? (x.work.contractorIds.length ? 'Contractor not shown' : 'No contractor yet')
  const late = list.filter((x) => x.status === 'late').sort((a, b) => a.left - b.left)
  const next = list.filter((x) => !x.work.done && x.work.deadline && x.left >= 0 && x.left < DAYS).sort((a, b) => a.left - b.left)
  const entries = log?.filter((e) => e.projectId === projectId)
  const done = entries && list.filter((x) => x.work.done && tickOf(x.name, x.unit, entries))
  const lateBy = groups(late, who, (x) => `${-x.left} ${x.left === -1 ? 'day' : 'days'} late`).sort((a, b) => b.count - a.count)
  return {
    from: dayAfter(today, 1 - DAYS),
    to: today,
    percent: percentOf(projectProgress(data.units[projectId], data.works[projectId], data.trades[projectId], today)),
    counts: { late: late.length, done: done?.length, next: next.length },
    late: lateBy,
    done: done && groups(done, (x) => x.unit.title, who),
    next: groups(next, (x) => x.work.deadline, who),
  }
}

/** The report as a WhatsApp message. */
export function reportText(name, dates, report) {
  const rows = (g, note) => g.rows.map((r) => `- ${r.name}${note ? `: ${r.units.join(', ')} (${r.note})` : ''}`)
  const part = (title, list, note) => (list?.length ? ['', `*${title}*`, ...list.flatMap((g) => [g.title + ':', ...rows(g, note)])] : [])
  return [
    `*${name}, weekly report*`, dates, '',
    `Finished: ${report.counts.done}`, `Late: ${report.counts.late}`, `Due in the next ${DAYS} days: ${report.counts.next}`, `Project done: ${report.percent}%`,
    ...part('Late', report.late, true), ...part('Finished', report.done, false),
  ].join('\n')
}
