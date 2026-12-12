/**
 * Shovarim backend — Google Apps Script bound to the "שוברים שלנו" spreadsheet.
 *
 * All files in this folder share one global scope (Apps Script V8 runtime).
 * Keep to ES2017 syntax (no `?.` / `??`) so it runs everywhere.
 */

var API_VERSION = 1;

/** Default address of the hosted app (GitHub Pages). Can be changed in Shovarim ▸ Setup. */
var DEFAULT_APP_URL = 'https://yuvalbublil.github.io/Shovarim/';

/**
 * Spreadsheet schema: tab name -> ordered [column, kind] pairs.
 * kind: 'text' (stored as plain text so long codes keep every digit),
 *       'date' (ISO yyyy-mm-dd, stored as plain text),
 *       'number', 'bool'.
 * New columns can be appended safely: Shovarim ▸ Setup adds missing ones.
 */
var SCHEMA = {
  Types: [
    ['id', 'text'],
    ['name_he', 'text'],
    ['name_en', 'text'],
    ['balance_url', 'text'],
    ['url_per_voucher', 'bool'],
    ['color', 'text'],
    ['notes', 'text'],
    ['provider_key', 'text'], // future: scraping / email-import providers
    ['created_by', 'text'],
    ['created_at', 'text'],
    ['updated_at', 'text'],
    ['deleted', 'bool'],
    ['default_amount', 'number'], // suggested amount for new vouchers of this type (empty = none)
    ['default_expiry', 'date'], // expiry for imported vouchers when the email does not say
    ['email_match', 'text'], // comma-separated words that mark a Hever (email) voucher name as this type
  ],
  Groups: [
    ['id', 'text'],
    ['name', 'text'],
    ['created_at', 'text'],
  ],
  Members: [
    ['id', 'text'],
    ['name', 'text'],
    ['role', 'text'], // admin | member
    ['groups', 'text'], // comma-separated group ids
    ['token_hash', 'text'], // SHA-256 of the invite token; the token itself is never stored
    ['active', 'bool'],
    ['created_at', 'text'],
  ],
  Vouchers: [
    ['id', 'text'],
    ['group_id', 'text'],
    ['type_id', 'text'],
    ['code', 'text'],
    ['pin', 'text'],
    ['balance', 'number'], // empty = unknown
    ['original_amount', 'number'],
    ['expiry', 'date'],
    ['link', 'text'], // per-voucher link, overrides the type's balance_url
    ['notes', 'text'],
    ['status', 'text'], // active | archived | deleted
    ['source', 'text'], // manual | scan | import | email
    ['created_by', 'text'],
    ['created_at', 'text'],
    ['updated_by', 'text'],
    ['updated_at', 'text'],
    ['last_checked_at', 'text'], // future: automatic balance checks
    ['barcode_format', 'text'], // how to show the code at the register: ean_13, code_128, qr_code… ('' = automatic)
  ],
  History: [
    ['id', 'text'],
    ['voucher_id', 'text'],
    ['kind', 'text'], // create | import_email | use | set_balance | edit | archive | restore | delete
    ['amount', 'number'], // balance change (negative when used)
    ['balance_after', 'number'],
    ['date', 'date'], // when it happened (may be in the past)
    ['note', 'text'],
    ['member_id', 'text'],
    ['at', 'text'], // when it was recorded
  ],
  /** What to buy every calendar month (see monthly.js): buying any of `type_ids` counts toward `count`. */
  MonthlyGoals: [
    ['id', 'text'],
    ['label', 'text'], // '' = the types' names
    ['type_ids', 'text'], // comma-separated type ids
    ['count', 'number'], // how many per month
    ['created_by', 'text'],
    ['created_at', 'text'],
    ['updated_at', 'text'],
    ['deleted', 'bool'],
  ],
  /** One row per voucher found in an email (see gmail.js): added, waiting for a type, ignored or marked used. */
  EmailImports: [
    ['id', 'text'],
    ['message_id', 'text'], // Gmail message id
    ['code', 'text'],
    ['title', 'text'], // the voucher's name in the email
    ['amount', 'number'], // value read from the name ("למימוש 100 ₪"); empty = not stated
    ['quantity', 'number'],
    ['purchased_at', 'date'],
    ['used', 'bool'], // the email carries the "used" label
    ['status', 'text'], // added | pending | ignored | used (dismissed as used, no voucher) | nocode
    ['type_id', 'text'],
    ['voucher_id', 'text'],
    ['group_id', 'text'],
    ['scanned_at', 'text'],
    ['resolved_by', 'text'],
    ['resolved_at', 'text'],
  ],
};
