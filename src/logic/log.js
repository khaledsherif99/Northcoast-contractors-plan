/** Whether a history entry has every word of a search, in its text, person or project. "47A" also finds "BL47 · A", as the plan calls it. */
export function inEntry(entry, projectName, search) {
  const all = [entry.text, entry.name, projectName].filter(Boolean).join('\n').toLowerCase()
  const short = all.replaceAll(' · ', '')
  return search.toLowerCase().split(/\s+/).every((word) => all.includes(word) || short.includes(word))
}
