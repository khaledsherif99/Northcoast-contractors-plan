const PARTS = (id) => [[id + 'Sub', 'Submit'], [id + 'Appr', 'Approve']]

/** The checklist of a VO in its order, one column each: [id, column, the boxes under it]. The day a box was ticked is in id + 'On'. */
export const VO_CHECKS = [['site', 'Site Working Instruction'], ['sd', 'S.D', PARTS('sd')], ['qs', 'Q.S', PARTS('qs')], ['sub', 'Submission'], ['approved', 'Approved']]

/** The boxes under one check: {sdSub, sdAppr}. A VO from before them has only the check itself: both are as it is. */
export const partsOf = (vo, [id, , parts]) => {
  const own = parts.some(([part]) => typeof vo[part] === 'boolean')
  return Object.fromEntries(parts.map(([part]) => [part, own ? vo[part] === true : vo[id] === true]))
}

/** {site, sd, qs, sub, approved}: true for each one done. One with boxes under it is done when they all are ticked. */
export const checksOf = (vo) => Object.fromEntries(VO_CHECKS.map((check) => [check[0], check[2] ? Object.values(partsOf(vo, check)).every(Boolean) : vo[check[0]] === true]))

/** How many VOs have each one done. */
export const checkCounts = (list) => {
  const all = list.map(checksOf)
  return Object.fromEntries(VO_CHECKS.map(([id]) => [id, all.filter((v) => v[id]).length]))
}
