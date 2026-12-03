# שוברים · Shovarim

A family wallet for vouchers and gift cards (Good Pharm, Buyme, רעיונית, Chef Zone, Carrefour…).
It runs on Android and iPhone as an installable web app (PWA), in Hebrew and English, and keeps all
data in your own Google Sheet.

- **Shared voucher types.** One catalog for everyone, each type with its balance-check page.
  Anyone can add a type; admins edit or delete.
- **Group wallets.** Vouchers belong to a household group, and only its members see them.
- **Scan to add.** Read the barcode or QR with the camera, or from a photo or screenshot.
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

## How it works

```
Phone (PWA, GitHub Pages)  ──HTTPS POST {token, action}──▶  Apps Script web app (runs as the sheet owner)
   React + TanStack Query                                     │  checks the invite token (SHA-256 in Members)
   saved copy for offline use                                 │  and the caller's groups
                                                              ▼
                                         Google Sheet: Types · Groups · Members · Vouchers · History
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
| `apps-script/src/` | The backend (Google Apps Script, plain ES2017) |
| `apps-script/dist/Code.gs` | All backend files in one file, for pasting into the script editor (`npm run gas:bundle`) |
| `dev/` | Fake Google runtime that runs the real backend in Node, with demo data |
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
