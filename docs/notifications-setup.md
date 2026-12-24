# Set up the daily notification

Every day at about 10:00 in Cairo, everyone who turned it on gets one notification: how many steps are late, due today or due within 3 days, in the projects they may see. A small script sends it, in the Google account that owns the Firebase project. It is free and needs no key.

## 1. Send the permission rules
The app saves each device in `devices`. Publish `firestore.rules` first (docs/firebase-setup.md, step 5), then the app.

## 2. Install the script
Signed in to the Google account that owns the Firebase project:

1. Open https://script.google.com and choose **New project**. Name it `SCAS daily notification`.
2. **Project Settings** (the gear): tick **Show "appsscript.json" manifest file in editor**.
3. In the editor, replace everything in `appsscript.json` with `notify/appsscript.json`, and everything in `Code.gs` with `notify/Code.gs`. Save.
4. Choose `install` next to **Run** and press **Run**. Google asks for permission and may warn that the app is not verified, because you are its only author. Check that it is this script, then choose **Advanced** to go on.
5. To try it now, turn it on in the app on your own phone, then choose `daily` and press **Run**. It sends to everyone who has turned it on.

## 3. What each person does
Once on every phone or computer: **Turn on daily notification** on the first screen, or **Account → Daily notification**, then **Allow**.

On iPhone (iOS 16.4 or later) the app must first be on the Home Screen: in Safari **Share → Add to Home Screen**, then open it from there.

## Good to know
- Google starts the script within about 15 minutes of 10:00.
- Signing out turns it off on that device. Someone switched off in **People** gets nothing.
- If Google emails that the script failed, open the script and look at **Executions**.
- To stop it for everyone, run `remove`.
