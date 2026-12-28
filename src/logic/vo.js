const PARTS = (id) => [[id + 'Site', 'Sent to site'], [id + 'Sub', 'Submit'], [id + 'Appr', 'Approve']]

/** The checklist of a VO in its order, one column each: [id, column, the boxes under it]. The day a box was ticked is in id + 'On'. */
export const VO_CHECKS = [['site', 'Site Working Instruction'], ['sd', 'S.D', PARTS('sd')], ['qs', 'Q.S', PARTS('qs')], ['sub', 'Submission'], ['approved', 'Approved']]

/** The boxes under one check: {sdSite, sdSub, sdAppr}. A VO from before them has only the check itself: Submit and Approve are as it is, and nobody said it was sent to site. */
export const partsOf = (vo, [id, , parts]) => {
  const own = parts.some(([part]) => typeof vo[part] === 'boolean')
  return Object.fromEntries(parts.map(([part]) => [part, own ? vo[part] === true : vo[id] === true && part !== id + 'Site']))
}

/** {site, sd, qs, sub, approved}: true for each one done. One with boxes under it is done when they all are ticked. */
export const checksOf = (vo) => Object.fromEntries(VO_CHECKS.map((check) => [check[0], check[2] ? Object.values(partsOf(vo, check)).every(Boolean) : vo[check[0]] === true]))

/** The VOs by number. One from before the numbers were stored gets the first free one, in the order given. */
export function numbered(list) {
  const used = new Set(list.map((v) => v.no))
  let next = 0
  const free = () => {
    do next++
    while (used.has(next))
    return next
  }
  return list.map((v) => ({ ...v, no: v.no ?? free() })).sort((a, b) => a.no - b.no)
}
/** list: from numbered() */
export const nextNumber = (list) => (list.at(-1)?.no ?? 0) + 1

/** How many VOs have each one done. */
export const checkCounts = (list) => {
  const all = list.map(checksOf)
  return Object.fromEntries(VO_CHECKS.map(([id]) => [id, all.filter((v) => v[id]).length]))
}
