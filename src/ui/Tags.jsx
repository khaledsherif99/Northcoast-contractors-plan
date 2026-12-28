import { PROBLEM } from '../logic/progress.js'

export const days = (n) => `${n} day${n === 1 ? '' : 's'}`

/** `always`: count down from far away too, not only in the last 3 days. */
export function DueTag({ left, always }) {
  if (left === null || (left > 3 && !always)) return null
  if (left > 3) return <span className="tag">{days(left)} left</span>
  return left < 0 ? <span className="tag bad">Late {days(-left)}</span> : <span className="tag amb">{left ? `Due in ${days(left)}` : 'Due today'}</span>
}
/** Instead of the countdown, before the start date: `days` until it starts, or null without any date. */
export function StartTag({ days: n }) {
  return <span className="tag">{n ? `Starts in ${days(n)}` : 'Not started'}</span>
}
/** `missing`: what the IR of a finished step still needs, from irMissing(). */
export function IrTag({ missing }) {
  if (!missing.length) return null
  return <span className="tag amb">IR {missing.join(' and ')} required</span>
}
/** On finished work it only tells what happened. */
export function PostponedTag({ times, done }) {
  if (!times) return null
  const problem = !done && times >= PROBLEM
  return <span className={'tag ' + (problem ? 'bad' : 'amb')}>{problem && 'Problem · '}postponed {times}×</span>
}
