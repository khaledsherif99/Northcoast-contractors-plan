export const todayIso = (now = new Date()) =>
  [now.getFullYear(), String(now.getMonth() + 1).padStart(2, '0'), String(now.getDate()).padStart(2, '0')].join('-')

// Date.parse reads YYYY-MM-DD as UTC, so clock changes cannot shift the count
export const daysLeft = (deadline, today) => Math.round((Date.parse(deadline) - Date.parse(today)) / 864e5)

export function dueStatus(work, today) {/** Days until a work starts; 0 or less once it has started, or when it has no start date. */
export const startsIn = (work, today) => (work.start ? Math.max(0, daysLeft(work.start, today)) : 0)

/** A work with a start date in the future is not started: no late, soon or days left yet. */
export const notStarted = (work, today) => !work.done && startsIn(work, today) > 0
  if (work.done || !work.deadline || notStarted(work, today)) return null
  const left = daysLeft(work.deadline, today)
  return left < 0 ? 'late' : left <= 3 ? 'soon' : null
}

/** "5 min ago" for a Firestore time; a time not yet given by the server counts as now. */
export function ago(time, now = Date.now()) {
  const s = time ? (now - time.toMillis()) / 1000 : 0
  return s < 60 ? 'just now' : s < 3600 ? Math.floor(s / 60) + ' min ago' : s < 86400 ? Math.floor(s / 3600) + ' h ago' : Math.floor(s / 86400) + ' d ago'
}
