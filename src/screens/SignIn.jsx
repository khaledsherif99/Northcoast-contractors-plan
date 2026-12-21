import { useState } from 'react'
import { useSession } from '../data/contexts.js'
import { InstallButton } from '../ui/install.jsx'

const WHY = {
  'auth/network-request-failed': 'No connection. Try again when you are online.',
  'auth/too-many-requests': 'Too many tries. Wait a few minutes.',
  'auth/invalid-email': 'Check the email address.',
  'auth/missing-email': 'Enter your email.',
}
for (const code of ['invalid-credential', 'wrong-password', 'user-not-found']) WHY['auth/' + code] = 'Email or password is not correct.'

const FORMS = {
  in: { title: 'Sign in', hint: 'Use the email and password your admin gave you.', button: 'Sign in' },
  reset: { title: 'Forgot password', hint: 'If your email is a real one, we send it a link to choose a new password. Otherwise, ask your admin for a new password.', button: 'Send reset link' },
}

export default function SignIn() {
  const session = useSession()
  const [form, setForm] = useState('in')
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const attempt = async (task) => {
    setError('')
    setMessage('')
    setBusy(true)
    try {
      await task()
    } catch (e) {
      setError(WHY[e.code] ?? 'Something went wrong. Try again.')
    }
    setBusy(false)
  }
  const submit = (e) => {
    e.preventDefault()
    const fields = new FormData(e.target)
    const email = fields.get('email').trim().toLowerCase()
    const password = fields.get('password')
    attempt(async () => {
      if (form === 'in') await session.signIn(email, password)
      if (form === 'reset') {
        await session.reset(email)
        setMessage('If this email has an account, a link is on its way.')
      }
    })
  }
  const go = (name) => () => {
    setForm(name)
    setError('')
    setMessage('')
  }

  const { title, hint, button } = FORMS[form]
  let body
  if (session.state === 'noAccess')
    body = (
      <div className="box">
        <h2>No access yet</h2>
        <p className="sub">You are signed in as {session.email}. Ask an admin to add you.</p>
        <button className="ghost" type="button" onClick={session.signOut}>Sign out</button>
      </div>
    )
  else
    body = (
      <form className="box" onSubmit={submit}>
        <h2>{title}</h2>
        {session.notice && <p className="ban">{session.notice}</p>}
        <p className="sub">{hint}</p>
        <label className="fl"><span>Email</span><input className="fi" name="email" type="email" autoComplete="username" required /></label>
        {form === 'in' && (
          <label className="fl"><span>Password</span><input className="fi" name="password" type="password" required autoComplete="current-password" /></label>
        )}
        <p className="err" role="alert">{error}</p>
        {message && <p className="sub">{message}</p>}
        <button className="big" type="submit" disabled={busy}>{button}</button>
        {form === 'in' ? (
          <div className="alt">
            <button className="lk" type="button" onClick={go('reset')}>Forgot password</button>
          </div>
        ) : (
          <button className="lk" type="button" onClick={go('in')}>Back to sign in</button>
        )}
      </form>
    )
  return (
    <main className="ov" id="login">
      <img className="lgo" src={import.meta.env.BASE_URL + 'logo.png'} alt="SCAS Residential" />
      {body}
      <InstallButton className="ghost" />
    </main>
  )
}
