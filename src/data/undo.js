const KEEP = 10

/** The latest additions to a whole project, newest first. shortcut: on this device only; store them in the project when others must be able to undo them. */
export function createUndo(storage, memberId, projectId) {
  const key = `everywhere/${memberId}/${projectId}`
  const list = () => {
    try {
      return JSON.parse(storage.getItem(key)) ?? []
    } catch {
      return []
    }
  }
  const save = (next) => {
    try {
      storage.setItem(key, JSON.stringify(next.slice(0, KEEP)))
    } catch {
      // storage is full or closed: the addition itself went through, it only cannot be undone from here
    }
    return list()
  }
  // at: when it was added, for those that keep it
  return { list, remove: (at) => save(list().filter((e) => e.at !== at)), add: (entry) => save([entry, ...list()]), drop: () => save(list().slice(1)) }
}
