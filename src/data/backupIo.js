import { collection, doc, getDocsFromServer, writeBatch } from 'firebase/firestore'
import { decodeDocs, encodeDocs } from '../logic/backup.js'
import { PARTS } from './actions.js'
import { whileOnline } from './online.js'

const MAX_DOCS = 450
const MAX_BYTES = 5_000_000 // Firestore accepts 10 MB in one request
const depth = (path) => path.split('/').length
const collectionOf = (path) => path.slice(0, path.lastIndexOf('/'))
const neverEdited = (path) => /(^|\/)(comments|log|chat)\//.test(path) // the rules let nobody change these once written

/** Everything in the database, read from the server. Fails when there is no connection. */
export async function exportAll(db) {
  const read = async (path) => (await getDocsFromServer(collection(db, path))).docs.map((d) => ({ path: d.ref.path, data: d.data({ serverTimestamps: 'estimate' }) }))
  const top = (await Promise.all(['roles', 'members', 'contractors', 'gmails', 'projects', 'log', 'chat'].map(read))).flat()
  const projects = top.filter((d) => collectionOf(d.path) === 'projects')
  const parts = await Promise.all(projects.flatMap((p) => PARTS.map((part) => read(`${p.path}/${part}`))))
  return encodeDocs([...top, ...parts.flat()])
}

function* batches(docs) {
  let list = []
  let size = 0
  for (const d of docs) {
    const bytes = new TextEncoder().encode(JSON.stringify(d)).length
    if (list.length && (list.length === MAX_DOCS || size + bytes > MAX_BYTES)) {
      yield list
      list = []
      size = 0
    }
    list.push(d)
    size += bytes
  }
  if (list.length) yield list
}

/** Writes a checked backup. Safe to run again after a stop. Leaves your own access and everything added since alone. */
export async function restoreAll(db, backup, myEmail, onProgress) {
  // a new password means a new account: the one in the file could be an old one, which the rules refuse
  const accounts = new Map((await getDocsFromServer(collection(db, 'members'))).docs.map((d) => [d.ref.path, d.data().uid]))
  const all = decodeDocs(backup).map((d) => (accounts.has(d.path) ? { ...d, data: { ...d.data, uid: accounts.get(d.path) } } : d))
  const existing = new Set()
  for (const path of new Set(all.filter((d) => neverEdited(d.path)).map((d) => collectionOf(d.path)))) {
    for (const d of (await getDocsFromServer(collection(db, path))).docs) existing.add(d.ref.path)
  }
  const docs = all
    .filter((d) => d.path !== 'members/' + myEmail && d.path !== 'roles/admin' && !(neverEdited(d.path) && existing.has(d.path)))
    .sort((a, b) => depth(a.path) - depth(b.path)) // projects before what is inside them
  let written = 0
  onProgress(0, docs.length)
  for (const list of batches(docs)) {
    const batch = writeBatch(db)
    list.forEach((d) => batch.set(doc(db, d.path), d.data))
    await whileOnline(() => batch.commit())
    written += list.length
    onProgress(written, docs.length)
  }
  return { written, skipped: all.length - docs.length }
}
