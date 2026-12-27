/** Whether a history entry has every word of a search, in its text, person or project. "47A" also finds "BL47 · A", as the plan calls it. */
export function inEntry(entry, projectName, search) {
  const all = [entry.text, entry.name, projectName].filter(Boolean).join('\n').toLowerCase()
  const short = all.replaceAll(' · ', '')
  return search.toLowerCase().split(/\s+/).every((word) => all.includes(word) || short.includes(word))
}

const inWord = (char) => /[\p{L}\p{N}]/u.test(char ?? '')

/** Whether a history entry names this unit. Unit 1 is not in an entry about unit 12. */
export function aboutUnit(entry, projectId, title) {
  if (entry.projectId !== projectId || !title) return false
  for (let at = entry.text.indexOf(title); at >= 0; at = entry.text.indexOf(title, at + 1))
    if (!inWord(entry.text[at - 1]) && !inWord(entry.text[at + title.length])) return true
  return false
}
