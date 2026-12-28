export const todayIso = (now = new Date()) =>
  [now.getFullYear(), String(now.getMonth() + 1).padStart(2, '0'), String(now.getDate()).padStart(2, '0')].join('-')

/** 2026-12-27 as people read it here: 27/12/2026. */
export const dayFirst = (day) => day.split('-').reverse().join('/')

// Date.parse reads YYYY-MM-DD as UTC, so clock changes cannot shift the count
export const daysLeft = (deadline, today) => Math.round((Date.parse(deadline) - Date.parse(today)) / 864e5)

/** The count runs from the start date on. Without a start date a deadline is enough; without both, or with a start still ahead, it is not started. */
export const started = (work, today) => (work.start ? daysLeft(work.start, today) <= 0 : Boolean(work.deadline))

/** Days until an open work starts; null once it has started, when it is done, or when it has no start date. */
export const startsIn = (work, today) => (!work.done && work.start && !started(work, today) ? daysLeft(work.start, today) : null)

/** Late and soon apply to an open work with a deadline, but not before its start date. */
export function dueStatus(work, today) {
  if (work.done || !work.deadline || !started(work, today)) return null
  const left = daysLeft(work.deadline, today)
  return left < 0 ? 'late' : left <= 3 ? 'soon' : null
}

const undated = (work) => !work.start && !work.deadline && !work.postponed

/** What clearing dates took away, and of that what can come back: a work that has a date again keeps its new one. */
export const datesOf = (works) => works.filter((w) => !undated(w)).map(({ id, start, deadline, postponed }) => ({ id, start, deadline, postponed }))
export const datesBack = (works, items) => items.filter((i) => works.some((w) => w.id === i.id && undated(w)))

/** "5 min ago" for a Firestore time; a time not yet given by the server counts as now. */
export function ago(time, now = Date.now()) {
  const s = time ? (now - time.toMillis()) / 1000 : 0
  return s < 60 ? 'just now' : s < 3600 ? Math.floor(s / 60) + ' min ago' : s < 86400 ? Math.floor(s / 3600) + ' h ago' : Math.floor(s / 86400) + ' d ago'
}
