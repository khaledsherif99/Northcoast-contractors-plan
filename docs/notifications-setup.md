# Set up the notifications

Every day at about 10:00 in Cairo, everyone who turned it on gets one notification: how many steps are late, due today or due within 3 days, in the projects they may see. A new chat message or comment is sent within seconds to everyone else who may read it. A small script sends both, in the Google account that owns the Firebase project. It is free and needs no key.

## 1. Send the permission rules
The app saves each device in `devices`. Publish `firestore.rules` first (docs/firebase-setup.md, step 5), then the app.

## 2. Install the script
Signed in to the Google account that owns the Firebase project:

1. Open https://script.google.com and choose **New project**. Name it `SCAS daily notification`.
2. **Project Settings** (the gear): tick **Show "appsscript.json" manifest file in editor**.
3. In the editor, replace everything in `appsscript.json` with `notify/appsscript.json`, and everything in `Code.gs` with `notify/Code.gs`. Save.
4. Choose `install` next to **Run** and press **Run**. Google asks for permission and may warn that the app is not verified, because you are its only author. Check that it is this script, then choose **Advanced** to go on.
5. To try it now, turn it on in the app on your own phone, then choose `daily` and press **Run**. It sends to everyone who has turned it on.

## 3. Let the app call the script
New chat messages and comments are sent when the app of the person who wrote them calls the script.

1. In the script: **Deploy → New deployment**, type **Web app**, execute as **Me**, access **Anyone**. Copy the **Web app URL**.
2. Put it in `SENDER` in `src/data/announce.js` and publish the app.

After a change to `Code.gs`: **Deploy → Manage deployments → Edit → New version**, so that the address stays the same.

Anyone may call the address, but it only takes the place of a message and the sign-in of the person who asks. The script reads the message with that sign-in, so `firestore.rules` decide, and sends each message once, within 10 minutes of when it was written.

## 4. What each person doesOnce on every phone or computer: **Turn on notifications** on the first screen, or **Account → Notifications**, then **Allow**.

On iPhone (iOS 16.4 or later) the app must first be on the Home Screen: in Safari **Share → Add to Home Screen**, then open it from there.

## Good to know
- Google starts the script within about 15 minutes of 10:00.
- Signing out turns it off on that device. Someone switched off in **People** gets nothing.
- If Google emails that the script failed, open the script and look at **Executions**.
- A message written without a connection is announced only if the app is still open when the connection returns.
- The number on the app's icon counts what came since the app was last open. iPhone and computers show it; on Android the phone decides, often only a dot.
- To stop the daily one for everyone, run `remove`. To stop the others, archive the deployment.
