# Roadmap: future features

Version 1 is a manual wallet: add, scan, update balances, history, shared voucher types.
The data model already has the hooks the next versions need:

| Hook | Where | Meaning |
|---|---|---|
| `provider_key` | `Types` | Which provider module handles this voucher type (empty = none). |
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

## 1. Automatic balance check

- A daily Apps Script time trigger runs `checkBalance` for active vouchers whose type has a provider
  with that capability (`UrlFetchApp`, respecting the site's rate limits).
- Results are written as History kind `auto_check` and update `balance` + `last_checked_at`.
  The app shows "checked automatically on …".
- Sites that need a real browser or show a captcha run instead on the **home server**
  (Playwright, reached over Tailscale or making outbound calls). The worker uses the same web-app API
  with a dedicated *service* member token (a `Members` row with role `service`), so the sheet stays
  the single source of truth.

## 2. Automatic adding from email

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

## 4. Show the code as a barcode / QR at the register

Render the voucher code as EAN-13 / Code-128 / QR on the voucher page (works offline), for shops
that scan from the phone screen.

## 5. More voucher types

Carrefour and others are added from the app's **Types** screen. When their sites allow it, they
get a provider.

## Ideas

- Offline write queue (log a purchase without signal; sync later).
- Native wrappers (Capacitor) only if store distribution is ever needed.
- Export / monthly spending summary per type.
