/** The list with the item at `from` moved to `to`. */
export function movedTo(list, from, to) {
  const next = [...list]
  next.splice(to, 0, ...next.splice(from, 1))
  return next
}

/** Every trade id in its new order: those in `ids` share out the places they had, the others stay where they are. */
export function mergeOrder(all, ids) {
  const known = ids.filter((id) => all.includes(id))
  let i = 0
  return all.map((id) => (known.includes(id) ? known[i++] : id))
}
