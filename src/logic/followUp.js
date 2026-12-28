import { namesOf } from './contractors.js'
import { daysLeft, dueStatus } from './dates.js'
import { irMissing } from './progress.js'

/** Every work of a project with what a follow-up list needs to show it. */
export const listWorks = (projectId, { works, trades, units, contractors }, today) =>
  works[projectId].flatMap((work) => {
    const unit = units[projectId].find((u) => u.id === work.unitId)
    if (!unit) return []
    const trade = trades[projectId].find((t) => t.id === work.tradeId)
    const person = namesOf(work.contractorIds, contractors) || undefined
    const name = (trade?.name ?? 'Unnamed work') + (work.step && ' – ' + work.step)
    return [{ work, unit, name, person, where: [unit.title, person].filter(Boolean).join(' · '), left: work.deadline ? daysLeft(work.deadline, today) : 0, status: dueStatus(work, today), missing: irMissing(work, trade?.name) }]
  })
