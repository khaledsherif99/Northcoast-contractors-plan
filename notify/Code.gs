/**
 * Every day at about 10:00 in Cairo: tells everyone who turned it on what is late or due in their projects.
 * At once: tells them of a new chat message or comment, when the app of the person who wrote it calls doPost.
 * Runs in the Google account that owns the Firebase project. Setup: docs/notifications-setup.md
 * It reads the database and changes nothing in it, except removing devices that no longer exist.
 */
const FIREBASE_PROJECT = 'scas-d4644' // the project ID, from Firebase → Project settings
const HOUR = 10
const ZONE = 'Africa/Cairo'
const NEW = 10 * 60 * 1000 // a message older than this is not announced any more

// ---- What each person is told

const isDay = (text) => /^\d{4}-\d\d-\d\d$/.test(text) && !Number.isNaN(Date.parse(text))

/** With sub-steps, their ticks alone say whether a step is done, as in the app: all but the approval of the IR. */
function isDone(work) {
  const subs = Object.entries(work.subs || {}).filter(([, sub]) => sub.name)
  const needed = subs.filter(([, sub]) => !/^\s*IR\s+approv(e|ed|al)\s*$/i.test(sub.name))
  return subs.length ? (needed.length ? needed : subs).every(([id]) => (work.subDone || []).includes(id)) : work.done === true
}

/** The same rule as dueStatus in src/logic/dates.js. */
function statusOf(work, today) {
  if (isDone(work) || !isDay(work.deadline) || (work.start && work.start > today)) return null
  const left = Math.round((Date.parse(work.deadline) - Date.parse(today)) / 864e5)
  return left < 0 ? 'late' : left === 0 ? 'today' : left <= 3 ? 'soon' : null
}

/** The role of someone who may use the app now */
function roleOf(by, { members, roles }) {
  const member = members.find((m) => m.id === by && m.active === true)
  return member && roles.find((r) => r.id === member.role)
}
const may = (role, rule) => role.id === 'admin' || (role.rules || {})[rule] === true
const inProject = (role, by, project) => may(role, 'allProjects') || (project.people || []).includes(by)

/** [{token, title, body}], one for each device */
function messages({ devices, members, roles, projects, units, works }, today) {
  const lines = new Map(projects.map((p) => {
    const count = { late: 0, today: 0, soon: 0 }
    const here = new Set(units[p.id].map((u) => u.id))
    for (const w of works[p.id]) if (here.has(w.unitId) && statusOf(w, today)) count[statusOf(w, today)]++
    const text = [count.late && `${count.late} late`, count.today && `${count.today} due today`, count.soon && `${count.soon} due within 3 days`].filter(Boolean).join(', ')
    return [p.id, text && `${p.name}: ${text}`]
  }))
  return devices.flatMap(({ id, by }) => {
    const role = roleOf(by, { members, roles })
    if (!role) return []
    const mine = projects.filter((p) => inProject(role, by, p))
    if (!mine.length) return []
    const said = mine.map((p) => lines.get(p.id)).filter(Boolean)
    return [{ token: id, title: 'SCAS: today', body: said.join('\n') || 'Nothing is late or due in the next 3 days.' }]
  })
}

// ---- Reading and sending

/** As the owner of the project, or as the person whose sign-in is given: then firestore.rules decide. */
function request(method, url, body, idToken) {
  for (let wait = 1000; ; wait *= 2) {
    const answer = UrlFetchApp.fetch(url, {
      method, contentType: 'application/json', muteHttpExceptions: true,
      headers: idToken ? { Authorization: 'Bearer ' + idToken } : { Authorization: 'Bearer ' + ScriptApp.getOAuthToken(), 'x-goog-user-project': FIREBASE_PROJECT },
      ...(body && { payload: JSON.stringify(body) }),
    })
    const code = answer.getResponseCode()
    const text = answer.getContentText()
    if (code < 300) return { code, data: text ? JSON.parse(text) : null }
    if ((code !== 429 && code < 500) || wait > 4000) return { code, text }
    Utilities.sleep(wait)
  }
}

/** Anything but a good answer stops the run: it must never look like an empty list. */
function must(answer, what) {
  if (answer.data === undefined) throw new Error(`${what}: ${answer.code} ${String(answer.text).slice(0, 300)}`)
  return answer.data
}

function plain(v) {
  if ('arrayValue' in v) return (v.arrayValue.values || []).map(plain)
  if ('mapValue' in v) return fieldsOf(v.mapValue)
  if ('nullValue' in v) return null
  return Object.values(v)[0]
}
const fieldsOf = (x) => Object.fromEntries(Object.entries(x.fields || {}).map(([k, v]) => [k, plain(v)]))
const toItem = (d) => ({ id: decodeURIComponent(d.name.slice(d.name.lastIndexOf('/') + 1)), ...fieldsOf(d) })

const documents = () => `https://firestore.googleapis.com/v1/projects/${FIREBASE_PROJECT}/databases/(default)/documents`

/** null when it is not there */
function readOne(...path) {
  const answer = request('get', `${documents()}/${path.map(encodeURIComponent).join('/')}`)
  return answer.code === 404 ? null : toItem(must(answer, 'Reading ' + path[path.length - 2]))
}

function readList(path, fields) {
  const list = []
  let token = ''
  do {
    const data = must(request('get', `${documents()}/${path}?pageSize=300${fields.map((f) => '&mask.fieldPaths=' + f).join('')}${token && '&pageToken=' + encodeURIComponent(token)}`), 'Reading ' + path)
    list.push(...(data.documents || []).map(toItem))
    token = data.nextPageToken || ''
  } while (token)
  return list
}

/** Only works with a deadline */
function readWorks(project) {
  const answer = must(request('post', `${documents()}/projects/${encodeURIComponent(project)}:runQuery`, { structuredQuery: {
    from: [{ collectionId: 'works' }],
    where: { fieldFilter: { field: { fieldPath: 'deadline' }, op: 'GREATER_THAN', value: { stringValue: '' } } },
    select: { fields: ['unitId', 'done', 'start', 'deadline', 'subs', 'subDone'].map((fieldPath) => ({ fieldPath })) },
  } }), 'Reading works')
  if (!Array.isArray(answer) || answer.some((a) => a.error)) throw new Error('Reading failed halfway')
  return answer.filter((a) => a.document).map((a) => toItem(a.document))
}

function send({ token, hours, ...data }) {
  return request('post', `https://fcm.googleapis.com/v1/projects/${FIREBASE_PROJECT}/messages:send`, {
    message: { token, data, webpush: { headers: { TTL: String((hours || 8) * 60 * 60), Urgency: 'high' } } },
  })
}

/** Returns how many were sent. */
function deliver(list) {
  let sent = 0
  const refused = []
  for (const message of list) {
    const { code, text } = send(message)
    if (code < 300) sent++
    // the app was removed from that phone, or notifications were switched off
    else if (code === 404 && /UNREGISTERED/.test(text)) request('delete', `${documents()}/devices/${encodeURIComponent(message.token)}`)
    else refused.push(`${code} ${String(text).slice(0, 200)}`)
  }
  return { sent, refused }
}

// ---- A new message

/** The app asks more than once when the connection is bad: only the first counts. */
function first(path) {
  const lock = LockService.getScriptLock()
  lock.waitLock(20000)
  try {
    const told = CacheService.getScriptCache()
    if (told.get(path)) return false
    told.put(path, '1', 3600)
    return true
  } finally {
    lock.releaseLock()
  }
}

function announce(path, idToken) {
  const [, project, id] = /^(?:chat|projects\/([^/]+)\/comments)\/([^/]+)$/.exec(path) || []
  if (!id || !idToken) return
  // read as the person who asks: whoever may not see it gets nothing sent
  const answer = request('get', `${documents()}/${path.split('/').map(encodeURIComponent).join('/')}`, null, idToken)
  if (!answer.data) return
  const { by, name, text, at, unitId, tradeId } = toItem(answer.data)
  if (Date.now() - Date.parse(at) > NEW || !first(path)) return

  const devices = readList('devices', ['by']).filter((d) => d.by !== by)
  if (!devices.length) return
  const people = { members: readList('members', ['role', 'active']), roles: readList('roles', ['rules']) }
  const about = project && readOne('projects', project)
  if (project && !about) return
  const unit = project && readOne('projects', project, 'units', unitId)
  const trade = project && tradeId && readOne('projects', project, 'trades', tradeId)
  const place = project && [about.name, unit && unit.title, trade && trade.name].filter(Boolean).join(', ')
  const { sent, refused } = deliver(devices.filter((d) => {
    const role = roleOf(d.by, people)
    return role && (project ? may(role, 'seeComments') && inProject(role, d.by, about) : may(role, 'chat'))
  }).map((d) => ({
    token: d.id, hours: 24, tag: id,
    title: project ? name : `${name} in Team chat`,
    body: project ? `${place}\n${text}` : text,
    link: project ? `${project}/${unitId}` : 'chat',
  })))
  console.log(`New message: sent to ${sent} devices.`)
  if (refused.length) throw new Error('Google refused: ' + refused.join('\n'))
}

/** Called by the app. Says nothing back, whatever happens. */
function doPost(e) {
  let asked = {}
  try {
    asked = JSON.parse(e.postData.contents) || {}
  } catch (error) { /* not from the app */ }
  announce(String(asked.path || ''), String(asked.idToken || ''))
  return ContentService.createTextOutput('')
}

// ---- What to run
/** Every day; by hand it sends to everyone at once. */
function daily() {
  const devices = readList('devices', ['by'])
  if (!devices.length) return console.log('Nobody has turned it on yet.')
  const projects = readList('projects', ['name', 'people'])
  const list = messages({
    devices, projects,
    members: readList('members', ['role', 'active']),
    roles: readList('roles', ['rules']),
    units: Object.fromEntries(projects.map((p) => [p.id, readList(`projects/${encodeURIComponent(p.id)}/units`, ['label'])])),
    works: Object.fromEntries(projects.map((p) => [p.id, readWorks(p.id)])),
  }, Utilities.formatDate(new Date(), ZONE, 'yyyy-MM-dd'))
  const { sent, refused } = deliver(list)
  console.log(`Sent to ${sent} of ${devices.length} devices.`)
  if (refused.length) throw new Error('Google refused: ' + refused.join('\n')) // thrown, so that Google tells the owner
}

function remove() {
  for (const t of ScriptApp.getProjectTriggers()) if (t.getHandlerFunction() === 'daily') ScriptApp.deleteTrigger(t)
}

/** Run once, by hand. */
function install() {
  remove()
  ScriptApp.newTrigger('daily').timeBased().everyDays(1).atHour(HOUR).nearMinute(0).inTimezone(ZONE).create()
  console.log('Installed: every day at about 10:00.')
}
