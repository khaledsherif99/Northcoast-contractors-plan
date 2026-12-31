# Set up Firebase

Everything here is on the free Spark plan. No card is needed. Button names in the Firebase console may differ slightly.

## 1. Create the project
1. Open https://console.firebase.google.com and sign in with the Google account that will own the project.
2. Choose **Create a project** and name it, for example `scas-residential`. Turn Google Analytics off.

## 2. Create the database
1. In the menu, open **Databases & Storage → Firestore** and choose **Create database**.
2. Keep the Standard edition and the name `(default)`.
3. Location: pick one in Europe, such as `europe-west1`. It cannot be changed later.
4. Choose **production mode**. Nobody can read anything until step 5.

## 3. Turn on sign-in
1. Open **Security → Authentication**, choose **Get started**, then **Email/Password**. Enable only the first switch.
2. Open **Settings → Authorized domains** and add `khaledsherif99.github.io`.

## 4. Get the web app settings
1. Open **Project settings** (the gear). Under **Your apps**, choose the web icon `</>`.
2. Name it `SCAS Residential`. Leave Firebase Hosting off.
3. Copy `apiKey`, `authDomain`, `projectId` and `appId` into a file named `.env` in this folder:

```
VITE_FIREBASE_API_KEY=
VITE_FIREBASE_AUTH_DOMAIN=
VITE_FIREBASE_PROJECT_ID=
VITE_FIREBASE_APP_ID=
```

These four values are not secret. Every web app shows them to the browser. The permission rules protect the data.

Commit `.env`. The page is built on GitHub, which needs it.

## 5. Send the permission rules
After step 10 this happens by itself at every change to `main`. The first time, or without step 10, in a terminal in this folder, with your project ID in place of `PROJECT_ID`:

```
npx firebase login
npx firebase deploy --only firestore --project PROJECT_ID
```

## 6. Add the first admin
1. In **Authentication → Users**, choose **Add user**. Enter the admin's email and a password. Use a real email for this one, so **Forgot password** works if you ever need it.
2. Copy the **User UID** shown in the list.
3. In **Firestore → Data**, choose **Start collection**:
   - Collection ID: `members`
   - Document ID: the same email, all in lowercase
   - Fields:
     - `uid` (string): the User UID you copied
     - `name` (string): the name to show
     - `role` (string): `admin`
     - `active` (boolean): `true`

The `uid` matters. Anyone can register an account with any email, so the app lets in only the exact account named here.

## 7. Publish
In the GitHub repo:

1. **Settings → Pages → Source**: GitHub Actions.
2. Push `main`. The **Actions** tab shows the progress.

## 8. Sign in and load the data
1. Open the app and sign in with that email and password. This first visit creates the four starting roles: Admin, Project manager, Manager and Supervisor.
2. Open **App → Restore backup** and choose `import-data/start.backup.json`. Almond should show 20% and Sea Front 0%.
3. Add everyone else in **App → People** (or **People** in the top bar on a computer): type an email and a password for each person and give it to them. Their email does not have to be a real one.

4. Open a project, then **Project → Project settings**, and tick who works on it. People see only the projects they are ticked on, unless their role covers every project.

## 9. Decide what each role sees and does
Open **App → Roles and access**. Choose a role, switch rules on or off, then **Save changes**. The change reaches open phones and computers by itself.

- **+ Add role** starts a role with everything off.
- **Remove** works only when nobody has the role, not even someone switched off.
- **Invoices** start switched off for every role except Admin. Switch on **Invoices** to let a role see them, and **Add, change and remove invoices** to let it change them.
- **Mark IR submitted** and **Mark IR approved** are the two ticks under the electric first fix.
- The Admin role always has everything. Only admins see People, backups and this list.

Someone forgot their password? Delete their account in **Authentication → Users**, then choose **New password** next to their name in **App → People** (or **People** in the top bar on a computer).

Someone left for good? Choose **Remove person** next to their name in **App → People**. It takes them off every project, and their comments and history stay. Their account stays in **Authentication → Users**; it opens nothing, but delete it there too before you add the same email again.

Leave sign-up turned on in Firebase. The People screen needs it, and an account alone gives no access.

## 10. Send the permission rules by themselves
At every change to `main`, GitHub tests everything, sends `firestore.rules` to Firebase, then publishes the page. It needs a key once:

1. In the [Google Cloud console](https://console.cloud.google.com/iam-admin/serviceaccounts), choose the Firebase project, then **Create service account**. Name it `github-rules`.
2. Give it two roles: **Firebase Rules Admin** and **Service Usage Consumer**. Nothing more: it can change the rules, not read the data.
3. Open the new account, **Keys → Add key → Create new key → JSON**. A file downloads.
4. On GitHub, in the repository: **Settings → Secrets and variables → Actions → New repository secret**. Name: `FIREBASE_SERVICE_ACCOUNT`. Value: the whole content of the file.
5. Delete the downloaded file.

Without the key, the page is still published, and the run shows a warning that the rules were not sent.

## Updating from a version without roles
Choose a quiet moment. Between steps 2 and 4 only admins can work.

1. As admin, download a backup: **App → Download backup**.
2. Send the new permission rules, as in step 5 above.
3. Push `main` straight after. Publishing takes about 2 minutes.
4. As admin, open the app and accept the new version. This creates the roles and keeps everyone on the projects they had.
5. Open **App → Roles and access** and **Project settings** and check that they look right. Then ask a manager and a supervisor to sign in.

If something is wrong before step 4, send the old rules again. After step 4 the old lists of managers and supervisors are gone, so stay on the new version. Older backup files still work in it.
