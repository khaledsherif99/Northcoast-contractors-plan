import { daysLeft, todayIso } from './dates.js'
import { listWorks } from './followUp.js'
import { isIr, neededSubs, percentOf, projectProgress, subsOf } from './progress.js'

export const DAYS = 7

/** How the history begins the entries that the report reads: from, and up to but without. firestore.rules has the same list. */
export const REPORT_TEXTS = [['IR ', 'IR!'], ['deadline of ', 'deadline of!'], ['marked done', 'marked donf'], ['reopened', 'reopenee']]

/** The day `n` days after a YYYY-MM-DD day; before it when n is negative. */
export const dayAfter = (day, n) => new Date(Date.parse(day) + n * 864e5).toISOString().slice(0, 10)

/** How far before an old week the history is read, to know the deadlines of that time. */
const BEFORE = 90

/** The days a report is about: the week, Sunday to Saturday, of a day, up to today; the last 7 days without one. */
export function weekOf(day, today) {
  if (!day) return { from: dayAfter(today, 1 - DAYS), to: today }
  const from = dayAfter(day, -new Date(Date.parse(day)).getUTCDay()), end = dayAfter(from, DAYS - 1)
  return { from, to: end < today ? end : today }
}
/** The first day of history that the report of these days needs. */
export const logFrom = ({ from, to }, today) => (to === today ? from : dayAfter(from, -BEFORE))

/** What the history says of one work, the newest first. It names a work, it has no id of it: {day, what, sub}, or {day, deadline}. */
function eventsOf({ name, unit }, log) {
  const where = `${name} · ${unit.title}`
  return log.flatMap(({ text, day }) => {
    if (text.startsWith(`deadline of ${where}: `)) return [{ day, deadline: text.slice(text.lastIndexOf(': ') + 2) }]
    const what = /^(?:IR [^:]*, )?(marked done|reopened): /.exec(text)
    if (!what) return []
    const rest = text.slice(what[0].length)
    if (rest !== where && !rest.endsWith(', ' + where)) return []
    return [{ day, what: what[1], sub: rest === where ? null : rest.slice(0, -where.length - 2) }]
  })
}

/** A work as it was at the end of a day: later changes are taken back. deadline is undefined when it was set later and nothing tells what it was. */
function asOf({ work }, events, to) {
  const later = events.filter((e) => e.day > to)
  const subs = neededSubs(subsOf(work)), ticked = new Set(subs.filter((s) => s.done).map((s) => s.name))
  let done = work.done
  for (const e of later) {
    // until 27/12/2026 the ticks of the IR finished a step that has nothing else
    if (e.sub && (subs.length || !isIr(e.sub))) ticked[e.what === 'reopened' ? 'add' : 'delete'](e.sub)
    else if (e.what) done = e.what === 'reopened'
  }
  if (subs.length) done = subs.every((s) => ticked.has(s.name))
  const known = later.some((e) => e.deadline) ? events.find((e) => e.deadline && e.day <= to)?.deadline : work.deadline
  return { done, deadline: known === 'none' ? null : known }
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
 * What was finished in the days of `week`, and what was late at their end. log: the history since logFrom(), the newest first; undefined while it loads.
 * late and done are [{title, count, rows: [{name, note, units}]}], under a contractor and an entrance.
 * percent: only up to today, the works and weights of an old week are not known. later: works whose deadline of then is not known.
 * begins: the first day of the history when it does not reach back to the week.
 */
export function weekReport(projectId, data, log, today, week = weekOf('', today)) {
  const { from, to } = week, now = to === today
  const dated = log?.map((e) => ({ ...e, day: e.at ? todayIso(e.at.toDate()) : today }))
  const first = dated && (dated.at(-1)?.day ?? today)
  const entries = dated?.filter((e) => e.projectId === projectId)
  const list = listWorks(projectId, data, today).sort(byUnit).map((x) => {
    const events = entries && eventsOf(x, entries)
    const needed = neededSubs(subsOf(x.work)).map((s) => s.name)
    const finishes = (e) => e.what === 'marked done' && (!e.sub || !needed.length || needed.includes(e.sub))
    const then = now ? x.work : events && asOf(x, events, to)
    return { ...x, then, left: then?.deadline ? daysLeft(then.deadline, to) : 0, ticked: events?.some((e) => finishes(e) && e.day >= from && e.day <= to) }
  })
  const who = (x) => x.person ?? (x.work.contractorIds.length ? 'Contractor not shown' : 'No contractor yet')
  const late = (now || entries) && list.filter((x) => (now ? x.status === 'late' : !x.then.done && x.left < 0)).sort((a, b) => a.left - b.left)
  const done = entries && list.filter((x) => x.work.done && x.then.done && x.ticked)
  return {
    from, to, now,
    begins: !now && first > from ? first : undefined,
    later: now || !entries ? 0 : list.filter((x) => !x.then.done && x.then.deadline === undefined).length,
    percent: now ? percentOf(projectProgress(data.units[projectId], data.works[projectId], data.trades[projectId], today)) : undefined,
    counts: { late: late?.length, done: done?.length },
    late: late && groups(late, who, (x) => `${-x.left} ${x.left === -1 ? 'day' : 'days'} late`).sort((a, b) => b.count - a.count),
    done: done && groups(done, (x) => x.unit.title, who),
  }
}

/** The report as a WhatsApp message. */
export function reportText(name, dates, report) {
  const rows = (g, note) => g.rows.map((r) => `- ${r.name}${note ? `: ${r.units.join(', ')} (${r.note})` : ''}`)
  const part = (title, list, note) => (list?.length ? ['', `*${title}*`, ...list.flatMap((g) => [g.title + ':', ...rows(g, note)])] : [])
  return [
    `*${name}, weekly report*`, dates, '',
    `Finished: ${report.counts.done}`, `Late${report.now ? '' : ' at the end of the week'}: ${report.counts.late}`, ...(report.now ? [`Project done: ${report.percent}%`] : []),
    ...part('Late', report.late, true), ...part('Finished', report.done, false),
  ].join('\n')
}
