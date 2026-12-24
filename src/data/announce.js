import { auth, local } from './firebase.js'

// The web app address of notify/Code.gs (docs/notifications-setup.md).
const SENDER = local ? 'http://127.0.0.1:5210/' : 'https://script.google.com/macros/s/AKfycbwqXxDG_0apo_frJLKtNzfOfaK9t9hEzQ3H84yhbHl-1VksK33FbMuRKXX3ILNkaTTy/exec'

/** Tells the others of a message that has just been saved. The script reads it itself, with this person's own rights. */
export async function announce(path) {
  if (!SENDER) return
  try {
    const idToken = await auth.currentUser.getIdToken()
    // no-cors: the script's answer cannot be read, and is not needed. keepalive: also when the app is closed right after.
    await fetch(SENDER, { method: 'POST', mode: 'no-cors', credentials: 'omit', keepalive: true, body: JSON.stringify({ path, idToken }) })
  } catch { /* the message itself is saved; it is only not announced */ }
}
