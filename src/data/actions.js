import {
  arrayRemove, arrayUnion, collection, deleteDoc, deleteField, doc, getDocsFromServer, increment, runTransaction, serverTimestamp, setDoc, writeBatch,
} from 'firebase/firestore'
import { RULES } from '../logic/access.js'
import { alive, replaced, sameIds } from '../logic/contractors.js'
import { datesBack, datesOf, todayIso } from '../logic/dates.js'
import { MAX_SUBS, moved, named, planEverywhere, planUndo, same } from '../logic/everywhere.js'
import { hasStages, STAGES, stagesOf } from '../logic/invoices.js'
import { planMasterUndo, stateOf } from '../logic/masterUndo.js'
import { mergeOrder } from '../logic/order.js'
import { isIr, neededSubs, subsOf } from '../logic/progress.js'
import { checksOf, partsOf, VO_CHECKS } from '../logic/vo.js'
import { whileOnline } from './online.js'

/** Only a later date counts as postponed; clearing the date starts the count again. */
export const deadlineChange = (work, deadline) => ({
  deadline,
  postponed: deadline ? work.postponed + (work.deadline && deadline > work.deadline ? 1 : 0) : 0,
})

export const PARTS = ['images', 'units', 'trades', 'works', 'comments', 'invoices', 'vo']
export const EMAIL = /^[^\s@/]+@[^\s@/]+\.[^\s@/]+$/ // no slash: the email is the document's name
const CHUNK = 450 // Firestore allows 500 writes in one batch; one of ours is the history entry
const chunks = (list) => Array.from({ length: Math.ceil(list.length / CHUNK) }, (_, i) => list.slice(i * CHUNK, (i + 1) * CHUNK))

/** The names of new sub-steps, checked against those already there. */
const newSubs = (work, texts) => {
  const names = texts.map(named)
  const old = subsOf(work)
  if (names.some((n, i) => old.some((s) => same(s.name, n)) || names.findIndex((m) => same(m, n)) !== i)) throw new Error('This sub-step already exists')
  if (old.length + names.length > MAX_SUBS) throw new Error(`A step can have ${MAX_SUBS} sub-steps at most`)
  return names
}
const notApproved = (work) => {
  if (work.irApproved) throw new Error('Take back the IR approval first')
}

const checkInvoice = ({ code, name }, others) => {
  const fields = { code: code.trim(), name: name.trim() }
  if (!fields.code || !fields.name) throw new Error('Enter a code and a name')
  if (others.some((i) => same(i.code, fields.code))) throw new Error('This code is already used')
  return fields
}

const checkVo = (value) => {
  const text = value.trim()
  if (!text) throw new Error('Type the VO text first')
  if (text.length > 1000) throw new Error('Keep the VO text under 1000 characters')
  return text
}
const short = (text) => (text.length > 60 ? text.slice(0, 60) + '…' : text)

/**
 * Every change to the database. Each one is sent together with its history entry.
 * Nothing here waits for the server, so it also works offline: onCommit receives
 * the promise. A change that is not allowed throws an Error with the text to show.
 */
export function makeActions({ db, member, data, onCommit }) {
  const at = (...path) => doc(db, path.join('/'))
  const inside = (p, part, id) => (id ? at('projects', p, part, id) : doc(collection(db, 'projects', p, part)))
  const author = () => ({ by: member.id, name: member.name, at: serverTimestamp() })
  const stamp = () => ({ updatedBy: member.id, updatedAt: serverTimestamp() })
  const newWork = (unitId, tradeId, step, order, contractorIds = []) => ({
    unitId, tradeId, step, order, contractorIds, done: false, start: null, deadline: null, postponed: 0, note: '', ...stamp(),
  })

  /** tell: the path of a message the others hear of at once */
  function save(projectId, text, fill, tell) {
    const batch = writeBatch(db)
    fill(batch)
    const entry = doc(collection(db, 'log'))
    batch.set(entry, { projectId, text: text.slice(0, 500), ...author() })
    onCommit({ checkPath: entry.path, label: text, promise: batch.commit(), tell })
  }
  const saveAll = (projectId, text, list, fill) => chunks(list).forEach((part) => save(projectId, text, (b) => part.forEach((x) => fill(b, x))))
  const saveWork = (p, work, text, change) => save(p, text, (b) => b.update(inside(p, 'works', work.id), { ...change, ...stamp() }))

  // shortcut: over 450 writes go in several parts, and one part can be refused alone; make it one when a server does the writing
  const saveMaster = ({ trades, works }, text, writes) => {
    const projects = new Set([...trades, ...works].map((x) => x.p))
    saveAll(projects.size === 1 ? [...projects][0] : null, text, writes, (b, write) => write(b))
  }

  // For access itself: fails without a connection instead of waiting to be sent later
  const saveNow = (text, fill) =>
    whileOnline(() =>
      runTransaction(db, async (tx) => {
        fill(tx)
        tx.set(doc(collection(db, 'log')), { projectId: null, text: text.slice(0, 500), ...author() })
      }))
  const fromServer = (path) => whileOnline(async () => (await getDocsFromServer(collection(db, path))).docs.map((d) => ({ id: d.id, ...d.data() })))
  const roleName = (id) => data().roles?.find((r) => r.id === id)?.name ?? id

  const tradesOf = (p) => data().trades[p] ?? []
  const worksOf = (p) => data().works[p] ?? []
  const unitName = (p, id) => (data().units[p] ?? []).find((u) => u.id === id)?.title ?? ''
  const workName = (p, w) => (tradesOf(p).find((t) => t.id === w.tradeId)?.name ?? 'work') + (w.step ? ' – ' + w.step : '')
  const where = (p, w) => `${workName(p, w)} · ${unitName(p, w.unitId)}`
  const subMap = (p, names, start = 0) => Object.fromEntries(names.map((name, i) => [inside(p, 'works').id, { name, order: start + i }]))
  // each one is its own field, so two people adding at the same time keep both
  const asFields = (subs) => Object.fromEntries(Object.entries(subs).map(([id, sub]) => ['subs.' + id, sub]))
  // what the sub-steps that stay say about a step. The rules let this finish one only when nothing at all is left open
  const doneWith = (w, subs) => {
    const needed = neededSubs(subs)
    return needed.length ? { done: subs.every((s) => s.done) || (w.done && needed.every((s) => s.done)) } : {}
  }
  const nextSub = (w) => Math.max(-1, ...subsOf(w).map((s) => s.order)) + 1
  // firestore.rules lets only an admin create a step that already has a contractor
  const defaultOf = (p, tradeId) => (member.role === 'admin' && tradesOf(p).find((t) => t.id === tradeId)?.contractorIds) || []
  const added = new Map() // contractors of this session: the list may not show them yet
  const contractorNames = (ids) => ids.map((id) => data().contractors.find((c) => c.id === id)?.name ?? added.get(id)).filter(Boolean).join(' & ') || 'none'
  const isDeleted = (id) => (data().contractors ?? []).some((c) => c.id === id && c.deleted)
  const free = (name, list) => {
    if (list.some((x) => same(x.name, name))) throw new Error('This name is already used')
    return name
  }

  return {
    setDone(p, w, done) {
      notApproved(w)
      saveWork(p, w, `${done ? 'marked done' : 'reopened'}: ${where(p, w)}`, { done })
    },
    // approved means it was submitted; taking back the submission takes back the approval
    setIr(p, w, key, value) {
      const approved = key === 'irApproved'
      const subs = subsOf(w)
      if (approved && value && subs.some((s) => !s.done)) throw new Error('Finish all sub-steps first')
      // an approval locks the tick, so an open step could not be finished any more
      if (approved && value && !w.done) throw new Error('Mark the step done first')
      const change = { irSubmitted: value || approved }
      if (approved || w.irApproved) change.irApproved = value && approved
      saveWork(p, w, `IR ${approved ? 'approved' : 'submitted'}${value ? '' : ', taken back'}: ${where(p, w)}`, change)
    },
    setStart(p, w, start) {
      if (start && w.deadline && start > w.deadline) throw new Error('Not saved: the start is after the deadline. Change the deadline first')
      saveWork(p, w, `start of ${where(p, w)}: ${start ?? 'none'}`, { start })
    },
    setDeadline(p, w, deadline) {
      if (deadline && w.start && w.start > deadline) throw new Error('Not saved: the deadline is before the start. Change the start first')
      const later = deadlineChange(w, deadline).postponed > w.postponed
      saveWork(p, w, `deadline of ${where(p, w)}: ${deadline ?? 'none'}`, { deadline, ...(later && { postponed: increment(1) }), ...(!deadline && { postponed: 0 }) })
    },
    setContractors(p, w, contractorIds) {
      saveWork(p, w, `contractor of ${where(p, w)}: ${contractorNames(contractorIds)}`, { contractorIds })
    },
    /** One contractor for a whole work in one unit. Finished steps keep theirs, as history. */
    setWorkContractors(p, row, contractorIds) {
      const open = row.steps.filter((s) => !s.done)
      if (!open.length) throw new Error('Every step is finished, so the contractor stays')
      const list = open.filter((s) => !sameIds(s.contractorIds, contractorIds))
      if (list.length) save(p, `contractor of ${row.name} · ${unitName(p, list[0].unitId)}: ${contractorNames(contractorIds)}`, (b) =>
        list.forEach((s) => b.update(inside(p, 'works', s.id), { contractorIds, ...stamp() })))
    },
    /** Returns what restoreDates needs. */
    clearDates(p, works) {
      const units = new Set(works.map((w) => w.unitId))
      const what = works.length === 1 ? where(p, works[0]) : units.size === 1 ? unitName(p, works[0].unitId) : 'the whole project'
      const items = datesOf(works)
      saveAll(p, `cleared dates of ${what}`, items, (b, { id }) =>
        b.update(inside(p, 'works', id), { start: null, deadline: null, postponed: 0, ...stamp() }))
      return items
    },
    /** Returns how many got their dates back. */
    restoreDates(p, items) {
      const back = datesBack(worksOf(p), items)
      saveAll(p, `put back the cleared dates of ${back.length} work${back.length === 1 ? '' : 's'}`, back, (b, { id, ...dates }) =>
        b.update(inside(p, 'works', id), { ...dates, ...stamp() }))
      return back.length
    },

    addWork(p, unit, text) {
      const name = named(text)
      const trade = tradesOf(p).find((t) => same(t.name, name))
      if (trade && worksOf(p).some((w) => w.unitId === unit.id && w.tradeId === trade.id)) throw new Error('This work already exists')
      save(p, `added work: ${trade?.name ?? name} · ${unit.title}`, (b) => {
        const ref = inside(p, 'trades', trade?.id)
        if (!trade) b.set(ref, { name, weight: 1, order: Math.max(-1, ...tradesOf(p).map((t) => t.order)) + 1 })
        b.set(inside(p, 'works'), newWork(unit.id, ref.id, '', 0, defaultOf(p, ref.id)))
      })
    },
    addSteps(p, unit, row, texts) {
      const names = texts.map(named)
      if (names.some((n, i) => row.steps.some((s) => same(s.step, n)) || names.findIndex((m) => same(m, n)) !== i)) throw new Error('This step already exists')
      const start = Math.max(0, ...row.steps.map((s) => s.order)) + 1
      save(p, `added steps to ${row.name} · ${unit.title}: ${names.join(', ')}`, (b) =>
        names.forEach((step, i) => {
          if (!row.hasSteps && i === 0) b.update(inside(p, 'works', row.steps[0].id), { step, done: false, ...stamp() })
          else b.set(inside(p, 'works'), newWork(unit.id, row.tradeId, step, start + i, defaultOf(p, row.tradeId)))
        }))
    },
    renameStep(p, w, text) {
      const step = named(text)
      if (worksOf(p).some((x) => x.id !== w.id && x.unitId === w.unitId && x.tradeId === w.tradeId && same(x.step, step))) throw new Error('This step already exists')
      saveWork(p, w, `renamed step ${where(p, w)} to ${step}`, { step })
    },
    /** by: -1 is up, 1 is down */
    moveStep(p, row, w, by) {
      const next = moved(row.steps, w.id, by)
      if (next) save(p, `moved step ${by < 0 ? 'up' : 'down'}: ${where(p, w)}`, (b) =>
        next.forEach((s, order) => s.order !== order && b.update(inside(p, 'works', s.id), { order, ...stamp() })))
    },
    addSubs(p, w, texts) {
      notApproved(w)
      const names = newSubs(w, texts)
      saveWork(p, w, `added sub-steps to ${where(p, w)}: ${names.join(', ')}`, { ...asFields(subMap(p, names, nextSub(w))), ...(!names.every(isIr) && { done: false }) })
    },
    setSubDone(p, w, sub, done) {
      notApproved(w)
      const ticks = { subDone: done ? arrayUnion(sub.id) : arrayRemove(sub.id) }
      if (isIr(sub.name)) return saveWork(p, w, `${sub.name} ${done ? 'ticked' : 'taken back'}: ${where(p, w)}`, ticks)
      const all = neededSubs(subsOf(w)).every((s) => (s.id === sub.id ? done : s.done))
      saveWork(p, w, `${done ? 'marked done' : 'reopened'}: ${sub.name}, ${where(p, w)}`, { ...ticks, done: all })
    },
    renameSub(p, w, sub, text) {
      const name = named(text)
      if (subsOf(w).some((s) => s.id !== sub.id && same(s.name, name))) throw new Error('This sub-step already exists')
      saveWork(p, w, `renamed sub-step ${sub.name} to ${name}, ${where(p, w)}`, { [`subs.${sub.id}.name`]: name })
    },
    moveSub(p, w, sub, by) {
      const next = moved(subsOf(w), sub.id, by)
      if (next) saveWork(p, w, `moved sub-step ${by < 0 ? 'up' : 'down'}: ${sub.name}, ${where(p, w)}`, Object.fromEntries(next.map((s, order) => [`subs.${s.id}.order`, order])))
    },
    removeSub(p, w, sub) {
      const rest = subsOf(w).filter((s) => s.id !== sub.id)
      saveWork(p, w, `removed sub-step: ${sub.name}, ${where(p, w)}`, {
        [`subs.${sub.id}`]: deleteField(), subDone: arrayRemove(sub.id), ...doneWith(w, rest),
      })
    },
    /** The same step and sub-steps for one work in every unit that has it. What is already there is not added twice. Returns what undoEverywhere needs. */
    addEverywhere(p, trade, stepText, subTexts, onlyExisting) {
      const step = named(stepText)
      const names = newSubs({}, subTexts)
      if ([step, ...names].some((n) => n.length > 100)) throw new Error('Keep each name under 100 characters')
      const plan = planEverywhere(worksOf(p), trade.id, step, names, onlyExisting)
      if (!plan.length) throw new Error('Nothing to add: it is already there')
      plan.forEach((c) => c.work && newSubs(c.work, c.names))
      const items = []
      const contractorIds = defaultOf(p, trade.id)
      saveAll(p, `added to every ${trade.name}: ${step}${names.length ? ' (' + names.join(', ') + ')' : ''}`, plan, (b, c) => {
        const ref = inside(p, 'works', c.work?.id)
        const subs = subMap(p, c.names, c.work ? nextSub(c.work) : 0)
        items.push({
          id: ref.id, kind: !c.work ? 'new' : c.step ? 'split' : 'step', step: c.step ?? c.work.step, done: c.work?.done ?? false,
          subs: Object.fromEntries(Object.entries(subs).map(([id, sub]) => [id, sub.name])), ...(!c.work && { contractorIds }),
        })
        if (!c.work) return b.set(ref, { ...newWork(c.unitId, trade.id, step, c.order, contractorIds), ...(names.length && { subs }) })
        b.update(ref, { ...(c.step && { step: c.step }), ...asFields(subs), ...((c.step || !c.names.every(isIr)) && { done: false }), ...stamp() })
      })
      return items
    },
    /** Takes back what addEverywhere returned as items. mayTick: may also finish again what the addition reopened. */
    undoEverywhere(p, label, items, mayTick) {
      const { undo, kept } = planUndo(worksOf(p), items)
      saveAll(p, `undid, in the whole project: ${label}`, undo, (b, { item, work, added, rest }) => {
        const ref = inside(p, 'works', work.id)
        if (item.kind === 'new') return b.delete(ref)
        const change = item.kind === 'split'
          ? { step: '', done: false, subs: deleteField(), subDone: deleteField() }
          : { ...Object.fromEntries(added.map((s) => ['subs.' + s.id, deleteField()])), ...doneWith(work, rest) }
        b.update(ref, { ...change, ...stamp() })
      })
      // a tick is its own right, so it is its own write
      const again = undo.filter(({ item, work, rest }) => item.done && !work.done && !neededSubs(rest).length)
      if (mayTick) saveAll(p, `marked done again after undoing: ${label}`, again, (b, { work }) => b.update(inside(p, 'works', work.id), { done: true, ...stamp() }))
      return { undone: undo.length, kept, open: mayTick ? 0 : again.length }
    },
    /** Writes what planMaster worked out. Returns what undoMaster needs. */
    applyMaster(plan, label) {
      if (plan.works.some((w) => w.subs.length > MAX_SUBS)) throw new Error(`A step can have ${MAX_SUBS} sub-steps at most`)
      if ([...plan.trades, ...plan.works].some((x) => x.contractorIds?.some(isDeleted))) throw new Error('This contractor was deleted. Choose another one')
      const items = { trades: [], works: [] }
      const writes = []
      for (const { projectId: p, trade, name, order, remove, contractorIds } of plan.trades) {
        const ref = inside(p, 'trades', trade?.id)
        const contractors = (ids) => ids && { contractorIds: ids }
        const now = remove ? null : { name, weight: trade?.weight ?? 1, order, ...contractors(contractorIds ?? trade?.contractorIds) }
        items.trades.push({ p, id: ref.id, was: trade ? { name: trade.name, weight: trade.weight, order: trade.order, ...contractors(trade.contractorIds) } : null, now })
        writes.push((b) => (remove ? b.delete(ref) : trade ? b.update(ref, { name, order, ...contractors(contractorIds) }) : b.set(ref, now)))
      }
      const tradeId = (p, name) => (items.trades.find((t) => t.p === p && t.now && same(t.now.name, name)) ?? tradesOf(p).find((t) => same(t.name, name))).id
      for (const { projectId: p, unitId, tradeName, work, step, order, subs, done, contractorIds } of plan.works) {
        const ref = inside(p, 'works', work?.id)
        const list = subs.map((s) => ({ ...s, id: s.id ?? inside(p, 'works').id }))
        if (!work) {
          const { updatedBy, updatedAt, ...now } = newWork(unitId, tradeId(p, tradeName), step, order, contractorIds)
          if (list.length) now.subs = Object.fromEntries(list.map((s) => [s.id, { name: s.name, order: s.order }]))
          items.works.push({ p, id: ref.id, was: null, now })
          writes.push((b) => b.set(ref, { ...now, updatedBy, updatedAt }))
          continue
        }
        const was = stateOf(work)
        const now = { ...was, step, order, done, ...(contractorIds && { contractorIds }) }
        // only what differs, so a tick made elsewhere at the same time stays
        const change = { ...(step !== work.step && { step }), ...(order !== work.order && { order }), ...(done !== work.done && { done }), ...(contractorIds && { contractorIds }) }
        if (!step) { // its last step was deleted, as in removeStep
          Object.assign(change, work.subs && { subs: deleteField(), subDone: deleteField() }, (work.irSubmitted || work.irApproved) && { irSubmitted: false, irApproved: false })
          Object.assign(now, { subs: undefined, subDone: undefined, irSubmitted: false, irApproved: false })
        } else {
          now.subs = { ...work.subs }
          const gone = subsOf(work).filter((s) => !list.some((x) => x.id === s.id)).map((s) => s.id)
          for (const id of gone) {
            change['subs.' + id] = deleteField()
            delete now.subs[id]
          }
          if (gone.length) {
            change.subDone = arrayRemove(...gone)
            now.subDone = (work.subDone ?? []).filter((id) => !gone.includes(id))
          }
          for (const { id, name, order: at } of list) {
            const old = work.subs?.[id]
            if (!old) change['subs.' + id] = { name, order: at }
            else {
              if (old.name !== name) change[`subs.${id}.name`] = name
              if (old.order !== at) change[`subs.${id}.order`] = at
            }
            now.subs[id] = { ...old, name, order: at }
          }
          if (Object.keys(change).some((k) => k.startsWith('sub'))) change.done = done
        }
        items.works.push({ p, id: work.id, was, now })
        writes.push((b) => b.update(ref, { ...change, ...stamp() }))
      }
      for (const { projectId: p, work } of plan.removed) {
        items.works.push({ p, id: work.id, was: stateOf(work), now: null })
        writes.push((b) => b.delete(inside(p, 'works', work.id)))
      }
      if (!writes.length) throw new Error('Nothing to change in these units')
      saveMaster(items, `Master Plan: ${label}`, writes)
      return items
    },
    /** Takes back what applyMaster returned, except what someone changed since. */
    undoMaster(items, label) {
      const plan = planMasterUndo(items, data())
      const writes = plan.trades.map(({ p, id, set, remove, change }) => (b) => {
        const ref = inside(p, 'trades', id)
        if (change?.contractorIds) change.contractorIds = change.contractorIds.filter((c) => !isDeleted(c))
        return remove ? b.delete(ref) : set ? b.set(ref, set) : b.update(ref, change)
      })
      for (const { p, id, was, now } of plan.works) {
        const ref = inside(p, 'works', id)
        // only what Apply can change: a colleague's change still on its way to this device is not overwritten
        const change = was && Object.fromEntries(['step', 'order', 'done', 'contractorIds', 'subs', 'subDone', 'irSubmitted', 'irApproved'].filter((k) => JSON.stringify(was[k]) !== JSON.stringify(now?.[k])).map((k) => [k, was[k] ?? deleteField()]))
        if (change?.contractorIds) change.contractorIds = change.contractorIds.filter((c) => !isDeleted(c))
        writes.push((b) => (!was ? b.delete(ref) : now ? b.update(ref, { ...change, ...stamp() }) : b.set(ref, { ...was, ...stamp() })))
      }
      if (writes.length) saveMaster(items, `undid Master Plan: ${label}`, writes)
      return plan
    },
    removeStep(p, w) {
      notApproved(w)
      const alone = !worksOf(p).some((x) => x.id !== w.id && x.unitId === w.unitId && x.tradeId === w.tradeId)
      if (alone) return saveWork(p, w, `removed step: ${where(p, w)}`, { step: '', done: false, ...(w.subs && { subs: deleteField(), subDone: deleteField() }), ...((w.irSubmitted || w.irApproved) && { irSubmitted: false, irApproved: false }) })
      save(p, `removed step: ${where(p, w)}`, (b) => b.delete(inside(p, 'works', w.id)))
    },
    removeCategory(p, unit, row) {
      row.steps.forEach(notApproved)
      save(p, `removed work: ${row.name} · ${unit.title}`, (b) => row.steps.forEach((s) => b.delete(inside(p, 'works', s.id))))
    },
    renameTrade(p, trade, text) {
      const name = free(named(text), tradesOf(p).filter((t) => t.id !== trade.id))
      save(p, `renamed ${trade.name} to ${name}`, (b) => b.update(inside(p, 'trades', trade.id), { name }))
    },
    /** ids: works in their new order. firestore.rules lets only an admin do this. */
    orderTrades(p, ids) {
      const all = tradesOf(p)
      const next = mergeOrder(all.map((t) => t.id), ids).map((id) => all.find((t) => t.id === id))
      const list = next.map((t, order) => ({ t, order })).filter(({ t, order }) => t.order !== order)
      if (list.length) save(p, 'new order of works', (b) => list.forEach(({ t, order }) => b.update(inside(p, 'trades', t.id), { order })))
    },
    setWeight(p, trade, value) {
      const weight = value === '' ? NaN : Number(value)
      if (!Number.isFinite(weight) || weight < 0) throw new Error('Enter 0 or more')
      save(p, `weight of ${trade.name}: ${weight}`, (b) => b.update(inside(p, 'trades', trade.id), { weight }))
    },

    // the day it was added is today's date on this device; nobody types it and nobody changes it
    addInvoice(p, fields, list) {
      const { code, name } = checkInvoice(fields, list)
      const blank = Object.fromEntries(STAGES.map(([id]) => [id, false]))
      save(p, `added invoice ${code}`, (b) => b.set(inside(p, 'invoices'), { code, name, ...blank, addedOn: todayIso(), ...stamp() }))
    },
    /** change: {code} or {name} */
    saveInvoice(p, invoice, change, list) {
      const { code, name } = checkInvoice({ ...invoice, ...change }, list.filter((i) => i.id !== invoice.id))
      const fields = { ...(change.code !== undefined && { code }), ...(change.name !== undefined && { name }) }
      save(p, `changed invoice ${invoice.code}${code === invoice.code ? '' : ' to ' + code}`, (b) =>
        b.update(inside(p, 'invoices', invoice.id), { ...fields, ...stamp() }))
    },
    // only the ticked stage, so a colleague's tick stays; an invoice with only the old status gets all of them once, to keep what it showed
    setInvoiceStage(p, invoice, stage, done) {
      const label = STAGES.find(([id]) => id === stage)[1]
      save(p, `invoice ${invoice.code}: ${label} ${done ? 'done' : 'not done'}`, (b) =>
        b.update(inside(p, 'invoices', invoice.id), { ...(!hasStages(invoice) && stagesOf(invoice)), [stage]: done, [stage + 'On']: done ? todayIso() : deleteField(), ...stamp() }))
    },
    removeInvoice: (p, invoice) => save(p, `removed invoice ${invoice.code}`, (b) => b.delete(inside(p, 'invoices', invoice.id))),

    /** no: its number, from nextNumber(); it keeps it. */
    addVo(p, value, no) {
      const text = checkVo(value)
      save(p, `added VO: ${short(text)}`, (b) => b.set(inside(p, 'vo'), { text, no, site: false, sd: false, qs: false, approved: false, addedOn: todayIso(), ...stamp() }))
    },
    saveVoText(p, vo, value) {
      const text = checkVo(value)
      save(p, `changed VO: ${short(text)}`, (b) => b.update(inside(p, 'vo', vo.id), { text, ...stamp() }))
    },
    setVoCheck(p, vo, check, done) {
      const over = VO_CHECKS.find(([id, , parts]) => id === check || parts?.some(([part]) => part === check))
      const [id, name, parts] = over
      const change = { [check]: done, [check + 'On']: done ? todayIso() : deleteField() }
      if (id !== check) {
        // one that was ticked before it had these boxes gets them all; otherwise only this one, as someone else may tick another
        if (vo[id] && !parts.some(([part]) => typeof vo[part] === 'boolean')) Object.assign(change, partsOf(vo, over), { [check]: done })
        change[id] = checksOf({ ...vo, ...change })[id]
      }
      const label = id === check ? name : `${name} ${parts.find(([part]) => part === check)[1]}`
      save(p, `VO ${short(vo.text)}: ${label} ${done ? 'done' : 'not done'}`, (b) => b.update(inside(p, 'vo', vo.id), { ...change, ...stamp() }))
    },
    removeVo: (p, vo) => save(p, `removed VO: ${short(vo.text)}`, (b) => b.delete(inside(p, 'vo', vo.id))),

    /** Where this person's calendar goes. History does not show the address: others may read it. */
    setGmail(kind, { id, name }, text) {
      const gmail = text.trim().toLowerCase()
      if (gmail && !EMAIL.test(gmail)) throw new Error('Check the Gmail address')
      save(null, `changed the calendar address of ${name}`, (b) => (gmail ? b.set(at('gmails', id), { kind, gmail }) : b.delete(at('gmails', id))))
    },

    addContractor(text, scopeText = '') {
      const name = free(named(text), alive(data().contractors))
      const scope = scopeText.trim()
      const ref = doc(collection(db, 'contractors'))
      save(null, `added contractor ${name}`, (b) => b.set(ref, { name, ...(scope && { scope }) }))
      added.set(ref.id, name)
      return ref.id
    },
    setScope: (contractor, text) =>
      save(null, `scope of work of ${contractor.name}: ${text.trim() || 'none'}`, (b) => b.update(at('contractors', contractor.id), { scope: text.trim() })),
    /** Hides a contractor and gives the unfinished works and the defaults to nextId, or to nobody. Admins only: it writes in every project. */
    removeContractor(contractor, nextId) {
      const { id, name } = contractor
      if (nextId && isDeleted(nextId)) throw new Error('This contractor was deleted. Choose another one')
      const next = nextId ? [nextId] : []
      const writes = data().projects.flatMap(({ id: p }) => [
        ...worksOf(p).filter((w) => !w.done && w.contractorIds.includes(id)).map((w) => (b) => b.update(inside(p, 'works', w.id), { contractorIds: replaced(w.contractorIds, id, next), ...stamp() })),
        ...tradesOf(p).filter((t) => t.contractorIds?.includes(id)).map((t) => (b) => b.update(inside(p, 'trades', t.id), { contractorIds: replaced(t.contractorIds, id, next) })),
      ])
      // the document stays: finished steps show its name. Without an address its calendar closes
      writes.push((b) => b.update(at('contractors', id), { deleted: true }), (b) => b.delete(at('gmails', id)))
      saveAll(null, `deleted contractor ${name}, works now with: ${contractorNames(next)}`, writes, (b, write) => write(b))
    },
    renameContractor(contractor, text) {
      const name = free(named(text), alive(data().contractors).filter((c) => c.id !== contractor.id))
      save(null, `renamed contractor ${contractor.name} to ${name}`, (b) => b.update(at('contractors', contractor.id), { name }))
    },
    addTeamName: (p, unit, field, text) => {
      const name = named(text)
      save(p, `added ${field === 'pm' ? 'project manager' : 'supervisor'} ${name} · ${unit.title}`, (b) => b.update(inside(p, 'units', unit.id), { [field]: arrayUnion(name) }))
    },
    removeTeamName: (p, unit, field, name) =>
      save(p, `removed ${field === 'pm' ? 'project manager' : 'supervisor'} ${name} · ${unit.title}`, (b) => b.update(inside(p, 'units', unit.id), { [field]: arrayRemove(name) })),

    addComment(p, { unitId, tradeId, text }) {
      const ref = inside(p, 'comments')
      save(p, `commented: ${text.slice(0, 60)} · ${unitName(p, unitId)}`, (b) => b.set(ref, { unitId, tradeId, text, ...author() }), ref.path)
    },
    deleteComment: (p, c) =>
      save(p, `deleted ${c.by === member.id ? 'a comment' : 'a comment by ' + c.name}: ${c.text.slice(0, 40)}`, (b) => b.delete(inside(p, 'comments', c.id))),
    sendChat(text) {
      const ref = doc(collection(db, 'chat'))
      onCommit({ checkPath: ref.path, label: 'chat message: ' + text.slice(0, 60), promise: setDoc(ref, { text, ...author() }), tell: ref.path })
    },
    deleteChat: (m) => onCommit({ checkPath: null, label: 'deleting a chat message', promise: deleteDoc(at('chat', m.id)) }),

    addMember: ({ id, ...fields }) => save(null, `added ${fields.name}: ${roleName(fields.role)}`, (b) => b.set(at('members', id), fields)),
    // only the changed field: sent late, it must not undo what another admin did meanwhile
    updateMember: (m, fields) =>
      save(null, fields.uid ? `gave ${m.name} a new password` : fields.role ? `made ${m.name} ${roleName(fields.role)}` : `switched ${fields.active ? 'on' : 'off'} ${m.name}`, (b) => b.update(at('members', m.id), fields)),

    /** Their comments and history stay, with their name. withRole: their role goes too, unless someone else has it. */
    async removePerson(person, withRole) {
      const [members, projects] = [await fromServer('members'), await fromServer('projects')]
      const role = withRole && person.role !== 'admin' && !members.some((m) => m.role === person.role && m.id !== person.id) && data().roles.find((r) => r.id === person.role)
      await saveNow(`removed ${person.name}${role ? ` and the role ${role.name}` : ''}`, (tx) => {
        for (const p of projects) if (p.people?.includes(person.id)) tx.update(at('projects', p.id), { people: arrayRemove(person.id) })
        tx.delete(at('gmails', person.id)).delete(at('members', person.id))
        if (role) tx.delete(at('roles', role.id))
      })
    },

    async addRole(text) {
      const name = named(text)
      const roles = await fromServer('roles')
      free(name, roles)
      const ref = doc(collection(db, 'roles'))
      await saveNow(`added role ${name}`, (tx) => tx.set(ref, { name, order: Math.max(...roles.map((r) => r.order)) + 1, rules: {} }))
      return ref.id
    },
    async renameRole(role, text) {
      const name = named(text)
      free(name, (await fromServer('roles')).filter((r) => r.id !== role.id))
      await saveNow(`renamed role ${role.name} to ${name}`, (tx) => tx.update(at('roles', role.id), { name }))
    },
    /** changes: {rule: on}. Only these are written, so two admins do not undo each other. */
    saveRules(role, changes) {
      const texts = (on) => RULES.filter((r) => changes[r.key] === on).map((r) => `switched ${on ? 'on' : 'off'} ${r.text}`)
      // an older role takes steps from works, and sub-steps from steps: store them, so changing one leaves the others as shown
      const stored = 'works' in changes || 'steps' in changes ? { steps: role.rules.steps === true, subSteps: role.rules.subSteps === true, ...changes } : changes
      const fields = Object.fromEntries(Object.entries(stored).map(([key, on]) => ['rules.' + key, on]))
      return saveNow(`${role.name}: ${[...texts(false), ...texts(true)].join(', ')}`, (tx) => tx.update(at('roles', role.id), fields))
    },
    async removeRole(role) {
      const users = (await fromServer('members')).filter((m) => m.role === role.id).map((m) => m.name)
      if (users.length) throw new Error('Still used by ' + users.sort().join(', '))
      await saveNow(`removed role ${role.name}`, (tx) => tx.delete(at('roles', role.id)))
    },
    // one person at a time, so two admins do not undo each other
    setOnProject: (project, person, on) =>
      save(project.id, on ? `added ${person.name} to ${project.name}` : `took ${person.name} off ${project.name}`, (b) =>
        b.update(at('projects', project.id), { people: on ? arrayUnion(person.id) : arrayRemove(person.id) })),

    saveProject: (project, fields) =>
      save(project.id, `updated project ${fields.name ?? project.name}`, (b) => b.update(at('projects', project.id), fields)),
    setImage: (p, slot, image) => save(p, `changed ${slot}`, (b) => b.set(inside(p, 'images', slot), { data: image, updatedAt: serverTimestamp() })),
    createProject({ project, image, units, tradeNames }) {
      const ref = doc(collection(db, 'projects'))
      const sets = [
        [ref, { createdBy: member.id, people: member.role === 'admin' ? [] : [member.id], ...project }],
        [inside(ref.id, 'images', 'plan'), { data: image, updatedAt: serverTimestamp() }],
      ]
      const trades = tradeNames.map((name, order) => [inside(ref.id, 'trades'), { name, weight: 1, order }])
      for (const u of units) {
        const unit = inside(ref.id, 'units')
        sets.push([unit, { building: '', title: u.label, mock: false, pm: [], sup: [], ...u }])
        trades.forEach(([trade]) => sets.push([inside(ref.id, 'works'), newWork(unit.id, trade.id, '', 0)]))
      }
      saveAll(ref.id, `created project ${project.name}`, [...sets.slice(0, 2), ...trades, ...sets.slice(2)], (b, [r, d]) => b.set(r, d))
      return ref.id
    },
    // needs a connection: it must see everything that is on the server
    async deleteProject(project) {
      for (const part of PARTS) {
        const { docs } = await getDocsFromServer(collection(db, 'projects', project.id, part))
        for (const list of chunks(docs)) {
          const batch = writeBatch(db)
          list.forEach((d) => batch.delete(d.ref))
          await whileOnline(() => batch.commit())
        }
      }
      const batch = writeBatch(db)
      batch.delete(at('projects', project.id))
      batch.set(doc(collection(db, 'log')), { projectId: project.id, text: `deleted project ${project.name}`, ...author() })
      await whileOnline(() => batch.commit())
    },
  }
}
