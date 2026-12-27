import { sameIds } from './contractors.js'
import { same } from './everywhere.js'
import { keyOf, reordered, ticksOf } from './master.js'
import { hasIr, neededSubs, subsOf } from './progress.js'

/** What `now` has and `old` has not, with what is around it. */
const additions = (old, now) =>
  now.flatMap((n) => {
    const node = old.find((o) => o.id === n.id)
    if (!node) return [n]
    const items = additions(node.items, n.items)
    return items.length ? [{ ...n, items }] : []
  })

/** 'First fix › Pipes' for everything at the ends of the tree. */
const ends = (nodes) => nodes.flatMap((n) => (n.items.length ? ends(n.items).map((x) => n.name + ' › ' + x) : [n.name]))

/** Whether fewer than half of the project's units that have the work (or the step) have this in it: then it is a unit's own. */
function ownIn(works) {
  const seen = new Map()
  const key = (...names) => names.map((n) => n.trim().toLowerCase()).join('\n')
  const see = (k, unit) => seen.set(k, (seen.get(k) ?? new Set()).add(unit))
  for (const w of works) {
    see(w.tradeId, w.unitId)
    if (!w.step) continue
    see(w.tradeId + '\n' + key(w.step), w.unitId)
    for (const s of subsOf(w)) see(w.tradeId + '\n' + key(w.step, s.name), w.unitId)
  }
  const rare = (part, whole) => seen.get(part).size * 2 < seen.get(whole).size
  return {
    step: (w) => w.step !== '' && rare(w.tradeId + '\n' + key(w.step), w.tradeId),
    sub: (w, s) => rare(w.tradeId + '\n' + key(w.step, s.name), w.tradeId + '\n' + key(w.step)),
  }
}

/**
 * What a changed master plan comes to in the chosen units. Nothing is written here.
 * targets: a Set of 'project/unit'. choices: {key of a note: true} where the answer is to change those units too.
 * Returns {hits, notes, trades, works, removed, moves, defaults, finished, ticks, opens}:
 *   hits    key of a change > {places, ticks}
 *   notes   units that differ: {key, kind, path, names, places}. own, missing, order and contractor are questions; the others only tell
 *   trades  {projectId, trade, name, order, remove, contractorIds}; trade is null for a new one
 *   works   {projectId, unitId, tradeName, work, step, order, subs, done, contractorIds}; work is null for a new one
 *           contractorIds, in both, only when they change
 *   moves   [{key, name, from, to, places}]: who is replaced by whom, and where
 *   defaults [{key, name, project, from, to}]: projects whose own default changes
 *   finished how many finished steps keep another contractor
 *   removed {projectId, work}
 */
export function planMaster({ before, after, data: { projects, units, trades, works }, targets, choices = {} }) {
  const hits = new Map()
  const notes = new Map()
  const out = { trades: [], works: [], removed: [], defaults: [], finished: 0 }
  const moves = new Map()

  const hit = (kind, ids, place, ticks = 0) => {
    const key = keyOf(kind, ids)
    if (!hits.has(key)) hits.set(key, { places: new Set(), ticks: 0 })
    hits.get(key).places.add(place)
    hits.get(key).ticks += ticks
  }
  const hitAll = (nodes, ids, place) => nodes.forEach((n) => {
    hit('add', [...ids, n.id], place)
    hitAll(n.items, [...ids, n.id], place)
  })
  /** Returns whether the answer is to change this unit too. */
  const note = (kind, at, names = []) => {
    const key = keyOf(kind, at.ids)
    if (!notes.has(key)) notes.set(key, { key, kind, path: at.path, names: new Set(), places: new Set() })
    names.forEach((n) => notes.get(key).names.add(n))
    notes.get(key).places.add(at.place)
    return choices[key] === true
  }
  const inside = (at, node) => ({ ...at, ids: [...at.ids, node.id], path: [...at.path, node.name] })

  /** The new order of a list, or the same list when it stays. nodeOf: the old master item of an entry. */
  function arrange(list, old, now, at, nodeOf) {
    if (!reordered(old, now)) return list
    const rank = (e) => {
      const i = now.findIndex((n) => (nodeOf(e) ? n.id === nodeOf(e).id : same(n.name, e.name)))
      return i < 0 ? now.length : i
    }
    const sorted = [...list].sort((a, b) => rank(a) - rank(b))
    if (sorted.every((e, i) => e === list[i])) return list
    const was = list.map((e) => old.indexOf(nodeOf(e))).filter((i) => i >= 0)
    if (was.some((x, i) => i > 0 && x < was[i - 1]) && !note('order', at)) return list
    hit('order', at.ids, at.place)
    sorted.forEach((e, i) => (e.order = i))
    return sorted
  }

  /** Steps of a work, or sub-steps of a step: entries {was, name, …} of one unit, changed as the master was. */
  function level(entries, old, now, at, { strip, make, inner, locked }) {
    const nodes = new Map(entries.map((e) => [e, old.find((o) => same(o.name, e.was))]))
    const list = entries.filter((e) => {
      const node = nodes.get(e)
      return !node || now.some((n) => n.id === node.id) || strip(e, inside(at, node))
    })
    for (const e of list) {
      const node = nodes.get(e)
      const to = node && now.find((n) => n.id === node.id)
      if (!to) continue
      if (to.name !== node.name && e.name !== to.name) {
        // someone gave this unit the new name meanwhile
        if (list.some((x) => x !== e && !nodes.get(x) && same(x.name, to.name))) note('taken', inside(at, to))
        else {
          e.name = to.name
          hit('rename', [...at.ids, to.id], at.place)
        }
      }
      inner?.(e, node.items, to.items, inside(at, to))
    }
    for (const n of now) {
      const node = old.find((o) => o.id === n.id)
      const there = list.find((e) => (node ? nodes.get(e) === node : same(e.name, n.name)))
      if (there) {
        if (!node) inner?.(there, [], n.items, inside(at, n))
        continue
      }
      const items = node ? additions(node.items, n.items) : n.items
      if (node && (!items.length || !note('missing', inside(at, n), ends(items)))) continue
      if (locked) {
        note('approved', at, [n.name])
        continue
      }
      list.push(make(n, items))
      hitAll([{ ...n, items }], at.ids, at.place)
    }
    return arrange(list, old, now, at, (e) => nodes.get(e))
  }

  const newSub = (n) => ({ id: null, was: '', name: n.name, done: false })
  const newStep = (n, items) => ({ work: null, was: '', name: n.name, subs: items.map(newSub) })
  const entryOf = (work) => ({ work, was: work.step, name: work.step, order: work.order, subs: subsOf(work).map((s) => ({ ...s, was: s.name })) })
  /** What stays has its number; new ones come after it. */
  const numbered = (list) => {
    let last = Math.max(-1, ...list.map((e) => e.order ?? -1))
    return list.map((e) => ({ ...e, order: e.order ?? ++last }))
  }

  /** Writes down how the steps of one work in one unit end up. gone: the work itself was deleted. */
  function settle(place, tradeName, docs, list, gone) {
    const blank = docs.find((d) => !d.step)
    const first = list.find((e) => !e.work)
    if (blank && first) Object.assign(first, { work: blank, order: first.order ?? blank.order }) // keeps its contractor and dates
    const used = new Set(list.map((e) => e.work))
    let rest = docs.filter((d) => !used.has(d) && (d !== blank || gone))
    if (!gone && !list.length && !blank && rest.length) { // its last step went: a work without steps again
      const last = rest.at(-1)
      rest = rest.filter((d) => d !== last)
      list = [{ work: last, name: '', order: last.order, subs: [] }]
    }
    rest.forEach((work) => out.removed.push({ projectId: place.p, work }))
    for (const { work, name: step, order, subs: raw } of numbered(list)) {
      const subs = numbered(raw).map(({ id, name, order, done }) => ({ id, name, order, done }))
      const old = work ? subsOf(work) : []
      const subsChanged = subs.length !== old.length || subs.some((s, i) => s.id !== old[i].id || s.name !== old[i].name || s.order !== old[i].order)
      const done = !work || !step || !work.step ? false : neededSubs(subs).length ? neededSubs(subs).every((s) => s.done) : work.done
      if (work && step === work.step && order === work.order && !subsChanged) continue
      out.works.push({ projectId: place.p, unitId: place.u, tradeName, work, step, order, subs, done })
    }
  }

  for (const { id: p } of projects) {
    const chosen = units[p].filter((u) => targets.has(p + '/' + u.id))
    if (!chosen.length) continue
    const own = ownIn(works[p])
    const docsOf = (trade, unitId) => (trade ? works[p].filter((w) => w.unitId === unitId && w.tradeId === trade.id).sort((a, b) => a.order - b.order) : [])
    const tradeOf = (name) => trades[p].find((t) => same(t.name, name))
    const placeOf = (u) => p + '/' + u.id

    /** Whether something is left of a deleted step: only what is the unit's own, and only when the answer is to keep it. */
    const strip = (e, at, named, root = at) => {
      if (e.work.irApproved) { // what was inspected stays, as in the popups of the unit
        note('kept', root, [e.name])
        return true
      }
      const whole = !named && own.step(e.work)
      const kept = whole ? e.subs : e.subs.filter((s) => own.sub(e.work, s))
      const stays = (whole || kept.length > 0) && !note('own', root, whole ? [e.name] : kept.map((s) => s.name))
      const left = stays ? (whole ? ticksOf(e.work) : kept.filter((s) => s.done).length) : 0
      hit('remove', root.ids, root.place, ticksOf(e.work) - left)
      if (stays) e.subs = kept
      return stays
    }
    const inner = (e, old, now, at) => {
      e.subs = level(e.subs, old, now, at, {
        strip: (s, where) => { hit('remove', where.ids, where.place, s.done ? 1 : 0); return false },
        make: newSub,
        locked: e.work?.irApproved === true,
      })
    }

    const renamed = new Map() // trade > its new name
    for (const item of after) {
      const old = before.find((o) => o.id === item.id)
      const trade = old && item.name !== old.name && tradeOf(old.name)
      if (!trade || !chosen.some((u) => docsOf(trade, u.id).length)) continue
      const other = trades[p].find((t) => t.id !== trade.id && same(t.name, item.name))
      const node = other && before.find((o) => same(o.name, other.name))
      const at = { ids: [item.id], path: [item.name] }
      if (other && !after.some((n) => n.id === node?.id && !same(n.name, node.name))) {
        chosen.forEach((u) => note('taken', { ...at, place: placeOf(u) }))
        continue
      }
      renamed.set(trade.id, item.name)
      // the name belongs to the project, so units that were not chosen get it too
      for (const u of units[p].filter((x) => docsOf(trade, x.id).length)) {
        hit('rename', [item.id], placeOf(u))
        if (!targets.has(placeOf(u))) note('outside', { ...at, place: placeOf(u) })
      }
    }

    const fresh = new Set()
    for (const u of chosen) {
      const at = { ids: [], path: [], place: placeOf(u) }
      const place = { p, u: u.id }
      for (const node of before.filter((o) => !after.some((n) => n.id === o.id))) {
        const docs = docsOf(tradeOf(node.name), u.id)
        const root = inside(at, node)
        if (docs.length) settle(place, node.name, docs, docs.map(entryOf).filter((e) => strip(e, root, false)), true)
      }
      for (const item of after) {
        const old = before.find((o) => o.id === item.id)
        const trade = tradeOf(old?.name ?? item.name)
        const docs = docsOf(trade, u.id)
        const name = renamed.get(trade?.id) ?? trade?.name ?? item.name
        if (docs.length) {
          settle(place, name, docs, level(docs.filter((d) => d.step).map(entryOf), old?.items ?? [], item.items, inside(at, item), { strip: (e, where) => strip(e, where, true), make: newStep, inner }), false)
          continue
        }
        const items = old ? additions(old.items, item.items) : item.items
        if (old && (!items.length || !note('missing', inside(at, item), ends(items)))) continue
        if (!trade) fresh.add(name)
        hitAll([{ ...item, items }], [], at.place)
        settle(place, name, [], items.length ? items.map((n) => newStep(n, n.items)) : [{ work: null, name: '', subs: [] }], false)
      }
    }

    // the works themselves: names and order are shared by the whole project
    const gone = new Set(out.removed.map((r) => r.work))
    const empty = (t) => works[p].some((w) => w.tradeId === t.id) && works[p].every((w) => w.tradeId !== t.id || gone.has(w))
    const list = [...trades[p].filter((t) => !empty(t)).map((trade) => ({ trade, was: trade.name, name: renamed.get(trade.id) ?? trade.name, order: trade.order })),
      ...[...fresh].map((name) => ({ trade: null, was: '', name }))]
    const nodeOf = (e) => (e.trade ? before.find((o) => same(o.name, e.was)) : undefined)
    const sorted = chosen.map((u) => arrange(list, before, after, { ids: [], path: [], place: placeOf(u) }, nodeOf)).at(-1)
    for (const { trade, name, order } of numbered(sorted))
      if (!trade || name !== trade.name || order !== trade.order) out.trades.push({ projectId: p, trade, name, order })
    trades[p].filter(empty).forEach((trade) => out.trades.push({ projectId: p, trade, remove: true }))

    // contractors: what is not finished moves, what is finished keeps its own as history
    const nameNow = (t) => renamed.get(t.id) ?? t.name
    for (const x of out.works.filter((x) => x.projectId === p && !x.work)) {
      const ids = trades[p].find((t) => nameNow(t) === x.tradeName)?.contractorIds
      if (ids?.length) x.contractorIds = ids
    }
    for (const item of after.filter((n) => n.pick)) {
      const trade = tradeOf(before.find((o) => o.id === item.id)?.name ?? item.name)
      const name = trade ? nameNow(trade) : item.name
      const was = trade?.contractorIds ?? []
      const key = keyOf('contractor', [item.id])
      for (const u of chosen) {
        const planned = out.works.filter((x) => x.projectId === p && x.unitId === u.id && x.tradeName === name)
        const others = docsOf(trade, u.id).filter((w) => !gone.has(w) && !planned.some((x) => x.work === w))
          .map((work) => ({ projectId: p, unitId: u.id, tradeName: name, work, step: work.step, order: work.order, subs: subsOf(work), done: work.done }))
        const other = [...planned, ...others].filter((x) => !x.work || !sameIds(x.work.contractorIds, item.pick))
        const open = other.filter((x) => !x.done)
        out.finished += other.filter((x) => x.done && x.work.contractorIds.length).length
        const theirs = open.filter((x) => x.work?.contractorIds.length && !sameIds(x.work.contractorIds, was))
        const at = inside({ ids: [], path: [], place: placeOf(u) }, item)
        const all = !theirs.length || note('contractor', at, theirs.flatMap((x) => x.work.contractorIds))
        for (const x of all ? open : open.filter((x) => !theirs.includes(x))) {
          const from = x.work?.contractorIds ?? []
          const id = [key, ...from].join('\n')
          if (!moves.has(id)) moves.set(id, { key: id, name: item.name, from, to: item.pick, places: new Set() })
          moves.get(id).places.add(at.place)
          hit('contractor', [item.id], at.place)
          x.contractorIds = item.pick
          if (x.work && !planned.includes(x)) out.works.push(x)
        }
      }
      // the default of the project changes only when no unit with this work was left out
      if (sameIds(was, item.pick) || units[p].some((u) => !targets.has(placeOf(u)) && docsOf(trade, u.id).length)) continue
      let entry = out.trades.find((t) => t.projectId === p && (trade ? t.trade === trade : same(t.name, item.name)))
      if (entry?.remove || (!entry && !trade)) continue
      if (!entry) out.trades.push((entry = { projectId: p, trade, name: trade.name, order: trade.order }))
      entry.contractorIds = item.pick
      out.defaults.push({ key, name: item.name, project: p, from: was, to: item.pick })
    }

    // the inspection boxes belong to these two names
    for (const w of works[p]) {
      const t = trades[p].find((x) => x.id === w.tradeId)
      const step = out.works.find((x) => x.work === w)?.step ?? w.step
      if (t && step && !gone.has(w) && hasIr(t.name, w.step) && !hasIr(renamed.get(t.id) ?? t.name, step)) note('ir', { ids: [], path: [], place: p + '/' + w.unitId })
    }
  }

  return {
    ...out,
    hits,
    moves: [...moves.values()].map((m) => ({ ...m, places: [...m.places] })),
    notes: [...notes.values()].map((n) => ({ ...n, names: [...n.names], places: [...n.places] })),
    ticks: [...hits.values()].reduce((sum, h) => sum + h.ticks, 0),
    // ticked before, and open because something was added inside
    opens: out.works.filter((x) => x.work?.done && !x.done && x.step).length,
  }
}
