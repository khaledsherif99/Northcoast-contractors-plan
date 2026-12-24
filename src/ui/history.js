import { useSyncExternalStore } from 'react'

// Each open popup owns one history entry, so the phone's Back button closes the top popup
// instead of leaving the app. Screens live in the hash: #/projectId/tab
const layers = []
const listeners = new Set()
let wanted = location.hash
let closing = 0 // popups closed by a button whose history entries are still to be removed
let ignoreNext = false

const tell = () => listeners.forEach((fn) => fn())

addEventListener('popstate', () => {
  if (ignoreNext) {
    ignoreNext = false
    if (location.hash !== wanted) history.replaceState(null, '', wanted)
    return
  }
  const top = layers.pop()
  if (top) {
    if (top.close() === false) { // busy: it stays, so it needs its entry back
      layers.push(top)
      history.pushState({ layer: layers.length }, '', wanted || location.pathname + location.search)
    }
    return
  }
  wanted = location.hash
  tell()
})

/** Call when a popup opens; `close` returns false to refuse. The returned function must run when it is gone. */
export function openLayer(close) {
  const layer = { close }
  layers.push(layer)
  history.pushState({ layer: layers.length }, '', wanted || location.pathname + location.search)
  return () => {
    const at = layers.indexOf(layer)
    if (at < 0) return // Back already removed it
    layers.splice(at, 1)
    if (closing++) return
    queueMicrotask(() => {
      ignoreNext = true
      history.go(-closing)
      closing = 0
    })
  }
}

export function navigate(projectId, tab = 'plan') {
  const hash = projectId ? `#/${encodeURIComponent(projectId)}/${tab}` : '#/'
  if (hash === wanted) return
  wanted = hash
  if (layers.length || closing || ignoreNext) history.replaceState(null, '', hash)
  else history.pushState(null, '', hash)
  tell()
}

/** null for a damaged address, which opens Home */
const decoded = (text) => {
  try {
    return decodeURIComponent(text)
  } catch {
    return null
  }
}

export function useRoute() {
  const hash = useSyncExternalStore((fn) => {
    listeners.add(fn)
    return () => listeners.delete(fn)
  }, () => wanted)
  const [, projectId, tab] = hash.split('/')
  return { projectId: projectId ? decoded(projectId) : null, tab: tab || 'plan' }
}
