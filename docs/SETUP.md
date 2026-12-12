# Setup (one time, ~15 minutes)

The app is a static website (GitHub Pages). The data lives in your Google Sheet
**"שוברים שלנו"**, and a small Google Apps Script attached to that sheet is the API.
The script runs as **you**, so only your Google account ever touches the sheet.
Each family member gets a personal invite link.
Only have a phone? See [Setting up from a phone](#setting-up-from-a-phone).

## 1. Turn on GitHub Pages

1. In the GitHub repo: **Settings ▸ Pages ▸ Build and deployment ▸ Source: GitHub Actions**.
2. Merge the work into `main` (or push to `main`). The **Test & deploy** workflow builds and
   publishes the app to `https://yuvalbublil.github.io/Shovarim/`.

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

### Updating the script later

The app updates itself. The script does not: when a new version of the app needs a matching script,
admins see **Script update available** on the Wallet, and the steps in **Settings**:

1. Copy the [`Code.gs`](https://raw.githubusercontent.com/Yuvalbublil/Shovarim/main/apps-script/dist/Code.gs)
   link (the app has a button for it).
2. On a computer, open the sheet ▸ **Extensions ▸ Apps Script**. Replace everything in `Code.gs`
   with the new file and save (💾). When [`appsscript.json`](../apps-script/src/appsscript.json)
   changed too (the [Gmail import](#6-import-hever-vouchers-from-gmail-optional) added read-only Gmail
   access), replace it as well (**Project Settings ⚙ ▸ Show "appsscript.json" manifest file in editor**)
   and approve the new permission when Google asks.
3. **Deploy ▸ Manage deployments ▸ ✏️ Edit ▸ Version: New version ▸ Deploy**. This keeps the same URL.
   Do not use *New deployment*: it gets a new URL, and every invite link would stop working.
4. If the sheet asks for it, run **Shovarim ▸ Setup / repair**.

Then tap **Refresh** in the app. The notice goes away once the deployed script matches the app.
Members never see the notice. Until the script is updated, a new feature may show
"This needs an update of the Google script. Ask the admin."

## 4. Connect the sheet to the app

1. Reload the sheet. A **Shovarim** menu appears (next to *Help*).
2. **Shovarim ▸ Setup / repair**:
   - *App URL*: keep `https://yuvalbublil.github.io/Shovarim/`.
   - *Web app URL*: paste the `/exec` URL from step 3.

## 5. Invite people

1. **Shovarim ▸ Invite member…** — first yourself (the first member becomes the admin), group `בית`.
2. Copy the link from the dialog and open it **in Safari (iPhone) or Chrome (Android)** on the phone.
   If it opens inside WhatsApp, use *Open in browser*.
3. Install it: iPhone: *Share ▸ Add to Home Screen*. Android: *⋮ ▸ Install app*.
   If the installed app shows the welcome screen, paste the invite link there once.
4. Everyone else is invited in the app: **Settings ▸ People ▸ Invite**. Pick a group, or
   **New group…** for a new household with its own private vouchers. **Share** sends the personal link.
5. Tap a person in **Settings ▸ People** for more:
   - **New link**: the old link stops working. Use it for a lost phone or a leaked link.
   - **Groups…**: lets someone see more than one group.
   - **Revoke**: the link stops working. **New link** gives access again.

Admins manage the people who share a group with them. The sheet menu (**Invite member…**,
**Add member to group…**, **Revoke member…**) still works on a computer.

## 6. Import Hever vouchers from Gmail (optional)

Admins can add the vouchers bought on Hever ("חבר") straight from the sheet owner's Gmail:
**Settings ▸ Import from Gmail ▸ Scan Gmail**.

- **What it reads:** Hever's voucher emails (from `webmaster@icmega.org`, subject `כרטיס ל…`). The code
  comes from the attached PDF's file name; the value from the voucher name (`למימוש 100 ₪`).
- **Known types are added at once.** Good Pharm and Carrefour are known out of the box (Carrefour is
  created as a type the first time, with default ₪300). Any other type is recognized when its name, or one
  of its **Words in email voucher names** (Types ▸ ✏️), appears in the voucher name.
- **The rest become suggestions.** Choose a type (or create one) and tap **Add**; "Recognize next time by"
  saves a word on the type, so the next scan adds such vouchers by itself. **Ignore** hides one.
- **Already used?** **Used** dismisses a suggestion without adding a voucher, and **Mark all as used**
  does it for every waiting suggestion at once; both can be undone from the folded **Used** list, and
  later scans never bring them back (Gmail itself is not changed).
- **Suggested types for common brands.** Movieland, Rami Levy, McDonald's, Ne'eman Bakery, Roladin, Wolt,
  FOX, Spa Plus, Tel Aviv EAT, Mishloha, Domino's, H&M and Pango are not added by themselves: their
  suggestions get a one-tap **Add as "…"** button that creates the type (with its usual amount and the
  email words). Once the type exists, later emails of that brand are added automatically.
- **Used vouchers:** emails labeled `שוברי חבר/שוברי חבר מנוצלים` are added as archived. A voucher whose
  email gets that label later is archived on the next scan.
- **Defaults:** each type can have a **default amount** (also filled in when you add a voucher by hand)
  and a **default expiry**. The expiry printed on Hever vouchers is only inside the PDF's picture, so
  imported vouchers take the type's default expiry.
- Each email is read once; scanning again only reads new emails. Vouchers whose code is already in the
  wallet (same group and type) are not added twice.

One-time setup, by the sheet owner on a computer:

1. Update the script as in [Updating the script later](#updating-the-script-later), **including
   `appsscript.json`**: it adds read-only Gmail access (`gmail.readonly`) and turns on the Gmail service.
   The web app runs as you, so it is your Gmail that is read; nobody else is asked for access.
2. Reload the sheet, run **Shovarim ▸ Connect Gmail (Hever import)** and approve. Google warns that the
   app is not verified (it is your own script): *Advanced ▸ Go to … (unsafe)*. The dialog then shows how
   many Hever emails it found.
3. Run **Shovarim ▸ Setup / repair**. It adds the `EmailImports` tab and the new `Types` columns.
4. Deploy a new version (step 3 of the update), then in the app: **Settings ▸ Import from Gmail**.
5. Optional: in **Types**, set Good Pharm's default amount (₪100) and default expiry.

If you skip this, everything else keeps working; only the import page says that Gmail is not connected.
If the script uses your own Google Cloud project (see *This app is blocked* below), also turn on the
Gmail API there: **APIs & Services ▸ Library ▸ Gmail API ▸ Enable**.

## 7. Monthly purchases and the reminder email (optional)

**Settings ▸ Monthly purchases** lists what the family buys every calendar month. Setup / repair adds the
usual ones the first time: **Good Pharm ×2** and **Rami Levy / Carrefour ×1** (either one counts), creating
those types if needed. Anyone can add more (pick one or more voucher types and how many per month); admins
edit or delete them. If the list is empty, a button adds the usual ones again.

- **Counted by themselves, from Hever emails only:** by the purchase date in the email (an email for 2
  vouchers counts 2), not the day it was scanned. Vouchers added in the app do not count: old vouchers
  are entered when the app is set up, so the day they were added says nothing about when they were bought.
- **Starts again on the 1st** of every month (Israel time).
- **In the last 7 days** of the month, while something is missing, the Wallet shows *Still to buy this month*.
- **One email a month:** an admin turns on *Email me if something is missing* on that page. A daily
  check (9:00) reads this month's Hever emails and, on the first day of the last week, emails the sheet
  owner once if something was not bought yet. Nothing is sent when everything was bought, and never a
  second email in the same month. The sheet menu **Shovarim ▸ Monthly reminder email…** does the same.

One-time setup, by the sheet owner: update the script **including `appsscript.json`** (it adds permission
to send you email, run the daily check and know your address), approve when Google asks, run
**Shovarim ▸ Setup / repair** (adds the `MonthlyGoals` tab and the usual goals), and deploy a new version.

## Setting up from a phone

The Google Sheets phone app has no **Extensions** menu and does not show the **Shovarim** menu.
Use the sheet in the phone's browser as a desktop site instead:

1. Open the sheet in the browser and switch to the desktop site.
   Android Chrome: **⋮ ▸ Desktop site**. iPhone Safari: **aA ▸ Request Desktop Website**.
   If the link opens the Sheets app, long-press it and open it in a new browser tab.
2. In another tab, open the raw
   [`Code.gs`](https://raw.githubusercontent.com/Yuvalbublil/Shovarim/main/apps-script/dist/Code.gs)
   and copy it: long-press the text ▸ **Select all** ▸ **Copy**.
3. In the sheet: **Extensions ▸ Apps Script**. Delete the default `myFunction` lines, paste, and save (💾).
4. Deploy as described in [step 3](#3-deploy-the-script-as-a-web-app) and copy the Web app URL.
5. Reload the sheet, then **Shovarim ▸ Setup / repair** ([step 4](#4-connect-the-sheet-to-the-app)).
6. **Shovarim ▸ Invite member…** for yourself. Copy the link, open it in a normal browser tab
   (not the desktop site) and add the app to the home screen.

From then on, invites, new links, groups and revoking are all in the app under **Settings ▸ People**.

## Editing in the sheet

You can still edit the tabs by hand: fix a balance, add a voucher row, change a type's link.
Keep the header row and tab names. Codes are stored as plain text, so long numbers keep every digit.
Rows deleted in the app are kept with `status = deleted`; change it back to `active` to restore one.
Set `provider_key` on a type only once that provider exists (see [ROADMAP](ROADMAP.md)).

## Troubleshooting

| What you see | Fix |
|---|---|
| "Unexpected response from the server" | The deployment's access is not **Anyone**, or the URL is not the `/exec` one. |
| "Your invite link is not valid anymore" | The member was revoked or got a new link, or the `Members` row was deleted. An admin makes a new link in **Settings ▸ People**. |
| "Missing tab …" | Run **Shovarim ▸ Setup / repair**. |
| Changes in the script don't show up | Deploy a **new version** of the existing deployment (step 3). |
| "Script update available" stays after updating | Check that you chose **Edit ▸ Version: New version** on the existing deployment, not only saved the code. Then tap **Refresh**. |
| "This app is blocked" after **Authorize** | Make sure the manifest is the repo's [`appsscript.json`](../apps-script/src/appsscript.json) (**Project Settings ⚙ ▸ Show "appsscript.json" manifest file in editor**), so the script only asks for access to this one sheet. If it is still blocked: create a [Google Cloud](https://console.cloud.google.com/) project, open **Google Auth Platform ▸ Get started** (Audience: *External*), then **Audience ▸ Test users** and add your own Gmail. In Apps Script, **Project Settings ▸ Google Cloud Platform (GCP) project ▸ Change project**, enter the project number, and authorize again. Once it works, **Audience ▸ Publish app**: approvals in testing mode can expire after about 7 days. Publishing needs no review for the sheet permissions. The Gmail import's read-only Gmail access is a restricted permission: Google keeps showing its "not verified" warning, which you, the only person who authorizes the script, accept once. |
| Import from Gmail: "Gmail is not connected to the Google script yet" | Do the one-time setup in [step 6](#6-import-hever-vouchers-from-gmail-optional): the new `appsscript.json`, then **Shovarim ▸ Connect Gmail**. With your own Cloud project, also enable the Gmail API there. |
| "Could not reach the server" for everyone, with your own Cloud project | The approval expired: in *Testing*, approvals last about 7 days. Run **Shovarim ▸ Connect Gmail** and approve again, then publish the app (**Google Auth Platform ▸ Audience ▸ Publish app**). Check by opening the `/exec` URL: it should show `{"ok":true,…}`. |
| Publish app asks for an app name, support email, homepage URL and privacy policy URL | **Branding:** app name `Shovarim`, your Gmail as support and developer contact, homepage `https://<user>.github.io/Shovarim/`, privacy policy `https://<user>.github.io/Shovarim/privacy.html`. Leave the logo and authorized domains empty. |
| "Access blocked: … has not completed the Google verification process" (Error 403: access_denied) | Add your Gmail as a test user (**Google Auth Platform ▸ Audience ▸ Test users**), as in the row above. |
| No Shovarim menu / no Extensions menu on the phone | Open the sheet in the browser as a desktop site (see [Setting up from a phone](#setting-up-from-a-phone)). |
