/** The checklist of an invoice, one column each: [id, column, short name for the Home card]. Head office is first: it also shows the code and the name. */
export const HEAD_OFFICE = 'Invoice Submission Head Office'
export const STAGES = [['head', HEAD_OFFICE, 'Head office'], ['prep', 'Preparation On Site', 'On site'], ['sub', 'Submission', 'Submitted'], ['appr', 'Approval', 'Approved']]

// invoices made before the checklist had one status instead
const OLD = { finished: 'prep', submitted: 'sub', approved: 'appr' }

/** {head, prep, sub, appr}: true for each stage done, also for an invoice that only has the old status. */
export function stagesOf(invoice) {
  const own = STAGES.some(([id]) => typeof invoice[id] === 'boolean')
  return Object.fromEntries(STAGES.map(([id]) => [id, own ? invoice[id] === true : OLD[invoice.status] === id]))
}

/** How many invoices have each stage done: {head: 2, prep: 1, …} */
export const stageCounts = (list) => Object.fromEntries(STAGES.map(([id]) => [id, list.filter((i) => stagesOf(i)[id]).length]))
