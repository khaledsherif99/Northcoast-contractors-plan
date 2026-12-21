/** The checklist of a VO, one column each. The day a box was ticked is in id + 'On'. */
export const VO_CHECKS = [['site', 'Site Working Structure'], ['sd', 'S.D'], ['qs', 'Q.S'], ['approved', 'Approved']]

/** {site, sd, qs, approved}: true for each one ticked. */
export const checksOf = (vo) => Object.fromEntries(VO_CHECKS.map(([id]) => [id, vo[id] === true]))

/** How many VOs have each one ticked. */
export const checkCounts = (list) => Object.fromEntries(VO_CHECKS.map(([id]) => [id, list.filter((v) => v[id] === true).length]))
