/** The checklist of an invoice. "Invoice Submission Head Office" is the first column: it holds the code and the name. */
export const HEAD_OFFICE = 'Invoice Submission Head Office'
export const STAGES = [['prep', 'Preparation On Site'], ['sub', 'Submission'], ['appr', 'Approval']]

// invoices made before the checklist had one status: finished, submitted or approved
const OLD = { finished: 'prep', submitted: 'sub', approved: 'appr' }

/** {prep, sub, appr}, also for an invoice that only has the old status. */
export function stagesOf(invoice) {
  const own = STAGES.some(([id]) => typeof invoice[id] === 'boolean')
  return Object.fromEntries(STAGES.map(([id]) => [id, own ? invoice[id] === true : OLD[invoice.status] === id]))
}

/** The day each stage was ticked; nothing for a stage not ticked. Missing on a tick made before the dates. */
export const stageDates = (invoice) => Object.fromEntries(STAGES.map(([id]) => [id, invoice[id + 'On'] ?? null]))
