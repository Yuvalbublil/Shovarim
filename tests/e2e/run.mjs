// End-to-end check of the app in a phone-sized Chromium, against the dev server's fake API
// (which runs the real Apps Script code). Usage:
//   npm run dev            (in another terminal)
//   npm run test:e2e       (BASE_URL / PREVIEW_URL / SHOTS env vars are optional)
// With PREVIEW_URL set (npm run build && npm run preview) it also checks offline use.
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { he } from '../../src/i18n/he.ts';
import { en } from '../../src/i18n/en.ts';

const { chromium } = createRequire(import.meta.url)('playwright');
const BASE = process.env.BASE_URL || 'http://localhost:5173/shovarim/';
const PREVIEW = process.env.PREVIEW_URL || '';
const SHOTS = process.env.SHOTS || 'test-results/e2e';
mkdirSync(SHOTS, { recursive: true });

const TOKENS = {
  admin: 'dev-admin-token-0123456789abcdef0123456789abcdef',
  member: 'dev-member-token-0123456789abcdef0123456789abcdef',
};
const joinUrl = (base, token) => `${base}#/join?api=${encodeURIComponent('/fake-api/exec')}&t=${token}`;
const PHONE = {
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 1,
  isMobile: true,
  hasTouch: true,
  locale: 'he-IL',
  permissions: ['clipboard-read', 'clipboard-write'],
};

let failures = 0;
function check(cond, msg) {
  if (cond) console.log(`  ✓ ${msg}`);
  else {
    failures++;
    console.log(`  ✗ ${msg}`);
  }
}

// ---- EAN-13 barcode image, drawn in the browser, to test "scan from photo" ----
const L = ['0001101', '0011001', '0010011', '0111101', '0100011', '0110001', '0101111', '0111011', '0110111', '0001011'];
const G = ['0100111', '0110011', '0011011', '0100001', '0011101', '0111001', '0000101', '0010001', '0001001', '0010111'];
const R = L.map((p) => [...p].map((b) => (b === '0' ? '1' : '0')).join(''));
const PARITY = ['LLLLLL', 'LLGLGG', 'LLGGLG', 'LLGGGL', 'LGLLGG', 'LGGLLG', 'LGGGLL', 'LGLGLG', 'LGLGGL', 'LGGLGL'];
function ean13(code12) {
  const d = [...code12].map(Number);
  const sum = d.reduce((s, x, i) => s + x * (i % 2 ? 3 : 1), 0);
  const digits = [...d, (10 - (sum % 10)) % 10];
  let bits = '101';
  for (let i = 1; i <= 6; i++) bits += (PARITY[digits[0]][i - 1] === 'L' ? L : G)[digits[i]];
  bits += '01010';
  for (let i = 7; i <= 12; i++) bits += R[digits[i]];
  bits += '101';
  const m = 4;
  const quiet = 12 * m;
  const rects = [...bits].map((b, i) => (b === '1' ? `<rect x="${quiet + i * m}" y="20" width="${m}" height="160"/>` : '')).join('');
  const w = quiet * 2 + bits.length * m;
  return { code: digits.join(''), svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="200"><rect width="100%" height="100%" fill="#fff"/><g fill="#000">${rects}</g></svg>` };
}

async function newPhone(browser) {
  const context = await browser.newContext(PHONE);
  const page = await context.newPage();
  page.on('pageerror', (e) => {
    failures++;
    console.log(`  ✗ page error: ${e.message}`);
  });
  page.on('console', (m) => m.type() === 'error' && console.log(`  ! console: ${m.text()}`));
  return { context, page };
}

const browser = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] });
await fetch(new URL('/fake-api/reset', BASE), { method: 'POST' });

// ---------------------------------------------------------------- admin, Hebrew
console.log('Admin (Hebrew):');
{
  const { context, page } = await newPhone(browser);

  await page.goto(BASE);
  await page.getByText(he['welcome.body']).waitFor();
  check(await page.evaluate(() => document.documentElement.dir) === 'rtl', 'Hebrew phone gets RTL by default');
  await page.getByLabel(he['welcome.paste']).fill('https://example.com/not-an-invite');
  await page.getByRole('button', { name: he['welcome.continue'] }).click();
  check(await page.getByText(he['welcome.invalid']).isVisible(), 'rejects an invalid invite link');
  await page.screenshot({ path: `${SHOTS}/01-welcome.png` });

  await page.goto(joinUrl(BASE, TOKENS.admin));
  await page.getByText(he['join.welcome'].replace('{name}', 'Dev Admin')).waitFor();
  check(!page.url().includes(TOKENS.admin), 'token removed from the address bar after joining');
  await page.screenshot({ path: `${SHOTS}/02-joined.png` });
  await page.getByRole('button', { name: he['join.open'] }).click();

  await page.getByRole('heading', { name: he['wallet.title'] }).waitFor();
  const total = await page.locator('main').getByText(he['wallet.available']).locator('..').innerText();
  check(/889\.6/.test(total.replace(/,/g, '')), `wallet total is ₪889.6 (got "${total.replace(/\s+/g, ' ')}")`);
  check(await page.getByText(he['wallet.soonCount'].replace('{n}', '1')).isVisible(), 'shows 1 voucher expiring soon');
  check(!(await page.getByText('2000000000016').isVisible()), "another group's voucher is not shown");
  await page.screenshot({ path: `${SHOTS}/03-wallet-he.png`, fullPage: true });

  await page.getByRole('button', { name: he['wallet.showInactive'].replace('{n}', '1') }).click();
  check(await page.getByText('1000000000048').isVisible(), 'used-up voucher listed under "used up & archived"');

  await page.getByPlaceholder(he['wallet.search']).fill('0000000002');
  check((await page.getByText('9376-0000-0000-0002').count()) === 1 && !(await page.getByText('4400001').isVisible()), 'search by code ignores dashes');
  await page.getByPlaceholder(he['wallet.search']).fill('');

  // Voucher detail + history
  await page.getByText('120000000-0001').click();
  await page.getByRole('button', { name: he['voucher.updateBalance'] }).waitFor();
  check((await page.locator('li').count()) === 3, 'detail shows 3 history entries (added + 2 uses)');
  check(await page.getByText('Demo purchase').isVisible(), 'history shows the note');
  await page.screenshot({ path: `${SHOTS}/04-detail.png`, fullPage: true });

  await page.getByRole('button', { name: he['common.copy'] }).first().click();
  check((await page.evaluate(() => navigator.clipboard.readText())) === '120000000-0001', 'copy puts the code on the clipboard');

  // Amount used
  await page.getByRole('button', { name: he['voucher.updateBalance'] }).click();
  const amount = page.getByLabel(he['update.amountUsed']);
  await amount.fill('35');
  check(await page.getByText(/יתרה חדשה/).innerText().then((s) => s.includes('172')), 'live preview of the new balance');
  await page.screenshot({ path: `${SHOTS}/05-update-sheet.png` });
  await amount.fill('500');
  check(await page.getByRole('button', { name: he['common.save'] }).isDisabled(), 'cannot use more than the balance');
  await amount.fill('35');
  await page.getByLabel(new RegExp(he['update.note'])).fill('סופר');
  await page.getByRole('button', { name: he['common.save'] }).click();
  await page.getByText(he['update.saved']).waitFor();
  await page.getByRole('dialog').waitFor({ state: 'detached' });
  check((await page.locator('li').count()) === 4, 'use is added to history');
  check(await page.locator('main').getByText('172').first().isVisible(), 'balance is now ₪172');

  // Balance left (override)
  await page.getByRole('button', { name: he['voucher.updateBalance'] }).click();
  await page.getByRole('tab', { name: he['update.modeSet'] }).click();
  await page.getByLabel(he['update.balanceLeft']).fill('50');
  await page.getByRole('button', { name: he['common.save'] }).click();
  await page.getByRole('dialog').waitFor({ state: 'detached' });
  const latest = await page.locator('li').first().innerText();
  check(latest.includes(he['history.set_balance']) && latest.includes('50'), `override sets balance to ₪50 (latest history: "${latest.replace(/\s+/g, ' ')}")`);

  // Unknown balance only allows "balance left"
  await page.goto(`${BASE}#/`);
  await page.getByText('1000000000031').click();
  await page.getByRole('button', { name: he['voucher.updateBalance'] }).click();
  check(await page.getByRole('tab', { name: he['update.modeUse'] }).isDisabled(), 'unknown balance: "amount used" disabled');
  await page.keyboard.press('Escape');

  // Add a voucher with a new type, scanning the code from a photo
  await page.goto(`${BASE}#/new`);
  await page.getByLabel(he['form.type']).selectOption({ label: he['form.newType'] });
  await page.getByLabel(he['types.nameHe']).fill('קרפור');
  await page.getByLabel(he['types.nameEn']).fill('Carrefour');
  await page.getByLabel(he['types.balanceUrl']).fill('carrefour.co.il');
  await page.getByRole('dialog').getByRole('button', { name: he['common.save'] }).click();
  await page.getByText(he['form.saved']).waitFor();
  check((await page.getByLabel(he['form.type']).locator('option:checked').innerText()) === 'קרפור', 'new type is created and selected');

  const { code, svg } = ean13('729000000001');
  const imgPage = await context.newPage();
  await imgPage.setContent(`<body style="margin:0;background:#fff">${svg}</body>`);
  const png = await imgPage.locator('svg').screenshot();
  await imgPage.close();
  await page.getByRole('button', { name: he['form.scan'] }).click();
  await page.getByRole('dialog', { name: he['scan.title'] }).waitFor();
  await page.screenshot({ path: `${SHOTS}/06-scanner.png` });
  await page.getByTestId('scan-file').setInputFiles({ name: 'barcode.png', mimeType: 'image/png', buffer: png });
  await page.getByRole('dialog', { name: he['scan.title'] }).waitFor({ state: 'detached', timeout: 20000 });
  check((await page.getByLabel(he['voucher.code']).inputValue()) === code, `scanned EAN-13 from a photo (${code})`);

  await page.getByLabel(he['voucher.balance']).fill('100');
  await page.getByLabel(he['voucher.expiry']).fill('2027-06-30');
  await page.screenshot({ path: `${SHOTS}/07-form.png`, fullPage: true });
  await page.getByRole('button', { name: he['common.save'] }).click();
  await page.getByRole('heading', { name: 'קרפור' }).waitFor();
  check(await page.getByText(code).isVisible(), 'new voucher page opens after saving');
  check(await page.getByRole('button', { name: he['voucher.checkBalance'] }).isVisible(), 'check-balance button uses the type link');

  // Duplicate warning
  await page.goto(`${BASE}#/new`);
  await page.getByLabel(he['form.type']).selectOption({ label: 'קרפור' });
  await page.getByLabel(he['voucher.code']).fill(code);
  let dialogText = '';
  page.once('dialog', (d) => {
    dialogText = d.message();
    d.dismiss();
  });
  await page.getByRole('button', { name: he['common.save'] }).click();
  await page.waitForTimeout(800);
  check(dialogText === he['form.duplicateConfirm'], 'warns about a duplicate code');

  // Archive and delete
  await page.goto(`${BASE}#/`);
  await page.getByText('4400001').click();
  await page.getByRole('button', { name: he['voucher.archive'] }).click();
  await page.getByRole('button', { name: he['voucher.restore'] }).waitFor();
  check(true, 'archive → restore button appears');
  page.once('dialog', (d) => d.accept());
  await page.getByRole('button', { name: he['common.delete'] }).click();
  await page.getByText(he['voucher.deleted']).waitFor();
  check(!(await page.getByText('4400001').isVisible()), 'deleted voucher disappears from the wallet');

  // Types (admin can edit)
  await page.getByRole('link', { name: he['nav.types'] }).click();
  await page.getByRole('heading', { name: he['types.title'] }).waitFor();
  check((await page.getByRole('button', { name: he['common.edit'] }).count()) === 6, 'admin sees edit buttons for all 6 types');
  await page.screenshot({ path: `${SHOTS}/08-types-he.png`, fullPage: true });

  // Language switch
  await page.getByRole('link', { name: he['nav.settings'] }).click();
  await page.getByRole('tab', { name: 'English' }).click();
  check(await page.evaluate(() => document.documentElement.dir) === 'ltr', 'English switches the layout to LTR');
  await page.screenshot({ path: `${SHOTS}/09-settings-en.png`, fullPage: true });
  await page.getByRole('link', { name: en['nav.wallet'] }).click();
  await page.getByRole('heading', { name: en['wallet.title'] }).waitFor();
  await page.screenshot({ path: `${SHOTS}/10-wallet-en.png`, fullPage: true });
  await page.reload();
  await page.getByRole('heading', { name: en['wallet.title'] }).waitFor();
  check(true, 'language choice survives a reload');

  await context.close();
}

// ---------------------------------------------------------------- member of two groups
console.log('Member of two groups:');
{
  const { context, page } = await newPhone(browser);
  await page.goto(joinUrl(BASE, TOKENS.member));
  await page.getByRole('button', { name: he['join.open'] }).click();
  await page.getByRole('heading', { name: he['wallet.title'] }).waitFor();
  check(await page.getByRole('button', { name: 'הורים' }).isVisible(), 'group filter chips are shown');
  check(await page.getByText('2000000000016').isVisible(), "sees the second group's voucher");
  await page.getByRole('button', { name: 'הורים' }).click();
  check(!(await page.getByText('120000000-0001').isVisible()), 'filtering by group hides other groups');
  await page.screenshot({ path: `${SHOTS}/11-member-groups.png`, fullPage: true });
  await page.getByRole('link', { name: he['nav.types'] }).click();
  await page.getByRole('heading', { name: he['types.title'] }).waitFor();
  check((await page.getByRole('button', { name: he['common.edit'] }).count()) === 0, 'non-admin cannot edit types');
  check(await page.getByRole('button', { name: he['types.add'] }).isVisible(), 'non-admin can add a type');
  await context.close();
}

// ---------------------------------------------------------------- revoked / bad invite
console.log('Bad invite:');
{
  const { context, page } = await newPhone(browser);
  await page.goto(joinUrl(BASE, 'x'.repeat(64)));
  await page.getByText(he['join.failed']).waitFor();
  check(await page.getByText(he['errors.unauthorized']).isVisible(), 'unknown token is refused with a clear message');
  await context.close();
}

// ---------------------------------------------------------------- offline (production build)
if (PREVIEW) {
  console.log('Offline (production build):');
  const { context, page } = await newPhone(browser);
  await page.goto(joinUrl(PREVIEW, TOKENS.admin));
  await page.getByRole('button', { name: he['join.open'] }).click();
  await page.getByRole('heading', { name: he['wallet.title'] }).waitFor();
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.waitForTimeout(500);
  await context.setOffline(true);
  await page.reload();
  await page.getByRole('heading', { name: he['wallet.title'] }).waitFor({ timeout: 10000 });
  check(await page.getByText(he['common.offline']).isVisible(), 'offline banner is shown');
  check(await page.getByText('120000000-0001').isVisible(), 'saved vouchers are visible offline');
  await page.getByText('120000000-0001').click();
  await page.getByRole('button', { name: he['voucher.updateBalance'] }).click();
  await page.getByLabel(he['update.amountUsed']).fill('1');
  await page.getByRole('button', { name: he['common.save'] }).click();
  await page.getByText(he['errors.offline']).waitFor();
  check(true, 'saving offline shows "no connection" instead of hanging');
  await page.screenshot({ path: `${SHOTS}/12-offline.png` });

  // "Online" but the server cannot be reached (weak shop Wi-Fi): the saved copy must survive.
  await context.setOffline(false);
  await page.route('**/fake-api/**', (r) => r.abort('connectionreset'));
  await page.goto(`${PREVIEW}#/`);
  await page.getByText('120000000-0001').waitFor();
  await page.waitForTimeout(6000); // let the refresh and its retries fail
  await page.reload();
  await page.getByRole('heading', { name: he['wallet.title'] }).waitFor();
  check(await page.getByText('120000000-0001').isVisible(), 'saved copy survives failed refreshes');
  await context.close();
  const manifest = await (await fetch(new URL('manifest.webmanifest', PREVIEW))).json();
  check(manifest.display === 'standalone' && manifest.icons.some((i) => i.purpose === 'maskable'), 'installable manifest (standalone, maskable icon)');
}

await browser.close();
console.log(failures ? `\n${failures} check(s) failed` : '\nAll checks passed');
process.exit(failures ? 1 : 0);
