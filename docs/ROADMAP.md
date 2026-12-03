# Roadmap: future features

Version 1 is a manual wallet: add, scan, update balances, history, shared voucher types.
The data model already has the hooks the next versions need:

| Hook | Where | Meaning |
|---|---|---|
| `provider_key` | `Types` | Which provider module handles this voucher type (empty = none). |
| `provider_key` (future column) | `Vouchers` | Per-voucher override of the type's provider, e.g. a Buyme card checked on Multipass. See [Per-type plans](#per-type-plans). |
| `last_checked_at` | `Vouchers` | When the balance was last checked automatically. |
| `source` | `Vouchers` | `manual`, `scan`, `import`; later `email`. |
| `History.kind` | `History` | New kinds: `auto_check`, `import_email`. |

## Per-type providers

Some voucher types get special handling in code. A type opts in with `Types.provider_key`
(e.g. `multipass`, `buyme`, `mltp`, `carrefour`), which names a module in
`apps-script/src/providers/<key>.js`. A provider implements any of these optional capabilities:

```js
var PROVIDERS = {
  multipass: {
    // Automatic balance check: scrape the balance page with the code (+ PIN).
    checkBalance: function (voucher) { return { balance: 12.5, expiry: '2029-01-01', checkedAt: '…' }; },
    // Recognize this provider's emails and turn them into voucher drafts.
    parseEmail: function (message) { return [{ code: '…', pin: '…', amount: 100, expiry: '…', link: '…' }]; },
    // Clean up scanned/pasted codes (dashes, spaces, check digits).
    normalizeCode: function (raw) { return raw.replace(/\D/g, ''); },
    // Deep link with the code pre-filled, where the site allows it.
    balanceUrl: function (voucher) { return 'https://…?card=' + voucher.code; },
  },
};
```

## Per-type plans

Plans for the types in today's catalog. Nothing here is built yet. Details still marked *to check*
must be confirmed by opening the page by hand before a provider is written.

**Checked in December 2026: no automatic check is possible today.** Each balance page was opened once
from a script:

| Site | What it does | Result |
|---|---|---|
| `multipass.co.il/GetBalance` | ASP.NET WebForms post (`__VIEWSTATE`, `__EVENTVALIDATION`), card number field `maxlength=16` (pattern `^\d{11,16}$`), and a **visible reCAPTCHA v2 checkbox** before the button | No `checkBalance`. |
| `htz.mltp.co.il/Ballance` | **Cloudflare challenge** ("Just a moment… Enable JavaScript and cookies") before the page loads | No `checkBalance`. |
| `buyme.co.il` | `robots.txt` **disallows** `/giftcard/*` and the voucher short-link paths (`/W*`, `/G*`, `/L*`, `/B*`, `/O*`) | No `checkBalance`. |

Captchas and bot checks are never solved or bypassed (see the rules below), and a home-server
browser would hit the same checks. These providers keep `normalizeCode`, `balanceUrl` and
`parseEmail` only. Ways that remain:
- A faster manual check in the app: open the site with the code copied, and on return ask "what
  balance did the site show?" to save it in one tap.
- Balances from receipt and usage emails (`parseEmail`), once email import exists.
- An official API, SMS or phone balance line from an issuer, if one is found.

Rules for every provider:

- Act like one careful person: one request per voucher, at most once a day, one voucher at a time
  with a pause between them. Stop at the first error or captcha and mark the voucher "check by hand".
- Read the site's terms of use first. If they forbid automated access, the provider keeps only
  `normalizeCode`, `balanceUrl` and `parseEmail`.
- Never solve or bypass a visible captcha. The home-server browser is for pages that need
  JavaScript, not for beating bot checks.
- Codes, PINs and per-voucher links are secrets: not logged, not in History notes, not in this repo.
  A code inside a URL ends up in browser history, so the app prefers "copy code, then open the page"
  over deep links that carry the code.
- Each provider declares `runner: 'gas'` (daily Apps Script trigger, `UrlFetchApp`) or `'home'`
  (home-server Playwright with the `service` token). Each side only runs its own providers.

| Type | `provider_key` | Balance page | Planned runner | Capabilities |
|---|---|---|---|---|
| Good Pharm | `multipass` | `multipass.co.il/GetBalance` | manual (reCAPTCHA) | `normalizeCode`, `balanceUrl`, `parseEmail` |
| Chef Zone, All in Zone | `mltp` | `htz.mltp.co.il/Ballance` | manual (Cloudflare check) | `normalizeCode`, `balanceUrl`, `parseEmail` |
| Buyme | `buyme` (some cards `multipass`) | own link per voucher | manual (robots.txt) | `normalizeCode`, `balanceUrl`, `parseEmail` |
| רעיונית | `raayonit` | none known | manual | `normalizeCode`, `parseEmail` |
| Carrefour (planned) | `carrefour` | unknown | manual | `normalizeCode` later |

### Good Pharm (`multipass`)

- Page: `https://multipass.co.il/GetBalance`. Not checked. To check: card number only, or also a
  CVV / PIN / ID number; reCAPTCHA or not; plain HTML form post or a JS app calling a JSON endpoint.
- Runner: a plain form without a captcha fits `UrlFetchApp` (GET the page for any form token, then
  POST). A JS-only page or an invisible bot check needs the home server. Default plan: home server.
- `normalizeCode`: digits only. The length check waits until the card format is known.
- `balanceUrl`: the plain page. A parameter that pre-fills the card is not known (to check).
- `parseEmail`: company holiday-gift emails and Multipass card emails. Query idea:
  `(multipass OR מולטיפס OR "multipass.co.il")`. Sender domains to check.
- A payment gateway's developer docs (Hyp) list Multipass as the issuer of several Israeli gift-card
  brands, so this module may later serve more types (seen in a search summary, not verified).

### Chef Zone and All in Zone (`mltp`)

- Both use `https://htz.mltp.co.il/Ballance`, a Multipass white-label site. Not checked.
- One `mltp` provider for both types. It reads the site from the type's `balance_url`, so another
  `*.mltp.co.il` site needs a new type, not new code.
- If the form and its backend match `multipass.co.il` (to check), `mltp` and `multipass` share one
  implementation with two base URLs. Runner as for Multipass.
- `parseEmail` query idea: `("mltp.co.il" OR "Chef Zone" OR "All in Zone")`.

### Buyme (`buyme`)

- Each voucher has its own link `https://buyme.co.il/<short-id>`, kept in `Vouchers.link`. Anyone
  with the link can open the voucher, so the link is handled like a code.
- `checkBalance` opens the voucher's own link and reads the balance: no form, nothing typed.
  Not checked: whether the page is server-rendered (then `UrlFetchApp` can read it) or a JS app
  (home server), and whether it shows the remaining balance or only the original amount.
- `normalizeCode`: strip spaces and dashes (`0000-0000-0000-0000` becomes `0000000000000000`) and
  expect 16 digits. The app shows it grouped 4-4-4-4.
- `balanceUrl`: the voucher's link, as V1 already does through `url_per_voucher`.
- `parseEmail`: Buyme gift emails carry the voucher link, the amount and the sender's greeting.
  Take the link, plus code, amount and expiry when present. When the email has no code, dedupe on
  the link. Query idea: `(from:buyme.co.il OR "buyme.co.il/")`; the body match also catches emails
  that family members forward to the plus-address.
- Some Buyme cards are redeemed and checked on `multipass.co.il/GetBalance` instead. See below.

### Per-voucher provider override

- Future optional column `Vouchers.provider_key`. Empty means "use the type's provider"; a value
  wins over the type's. Setup adds the column like any other new column.
- Example: a Buyme card that is checked on Multipass gets `multipass`, while its type stays Buyme,
  so it still shows and filters as Buyme.
- `parseEmail` can set it when an email points to `multipass.co.il` rather than a `buyme.co.il`
  link (how those emails look is to check).
- In the app: a "checked on" choice in the voucher form, shown only for types where it matters.

### רעיונית (`raayonit`)

- No balance page known. Codes are 7 digits.
- The same Hyp docs list רעיונית among Multipass-issued brands (search summary, not verified).
  To check by hand, with the owner's own card: does `multipass.co.il/GetBalance` accept a
  רעיונית code? If yes, the type uses `multipass` and needs no module of its own.
- Until then: manual only. `normalizeCode`: digits only, exactly 7, warn otherwise.
- `parseEmail`: company gift emails. Query idea: `(רעיונית OR raayonit)`.

### Carrefour (`carrefour`, planned type)

- Israeli Carrefour gift cards. Balance page and card format unknown. Not checked.
- First add the type by hand in the app. The back of a card or its receipt usually names the
  balance site or phone line; choose a runner once that is known.
- `parseEmail` query idea: `(carrefour OR קרפור) ("כרטיס מתנה" OR "gift card" OR "תו קנייה")`.

### Order of work

1. `buyme.normalizeCode` and `buyme.parseEmail`. They need no site automation, Buyme vouchers
   usually arrive by email, and the saved link already makes a manual check one tap. Easy to unit-test
   with fake emails.
2. The `Vouchers.provider_key` override. A small schema change that must exist before any checker,
   or Buyme-on-Multipass cards would be checked on the wrong site.
3. `multipass`: `normalizeCode` and `balanceUrl`, then `checkBalance` on the home server. One module
   covers Good Pharm, Buyme-on-Multipass cards and maybe רעיונית.
4. `mltp` on the same code, with the site taken from `balance_url` (Chef Zone, All in Zone).
5. `buyme.checkBalance` (open the voucher link), once the page layout is known.
6. `raayonit` and `carrefour`: `normalizeCode` now, a checker only after a public balance page is
   found and its terms allow it.

Before each `checkBalance`, open the page by hand once, record the fields, captcha and terms here,
and replace the *to check* marks.

## 1. Automatic balance check

*On hold:* none of today's balance sites allows it (see [Per-type plans](#per-type-plans)).
The design below applies to a future provider whose site does.

- A daily Apps Script time trigger runs `checkBalance` for active vouchers whose type has a provider
  with that capability (`UrlFetchApp`, respecting the site's rate limits).
- Results are written as History kind `auto_check` and update `balance` + `last_checked_at`.
  The app shows "checked automatically on …".
- Sites that need a real browser or show a captcha run instead on the **home server**
  (Playwright, reached over Tailscale or making outbound calls). The worker uses the same web-app API
  with a dedicated *service* member token (a `Members` row with role `service`), so the sheet stays
  the single source of truth.

## 2. Automatic adding from email

**Done for Hever** (`apps-script/src/gmail.js`, `hever.js`; [SETUP step 6](SETUP.md#6-import-hever-vouchers-from-gmail-optional)):
an admin scans from the app; known types are added (`source = email`, History `import_email`), the rest
wait in the `EmailImports` tab as suggestions, and `Types.email_match` teaches new types. Still open below:
other senders (Buyme, Multipass), a daily trigger, and forwarding from family members.

- An Apps Script trigger searches the owner's Gmail (Buyme / Multipass / store gift-card emails,
  or anything labeled `Shovarim`). It runs the matching provider's `parseEmail` and de-duplicates by
  code + type + group. New vouchers get `source = email` and a History entry `import_email`.
- Family members forward their voucher emails to the owner's plus-address
  (e.g. `name+shovarim@gmail.com`). A sender → member/group mapping files each voucher into the
  right group.
- Needs the Gmail scope added to `appsscript.json` (the owner approves it once).

## 3. Expiry reminders

A daily trigger emails a summary of vouchers expiring within N days (per member, per group).
Later: web-push notifications to the installed app.

## 4. Show the code as a barcode / QR at the register (done)

**Show at register** on the voucher page draws the code full screen (EAN-13 / EAN-8 / UPC-A /
Code 128 / QR…, chosen from the scanned format or the code's shape), keeps the screen on, and works
offline. The Barcode / QR choice is saved in `Vouchers.barcode_format`.

## 5. More voucher types

Carrefour and others are added from the app's **Types** screen. When their sites allow it, they
get a provider (see [Per-type plans](#per-type-plans)).

## Ideas

- Offline write queue (log a purchase without signal; sync later).
- Native wrappers (Capacitor) only if store distribution is ever needed.
- Export / monthly spending summary per type.
