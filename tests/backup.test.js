import { expect, test } from 'vitest'
import { Timestamp } from 'firebase/firestore'
import { checkBackup, decodeDocs, encodeDocs } from '../src/logic/backup.js'

const project = { name: 'One', description: '', unitWord: 'villa', people: ['a@b.co'], createdBy: 'a@b.co', planWidth: 700, planHeight: 400 }
const docs = [
  { path: 'projects/p1', data: project },
  { path: 'projects/p1/comments/c', data: { unitId: 'u', tradeId: null, by: 'a@b.co', name: 'Ann', text: 'ملاحظة', at: Timestamp.fromMillis(1700000000123) } },
]
const file = (change) => JSON.stringify({ ...encodeDocs(docs), ...change })

test('encoding then decoding gives the same documents', () => {
  const { ok, backup } = checkBackup(file())
  expect(ok).toBe(true)
  expect(decodeDocs(backup)).toEqual(docs)
})
test.each([
  ['not JSON', '<html>'],
  ['nothing', 'null'],
  ['another version', file({ version: 2 })],
  ['no version', file({ version: undefined })],
  ['no documents', file({ docs: [] })],
  ['an unknown collection', file({ docs: [{ path: 'secrets/x', data: {} }] })],
  ['an unknown part of a project', file({ docs: [{ path: 'projects/p/secrets/x', data: {} }] })],
  ['a path that is no document', file({ docs: [{ path: 'projects', data: {} }] })],
  ['a document without data', file({ docs: [{ path: 'projects/p' }] })],
])('refuses %s', (_, text) => {
  expect(checkBackup(text)).toEqual({ ok: false, error: expect.stringMatching(/backup/) })
})

const one = (path, data) => checkBackup(file({ docs: [{ path, data }] }))
const work = { unitId: 'u', tradeId: 't', step: '', order: 0, contractorIds: [], done: false, start: null, deadline: '2026-12-20', postponed: 0, note: '' }
test.each([
  ['a project without a name', 'projects/p', {}],
  ['people that are not a list', 'projects/p', { ...project, people: 'a' }],
  ['a project with no list of people', 'projects/p', { ...project, people: undefined }],
  ['a role whose rules are a list', 'roles/r', { name: 'R', order: 1, rules: [] }],
  ['a rule that is neither on nor off', 'roles/r', { name: 'R', order: 1, rules: { chat: 'yes' } }],
  ['a person without a role', 'members/a@b.co', { uid: 'u', name: 'A', active: true }],
  ['a person without an account ID', 'members/a@b.co', { name: 'A', role: 'admin', active: true }],
  ['a unit without a place on the plan', 'projects/p/units/u', { label: '1', title: '1', building: '', mock: false, pm: [], sup: [], rect: {} }],
  ['a weight below 0', 'projects/p/trades/t', { name: 'T', weight: -1, order: 0 }],
  ['a deadline that is no date', 'projects/p/works/w', { ...work, deadline: 'soon' }],
  ['an IR that is neither yes nor no', 'projects/p/works/w', { ...work, irSubmitted: 'yes' }],
  ['an invoice with an unknown status', 'projects/p/invoices/i', { code: 'A', name: 'B', status: 'paid' }],
  ['an invoice without a code', 'projects/p/invoices/i', { name: 'B', status: 'finished' }],
  ['an invoice stage that is neither done nor not', 'projects/p/invoices/i', { code: 'A', name: 'B', head: 'yes' }],
  ['an invoice added on a day that is no date', 'projects/p/invoices/i', { code: 'A', name: 'B', addedOn: '18/12/2026' }],
  ['an invoice added on no day', 'projects/p/invoices/i', { code: 'A', name: 'B', addedOn: null }],
  ['an invoice ticked on a day that is no date', 'projects/p/invoices/i', { code: 'A', name: 'B', sub: true, subOn: 'today' }],
  ['a VO without text', 'projects/p/vo/v', { site: false, sd: false, qs: false, approved: false }],
  ['a VO with a check missing', 'projects/p/vo/v', { text: 'T', site: false, sd: false, qs: false }],
  ['a VO ticked on a day that is no date', 'projects/p/vo/v', { text: 'T', site: true, sd: false, qs: false, approved: false, siteOn: 'today' }],
  ['a VO with a box that is no yes or no', 'projects/p/vo/v', { text: 'T', site: false, sd: false, qs: false, approved: false, qsSub: 1 }],
  ['a VO added on a day that is no date', 'projects/p/vo/v', { text: 'T', site: false, sd: false, qs: false, approved: false, addedOn: 'today' }],
  ['a start date that is no date', 'projects/p/works/w', { ...work, start: 'Monday' }],
  ['a calendar address that is no text', 'gmails/c', { kind: 'contractor', gmail: 5 }],
  ['a calendar address of an unknown kind', 'gmails/c', { kind: 'x', gmail: 'a@b.co' }],
  ['a sub-step without a proper name', 'projects/p/works/w', { ...work, subs: { a: { name: 5, order: 0 } } }],
  ['a list inside a list', 'projects/p/works/w', { ...work, extra: [[1]] }],
  ['a field name the database keeps for itself', 'projects/p/works/w', { ...work, __x__: 1 }],
  ['a comment without a time', 'projects/p/comments/c', { unitId: 'u', tradeId: null, by: 'a', name: 'A', text: 'hi', at: null }],
  ['an item over the size limit', 'projects/p/images/plan', { data: 'x'.repeat(1_048_000) }],
  ['a name the database does not allow', 'contractors/..', { name: 'A' }],
])('refuses %s before anything is written, and names the item', (_, path, data) => {
  const { ok, error } = one(path, data)
  expect(ok).toBe(false)
  expect(error).toContain(path)
})
test('accepts roles, and people with any role', () => {
  expect(one('roles/r', { name: 'R', order: 1, rules: { chat: true, tick: false } }).ok).toBe(true)
  expect(one('members/a@b.co', { uid: 'u', name: 'A', role: 'x1', active: true }).ok).toBe(true)
})
test('a file from before roles gets one list of people per project', () => {
  const { people, createdBy, ...old } = project
  const { ok, backup } = checkBackup(file({ docs: [
    { path: 'projects/p', data: { ...old, managers: ['a@b.co', 'gone@b.co'], supervisors: ['s@b.co'] } },
    { path: 'members/a@b.co', data: { uid: 'u', name: 'A', role: 'manager', active: true } },
    { path: 'members/s@b.co', data: { uid: 's', name: 'S', role: 'supervisor', active: true } },
  ] }))
  expect(ok).toBe(true)
  expect(backup.docs[0].data).toEqual({ ...old, people: ['a@b.co', 's@b.co'] })
})
test('accepts IR ticks, invoices and calendar addresses', () => {
  expect(one('projects/p/works/w', { ...work, irSubmitted: true, irApproved: false }).ok).toBe(true)
  expect(one('projects/p/invoices/i', { code: 'A', name: 'B', status: 'submitted' }).ok).toBe(true)
  expect(one('projects/p/invoices/i', { code: 'A', name: 'B', head: true, prep: false, sub: false, appr: false, addedOn: '2026-12-20' }).ok).toBe(true)
  expect(one('gmails/a@b.co', { kind: 'person', gmail: 'a@b.co' }).ok).toBe(true)
})
test('accepts a good work, with or without a start date, also from before the field', () => {
  expect(one('projects/p/works/w', work).ok).toBe(true)
  expect(one('projects/p/works/w', { ...work, start: '2026-12-01' }).ok).toBe(true)
  const { start, ...old } = work
  expect(one('projects/p/works/w', old).ok).toBe(true)
})
test('accepts a VO with or without the day it was added, in any language', () => {
  const vo = { text: 'تعديل', site: true, sd: false, qs: false, approved: true }
  expect(one('projects/p/vo/v', vo).ok).toBe(true)
  expect(one('projects/p/vo/v', { ...vo, addedOn: '2026-12-20' }).ok).toBe(true)
})
test('the VO list and the checklist come back from a backup unchanged', () => {
  const docs = [
    { path: 'projects/p', data: project },
    { path: 'projects/p/vo/v', data: { text: 'T', site: true, sd: false, qs: true, approved: false, siteOn: '2026-12-20', qsOn: '2026-12-21', sdSite: true, sdSiteOn: '2026-12-21', qsSite: false, sdSub: true, sdSubOn: '2026-12-21', sdAppr: false, sub: true, subOn: '2026-12-22', addedOn: '2026-12-20' } },
    { path: 'projects/p/invoices/i', data: { code: 'A', name: 'B', head: true, prep: true, sub: false, appr: false, prepOn: '2026-12-20', addedOn: '2026-12-19' } },
    { path: 'projects/p/invoices/old', data: { code: 'C', name: 'D', status: 'approved' } },
  ]
  const { ok, backup } = checkBackup(JSON.stringify(encodeDocs(docs)))
  expect(ok).toBe(true)
  expect(decodeDocs(backup)).toEqual(docs)
})
