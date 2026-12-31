import { screen, within } from '@testing-library/react'
import { beforeEach, expect, test, vi } from 'vitest'
import { createAccount } from '../src/data/accounts.js'
import People from '../src/popups/People.jsx'
import ProjectSettings from '../src/popups/ProjectSettings.jsx'
import DeleteProject from '../src/popups/DeleteProject.jsx'
import { makeData, show } from './helpers.jsx'

vi.mock('../src/data/accounts.js', () => ({ createAccount: vi.fn() }))

const members = [
  { id: 'me@example.com', name: 'Me', role: 'admin', active: true },
  { id: 'mia@example.com', name: 'Mia', role: 'manager', active: true },
  { id: 'old@example.com', name: 'Old', role: 'manager', active: false },
  { id: 'sam@example.com', name: 'Sam', role: 'supervisor', active: true },
]
const data = (more) => makeData({ useMembers: () => members, ...more })

const refuse = (code) => createAccount.mockRejectedValue(Object.assign(new Error(code), { code }))
beforeEach(() => void createAccount.mockReset().mockResolvedValue('uid-9'))

async function fill(user, name, email, role, password = 'secret1') {
  await user.type(screen.getByLabelText('Name'), name)
  await user.type(screen.getByLabelText('Email'), email)
  if (password) await user.type(screen.getByLabelText('Password'), password)
  if (role) await user.selectOptions(screen.getByLabelText('Role'), role)
  await user.click(screen.getByRole('button', { name: '+ Add person' }))
}
test('creates the account first, then adds the person with its ID', async () => {
  const { user, data: d } = show(<People onClose={() => {}} />, data())
  await fill(user, 'Noor', ' Noor@Example.com ', 'manager')
  expect(createAccount).toHaveBeenCalledWith('noor@example.com', 'secret1')
  expect(d.actions.addMember).toHaveBeenCalledWith({ id: 'noor@example.com', uid: 'uid-9', name: 'Noor', role: 'manager', active: true })
  expect(screen.getByLabelText('Email')).toHaveValue('')
  expect(screen.getByText(/Give Noor this email and password: noor@example.com · secret1/)).toBeVisible()
})
test.each([
  ['a wrong email', 'noor', 'secret1', /Check the email/], ['an email with a slash', 'a/b@example.com', 'secret1', /Check the email/],
  ['a known email', 'MIA@example.com', 'secret1', /already/], ['a short password', 'n@example.com', '12345', /at least 6/],
])('refuses %s', async (_, email, password, text) => {
  const { user, data: d } = show(<People onClose={() => {}} />, data())
  await fill(user, 'Noor', email, null, password)
  expect(createAccount).not.toHaveBeenCalled()
  expect(d.actions.addMember).not.toHaveBeenCalled()
  expect(screen.getByRole('alert')).toHaveTextContent(text)
})
test.each([['auth/email-already-in-use', /Delete it in Firebase/], ['auth/network-request-failed', /No connection/]])('%s adds nobody and keeps the form', async (code, text) => {
  refuse(code)
  const { user, data: d } = show(<People onClose={() => {}} />, data())
  await fill(user, 'Noor', 'noor@example.com')
  expect(d.actions.addMember).not.toHaveBeenCalled()
  expect(screen.getByRole('alert')).toHaveTextContent(text)
  expect(screen.getByLabelText('Email')).toHaveValue('noor@example.com')
})
test('a new password links the person to their new account', async () => {
  const { user, data: d } = show(<People onClose={() => {}} />, data())
  await user.click(within(screen.getByRole('group', { name: 'Sam' })).getByRole('button', { name: 'New password' }))
  const popup = within(screen.getByRole('dialog', { name: 'New password' }))
  expect(popup.getByText(/delete sam@example.com/)).toBeVisible()
  await user.type(popup.getByLabelText('New password for Sam'), 'secret2')
  await user.click(popup.getByRole('button', { name: 'Save new password' }))
  expect(createAccount).toHaveBeenCalledWith('sam@example.com', 'secret2')
  expect(d.actions.updateMember).toHaveBeenCalledWith(members[3], { uid: 'uid-9' })
})
test('changes a role and switches a person off, but never yourself', async () => {
  const { user, data: d } = show(<People onClose={() => {}} />, data())
  const row = (name) => within(screen.getByRole('group', { name }))
  await user.selectOptions(row('Mia').getByLabelText('Role of Mia'), 'Project manager')
  expect(d.actions.updateMember).not.toHaveBeenCalled()
  await user.click(row('Mia').getByRole('button', { name: 'Make Mia Project manager' }))
  expect(d.actions.updateMember).toHaveBeenCalledWith(members[1], { role: 'projectManager' })
  await user.click(row('Sam').getByRole('button', { name: 'Switch off' }))
  await user.click(row('Sam').getByRole('button', { name: 'Tap again to switch off' }))
  expect(d.actions.updateMember).toHaveBeenLastCalledWith(members[3], { active: false })
  await user.click(row('Old').getByRole('button', { name: 'Switch on' }))
  expect(d.actions.updateMember).toHaveBeenLastCalledWith(members[2], { active: true })
  expect(row('Me').getByLabelText('Role of Me')).toBeDisabled()
  expect(row('Me').queryByRole('button')).toBeNull()
})

const removal = async (user, name) => {
  await user.click(within(screen.getByRole('group', { name })).getByRole('button', { name: 'Remove person' }))
  return within(screen.getByRole('dialog', { name: 'Remove person' }))
}
test('removes a person after two taps, with a role nobody else has', async () => {
  const { user, data: d, toast } = show(<People onClose={() => {}} />, data())
  const popup = await removal(user, 'Sam')
  expect(popup.getByRole('checkbox', { name: /Also remove the role Supervisor/ })).toBeChecked()
  await user.click(popup.getByRole('button', { name: 'Remove Sam' }))
  expect(d.actions.removePerson).not.toHaveBeenCalled()
  await user.click(popup.getByRole('button', { name: 'Tap again to remove Sam' }))
  expect(d.actions.removePerson).toHaveBeenCalledWith(members[3], true)
  expect(toast).toHaveBeenCalledWith('Removed Sam')
  expect(screen.queryByRole('dialog', { name: 'Remove person' })).toBeNull()
})
test('the role stays when unticked, and is not offered when someone else has it', async () => {
  const { user, data: d } = show(<People onClose={() => {}} />, data())
  let popup = await removal(user, 'Sam')
  await user.click(popup.getByRole('checkbox'))
  await user.click(popup.getByRole('button', { name: 'Remove Sam' }))
  await user.click(popup.getByRole('button', { name: /Tap again/ }))
  expect(d.actions.removePerson).toHaveBeenLastCalledWith(members[3], false)
  popup = await removal(user, 'Mia')
  expect(popup.queryByRole('checkbox')).toBeNull()
  await user.click(popup.getByRole('button', { name: 'Remove Mia' }))
  await user.click(popup.getByRole('button', { name: /Tap again/ }))
  expect(d.actions.removePerson).toHaveBeenLastCalledWith(members[1], false)
})
test('a failed removal says so and can be tried again', async () => {
  const d = data()
  d.actions.removePerson.mockRejectedValue(new Error('offline'))
  const { user } = show(<People onClose={() => {}} />, d)
  const popup = await removal(user, 'Sam')
  await user.click(popup.getByRole('button', { name: 'Remove Sam' }))
  await user.click(popup.getByRole('button', { name: /Tap again/ }))
  expect(popup.getByRole('alert')).toHaveTextContent('Nobody was removed')
  expect(popup.getByRole('button', { name: 'Remove Sam' })).toBeEnabled()
})

test('the role menus list the admin’s roles, and a removed role shows as none', async () => {
  const lost = { id: 'lost@example.com', name: 'Lia', role: 'gone', active: true }
  show(<People onClose={() => {}} />, data({ useMembers: () => [...members, lost] }))
  const options = (menu) => within(menu).getAllByRole('option').map((o) => o.textContent)
  expect(options(screen.getByLabelText('Role'))).toEqual(['Admin', 'Project manager', 'Manager', 'Supervisor'])
  expect(screen.getByLabelText('Role')).toHaveDisplayValue('Supervisor')
  expect(screen.getByLabelText('Role of Lia')).toHaveDisplayValue('No role')
  expect(options(screen.getByLabelText('Role of Mia'))).not.toContain('No role')
})

test('an admin picks who works on the project from everyone active', async () => {
  const boss = { id: 'pia@example.com', name: 'Pia', role: 'projectManager', active: true }
  const d = data({ useMembers: () => [...members, boss] })
  d.projects[0].people = ['mia@example.com', 'old@example.com']
  d.roles = d.roles.map((r) => (r.id === 'projectManager' ? { ...r, rules: { ...r.rules, allProjects: true } } : r))
  const { user } = show(<ProjectSettings projectId="p" onClose={() => {}} />, d)
  const list = within(screen.getByRole('group', { name: 'Who works on this project' }))
  expect(list.getAllByRole('checkbox').map((c) => [c.getAttribute('aria-label'), c.checked, c.disabled])).toEqual([['Mia', true, false], ['Sam', false, false], ['Pia', true, true]])
  expect(list.getByText('Project manager · sees every project')).toBeVisible()
  expect(list.getByText('Supervisor')).toBeVisible()
  await user.click(list.getByRole('checkbox', { name: 'Sam' }))
  expect(d.actions.setOnProject).toHaveBeenLastCalledWith(d.projects[0], members[3], true)
  await user.click(list.getByRole('checkbox', { name: 'Mia' }))
  expect(d.actions.setOnProject).toHaveBeenLastCalledWith(d.projects[0], members[1], false)
})
test('a manager changes only name, description and unit word', async () => {
  const useMembers = vi.fn(() => [])
  const { user, data: d } = show(<ProjectSettings projectId="p" onClose={() => {}} />, data({ role: 'manager', useMembers }))
  expect(screen.queryByRole('checkbox')).toBeNull()
  expect(useMembers).not.toHaveBeenCalled()
  const name = screen.getByLabelText('Name')
  await user.clear(name)
  await user.type(name, 'Beta{Enter}')
  expect(d.actions.saveProject).toHaveBeenCalledWith(d.projects[0], { name: 'Beta' })
  await user.clear(name)
  await user.keyboard('{Enter}')
  expect(d.actions.saveProject).toHaveBeenCalledOnce()
})

test('deleting a project offers a backup and needs two taps', async () => {
  const d = data()
  d.actions.deleteProject.mockResolvedValue()
  const onClose = vi.fn()
  const { user, open } = show(<DeleteProject projectId="p" onClose={onClose} />, d)
  await user.click(screen.getByRole('button', { name: 'Download backup first' }))
  expect(open).toHaveBeenCalledWith('backup')
  await user.click(screen.getByRole('button', { name: 'Delete Alpha' }))
  expect(d.actions.deleteProject).not.toHaveBeenCalled()
  await user.click(screen.getByRole('button', { name: 'Tap again to delete Alpha and all its data' }))
  expect(d.actions.deleteProject).toHaveBeenCalledWith(d.projects[0])
  expect(onClose).toHaveBeenCalled()
})
test('a failed delete says so and can be tried again', async () => {
  const d = data()
  d.actions.deleteProject.mockRejectedValue(new Error('offline'))
  const { user, toast } = show(<DeleteProject projectId="p" onClose={() => {}} />, d)
  await user.click(screen.getByRole('button', { name: 'Delete Alpha' }))
  await user.click(screen.getByRole('button', { name: /Tap again/ }))
  expect(toast).toHaveBeenCalledWith('Not everything was deleted. Check the connection and try again.')
  expect(screen.getByRole('button', { name: 'Delete Alpha' })).toBeEnabled()
})
