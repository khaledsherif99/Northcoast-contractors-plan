import { useState } from 'react'
import { useData, useRun, useToast } from '../data/contexts.js'
import { createUndo } from '../data/undo.js'
import { datesBack } from '../logic/dates.js'

const works = (n) => `${n} work${n === 1 ? '' : 's'}`

function useDates(projectId) {
  const { member, actions } = useData()
  const run = useRun()
  const toast = useToast()
  const undo = createUndo(localStorage, member.id, 'dates/' + projectId)
  const putBack = ({ at, items }) =>
    run(() => {
      const n = actions.restoreDates(projectId, items)
      undo.remove(at)
      toast(n ? `Dates are back in ${works(n)}` : 'Nothing to put back: these works have new dates')
    })
  const clear = (list) =>
    run(() => {
      const items = actions.clearDates(projectId, list)
      if (!items?.length) return toast('There are no dates to clear')
      const entry = { at: Date.now(), items }
      undo.add(entry)
      toast(`Cleared the dates of ${works(items.length)}`, { label: 'Undo', run: () => putBack(entry) })
    })
  return { undo, putBack, clear }
}

/** Clears dates, and offers to take that back. */
export const useClearDates = (projectId) => useDates(projectId).clear

/** The last clearing from this device, for whoever closed the message. */
export function DatesBack({ projectId, className = 'chip' }) {
  const { works: all } = useData()
  const { undo, putBack } = useDates(projectId)
  const [, again] = useState(0)
  const last = undo.list().map((e) => ({ ...e, n: datesBack(all[projectId], e.items).length })).find((e) => e.n)
  if (!last) return null
  return <button className={className} type="button" onClick={() => { putBack(last); again((x) => x + 1) }}>Undo: put back the dates of {works(last.n)}</button>
}
