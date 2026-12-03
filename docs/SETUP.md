# Setup (one time, ~15 minutes)

The app is a static website (GitHub Pages). The data lives in your Google Sheet
**"שוברים שלנו"**, and a small Google Apps Script attached to that sheet is the API.
The script runs as **you**, so only your Google account ever touches the sheet.
Each family member gets a personal invite link.

## 1. Turn on GitHub Pages

1. In the GitHub repo: **Settings ▸ Pages ▸ Build and deployment ▸ Source: GitHub Actions**.
2. Merge the work into `main` (or push to `main`). The **Test & deploy** workflow builds and
   publishes the app to `https://yuvalbublil.github.io/shovarim/`.

## 2. Add the script to the sheet

The sheet already has the new tabs (`Types`, `Groups`, `Members`, `Vouchers`, `History`), and the
vouchers from `Sheet2` are in the `Vouchers` tab, in the group `בית`.
Your old `Sheet1`/`Sheet2` are untouched and stay as a backup.

1. Open the sheet ▸ **Extensions ▸ Apps Script**.
2. Replace everything in `Code.gs` with the contents of
   [`apps-script/dist/Code.gs`](../apps-script/dist/Code.gs) (open it on GitHub ▸ *Raw* ▸ copy all).
3. Recommended (fewer permissions): **Project Settings ⚙ ▸ Show "appsscript.json" manifest file in editor**,
   then replace `appsscript.json` with [`apps-script/src/appsscript.json`](../apps-script/src/appsscript.json).
4. Save (💾).

> Developers can use [clasp](https://github.com/google/clasp) instead:
> copy `apps-script/.clasp.json.example` to `apps-script/.clasp.json`, put in the script id
> (Project Settings ▸ IDs), then `cd apps-script && clasp push`.

## 3. Deploy the script as a web app

1. **Deploy ▸ New deployment ▸ ⚙ Select type ▸ Web app**.
2. *Execute as:* **Me**. *Who has access:* **Anyone**.
   ("Anyone" only means no Google login is needed to reach it; every request must carry a valid
   personal invite token, and the script only returns the vouchers of that person's groups.)
3. **Deploy**, approve the permissions (Google warns because the script is yours and unverified:
   *Advanced ▸ Go to … (unsafe)*), and copy the **Web app URL** (ends with `/exec`).

**Updating the script later:** paste the new `Code.gs`, then **Deploy ▸ Manage deployments ▸ ✏️ Edit ▸
Version: New version ▸ Deploy**. This keeps the same URL. (A *New deployment* gets a new URL,
and every invite link would stop working.)

## 4. Connect the sheet to the app

1. Reload the sheet. A **Shovarim** menu appears (next to *Help*).
2. **Shovarim ▸ Setup / repair**:
   - *App URL*: keep `https://yuvalbublil.github.io/shovarim/`.
   - *Web app URL*: paste the `/exec` URL from step 3.

## 5. Invite people

1. **Shovarim ▸ Invite member…** — first yourself (the first member becomes the admin), group `בית`.
2. Copy the link from the dialog and open it **in Safari (iPhone) or Chrome (Android)** on the phone.
   If it opens inside WhatsApp, use *Open in browser*.
3. Install it: iPhone: *Share ▸ Add to Home Screen*. Android: *⋮ ▸ Install app*.
   If the installed app shows the welcome screen, paste the invite link there once.
4. Repeat for family members. A new group name creates a new household with its own private vouchers;
   **Add member to group…** lets someone see more than one group.
5. Lost phone / link leaked: **Shovarim ▸ Revoke member…**, then invite again.

## Editing in the sheet

You can still edit the tabs by hand: fix a balance, add a voucher row, change a type's link.
Keep the header row and tab names. Codes are stored as plain text, so long numbers keep every digit.
Rows deleted in the app are kept with `status = deleted`; change it back to `active` to restore one.
Set `provider_key` on a type only once that provider exists (see [ROADMAP](ROADMAP.md)).

## Troubleshooting

| What you see | Fix |
|---|---|
| "Unexpected response from the server" | The deployment's access is not **Anyone**, or the URL is not the `/exec` one. |
| "Your invite link is not valid anymore" | The member was revoked, or the `Members` row was deleted. Invite again. |
| "Missing tab …" | Run **Shovarim ▸ Setup / repair**. |
| Changes in the script don't show up | Deploy a **new version** of the existing deployment (step 3). |
