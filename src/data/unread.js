/** The app is on the screen: its icon needs no number, and what was shown has been seen. */
export async function clearUnread() {
  if (document.visibilityState !== 'visible') return
  try {
    await navigator.clearAppBadge?.()
    await globalThis.caches?.delete('np-unread') // counted in public/push.js
    const worker = await navigator.serviceWorker?.getRegistration()
    for (const n of (await worker?.getNotifications?.()) ?? []) n.close()
  } catch { /* some browsers have none of this */ }
}
