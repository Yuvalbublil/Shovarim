# שוברים · Shovarim

A family wallet for vouchers and gift cards (Good Pharm, Buyme, רעיונית, Chef Zone, Carrefour…).
It runs on Android and iPhone as an installable web app (PWA), in Hebrew and English, and keeps all
data in your own Google Sheet.

- **Shared voucher types.** One catalog for everyone, each type with its balance-check page.
  Anyone can add a type; admins edit or delete.
- **Group wallets.** Vouchers belong to a household group, and only its members see them.
- **Scan to add.** Read the barcode or QR with the camera, or from a photo or screenshot.
- **Show at the register.** The voucher page shows the code as a big barcode or QR for the cashier
  to scan, with the PIN. It uses the format the code was scanned in, and works offline.
- **Import from Gmail (Hever).** Admins tap *Scan Gmail*: Hever voucher emails of known types (Good
  Pharm, Carrefour, or any type taught a word) are added with their code and value; the others wait as
  suggestions to file under a type or ignore. Other common Hever brands (Movieland, Rami Levy,
  McDonald's, Wolt, FOX, Domino's, H&M and more) are offered as a one-tap suggested type; once it exists,
  later emails of that brand are added by themselves. Vouchers already spent can be dismissed with *Used*
  (or *Mark all as used*), undoable from the *Used* list. See [SETUP step 6](docs/SETUP.md#6-import-hever-vouchers-from-gmail-optional).
- **Monthly purchases.** What the family buys every month (Good Pharm ×2, Rami Levy or Carrefour ×1, and
  any you add), counted by themselves from Hever emails and vouchers added this month. In the month's last
  week the Wallet shows what is missing, and the sheet owner gets one email that month if anything is.
  Starts again on the 1st. See [SETUP step 7](docs/SETUP.md#7-monthly-purchases-and-the-reminder-email-optional).
- **Defaults per type.** A default amount (filled in when adding a voucher) and a default expiry.
- **Usage history.** Log "used ₪35", or override with "₪50 left" when you forgot to log.
  Every change is recorded with who made it and when.
- **Expiry tracking.** Badges for vouchers expiring soon or already expired. Per-voucher links
  (Buyme) override the type's link.
- **Works offline in the shop.** The last copy of the wallet stays on the phone.
- **People, from the phone.** Admins invite family members, make new links, revoke access and
  change groups in the app (Settings ▸ People).
- **Script update reminder.** The app updates itself. When the Google script in the sheet needs
  the matching update, admins see "Script update available" with the steps.

**Setup:** [docs/SETUP.md](docs/SETUP.md) · **Future features:** [docs/ROADMAP.md](docs/ROADMAP.md)

## Updates

**The app updates itself.** A push to `main` publishes the new version on GitHub Pages in about two
minutes. Installed phones switch to it the next time the app is opened. Nobody has to do anything.

**The Google script is updated by the sheet owner**, and only when a change needs it. Admins then see
"Script update available" (יש עדכון לסקריפט) at the top of the wallet; other members don't see it.

1. Copy [`Code.gs`](https://raw.githubusercontent.com/Yuvalbublil/Shovarim/main/apps-script/dist/Code.gs)
   (the card in Settings has a button for the link).
2. On a computer, open the sheet ▸ **Extensions ▸ Apps Script**, replace everything in `Code.gs`, and save.
   If [`appsscript.json`](apps-script/src/appsscript.json) changed too, replace it as well
   (**Project Settings ▸ Show "appsscript.json"**) and approve when Google asks.
3. **Deploy ▸ Manage deployments ▸ ✏️ Edit ▸ Version: New version ▸ Deploy.**
   Never use *New deployment*: it creates a new web-app URL, and every invite link stops working.
4. If the sheet layout changed, run **Shovarim ▸ Setup / repair**. Existing data is kept.
5. In the app, tap **Refresh** on the card in Settings. The notice disappears.

A script installed before the reminder existed reports no version, so the notice shows once until
the first update. Right after the app itself updates, the notice can also appear briefly until the
data is refreshed; **Refresh** clears it.

**Keep the Google approval alive.** If you linked the script to your own Google Cloud project (the fix
for "This app is blocked", see [SETUP troubleshooting](docs/SETUP.md#troubleshooting)), publish that
project once everything works: **Google Auth Platform ▸ Audience ▸ Publish app**. While a project is
in *Testing*, Google may expire your approval after about 7 days, and the app would stop reaching the
sheet. Publishing does not need Google's review here: the script asks for this one sheet and, for the
Gmail import, read-only access to your own Gmail. Google shows a "not verified" warning for the Gmail
permission, which you accept once as the only person who authorizes the script.

## How it works

```
Phone (PWA, GitHub Pages)  ──HTTPS POST {token, action}──▶  Apps Script web app (runs as the sheet owner)
   React + TanStack Query                                     │  checks the invite token (SHA-256 in Members)
   saved copy for offline use                                 │  and the caller's groups
                                                              ▼
                                         Google Sheet: Types · Groups · Members · Vouchers · History · MonthlyGoals
```

- Writes run under a script lock. The server computes new balances, so two people using
  the same card at once are both counted.
- Codes are stored as plain text (16-digit Buyme numbers keep every digit). Text cells can never
  become formulas.
- No secrets or voucher data are in this repo. The web-app URL and the personal token travel
  only inside invite links, and only a hash of each token is stored.

## Project layout

| Path | What |
|---|---|
| `src/` | The app (Vite, React 19, TypeScript, Tailwind CSS v4, vite-plugin-pwa) |
| `src/i18n/` | Hebrew + English texts (`he.ts` must have every key of `en.ts`) |
| `apps-script/src/` | The backend (Google Apps Script, plain ES2017). `gmail.js` + `hever.js`: the Gmail import; `monthly.js`: monthly purchases and the reminder |
| `apps-script/dist/Code.gs` | All backend files in one file, for pasting into the script editor (`npm run gas:bundle`) |
| `dev/` | Fake Google runtime that runs the real backend in Node, with demo data (and a demo Hever mailbox) |
| `tests/` | Unit tests (Vitest) and the end-to-end browser test (`tests/e2e/run.mjs`) |

## Development

```bash
npm install
npm run dev          # app + local API with demo data; the terminal prints a join link
npm test             # backend + app unit tests
npm run test:e2e     # browser test against `npm run dev` (Playwright/Chromium)
npm run build        # production build in dist/
npm run gas:bundle   # rebuild apps-script/dist/Code.gs after changing apps-script/src
```

`npm run dev` serves the real Apps Script code at `/fake-api/exec` through an in-memory fake of
Google's services (`dev/fake-gas.ts`), so you can work without touching the real sheet.
The demo data uses fake codes.

`npm run gas:bundle` ends `Code.gs` with `SCRIPT_BUILD`, a hash of `apps-script/src`
(`scripts/script-build.mjs`). The app is built with the same hash and shows admins the update
reminder when the deployed script sends a different one. To see the reminder locally, start the dev
server with `FAKE_SCRIPT_BUILD=old npm run dev` (`none` acts like a script from before build ids).
The reminder's browser test needs that server: `E2E_OUTDATED=1 npm run test:e2e` runs only those
checks, and the default `npm run test:e2e` expects a dev server without `FAKE_SCRIPT_BUILD`.

## Adding a voucher type

From the app: **Types ▸ Add type**. Give it a name, the balance-check page, and whether every voucher
has its own link. It is then available to every group.
