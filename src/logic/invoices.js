/** The first column: it shows the code and the name, and has no box. */
export const HEAD_OFFICE = 'Invoice Submission Head Office'
/** The checklist of an invoice, one column each: [id, column, short name for the Home card]. The day a stage was ticked is in id + 'On'. */
export const STAGES = [['prep', 'Preparation On Site', 'On site'], ['sub', 'Submission', 'Submitted'], ['appr', 'Approval', 'Approved']]

// invoices made before the checklist had one status instead
const OLD = { finished: 'prep', submitted: 'sub', approved: 'appr' }

/** False for an invoice that only has the old status. */
export const hasStages = (invoice) => STAGES.some(([id]) => typeof invoice[id] === 'boolean')

/** {prep, sub, appr}: true for each stage done, also for an invoice that only has the old status. */
export function stagesOf(invoice) {
  const own = hasStages(invoice)
  return Object.fromEntries(STAGES.map(([id]) => [id, own ? invoice[id] === true : OLD[invoice.status] === id]))
}

/** How many invoices have each stage done: {prep: 2, sub: 1, …} */
export const stageCounts = (list) => Object.fromEntries(STAGES.map(([id]) => [id, list.filter((i) => stagesOf(i)[id]).length]))
