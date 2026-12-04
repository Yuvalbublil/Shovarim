// End-to-end check of the app in a phone-sized Chromium, against the dev server's fake API
// (which runs the real Apps Script code). Usage:
//   npm run dev            (in another terminal)
//   npm run test:e2e       (BASE_URL / PREVIEW_URL / SHOTS env vars are optional)
// With PREVIEW_URL set (npm run build && npm run preview) it also checks offline use.
// Script update reminder: run `FAKE_SCRIPT_BUILD=old npm run dev`, then `E2E_OUTDATED=1 npm run test:e2e`.
// That runs only the reminder checks (the main run expects an up-to-date script).
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { he } from '../../src/i18n/he.ts';
import { en } from '../../src/i18n/en.ts';
import { scriptBuildId } from '../../scripts/script-build.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const BASE = process.env.BASE_URL || 'http://localhost:5173/Shovarim/';
const PREVIEW = process.env.PREVIEW_URL || '';
const SHOTS = process.env.SHOTS || 'test-results/e2e';
const OUTDATED = process.env.E2E_OUTDATED === '1';
const CODE_GS_URL = 'https://raw.githubusercontent.com/Yuvalbublil/Shovarim/main/apps-script/dist/Code.gs';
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

/** Reads the code shown on the register screen with the app's own scanner (dev server only). */
async function readRegisterCode(page) {
  const png = await page.getByTestId('register-barcode').screenshot();
  return page.evaluate(
    async ([scanner, b64]) => {
      const { detectInImage } = await import(scanner);
      const found = await detectInImage(await (await fetch(`data:image/png;base64,${b64}`)).blob());
      return found && { value: found.rawValue, format: found.format };
    },
    [new URL('src/components/BarcodeScanner.tsx', BASE).href, png.toString('base64')],
  );
}
const shownFormat = (page, format) => page.locator(`[data-testid="register-barcode"][data-format="${format}"]`);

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

function finish() {
  console.log(failures ? `\n${failures} check(s) failed` : '\nAll checks passed');
  process.exit(failures ? 1 : 0);
}

const health = await (await fetch(new URL('/fake-api/exec', BASE))).json();
if ((health.data.scriptBuild !== scriptBuildId()) !== OUTDATED) {
  console.log(
    OUTDATED
      ? 'E2E_OUTDATED=1 needs a dev server started with FAKE_SCRIPT_BUILD=old.'
      : `The dev server's script is not the current build (FAKE_SCRIPT_BUILD set?). Restart it without it, or set E2E_OUTDATED=1.`,
  );
  await browser.close();
  process.exit(1);
}

// ---------------------------------------------------------------- outdated script (E2E_OUTDATED=1)
if (OUTDATED) {
  const notice = (page, dict) => page.getByRole('link', { name: dict['script.updateTitle'] });
  const card = (page, dict) => page.getByRole('heading', { name: dict['script.updateTitle'] });

  console.log('Script update reminder (admin):');
  {
    const { page, context } = await newPhone(browser);
    await page.goto(joinUrl(BASE, TOKENS.admin));
    await page.getByRole('button', { name: he['join.open'] }).click();
    await page.getByRole('heading', { name: he['wallet.title'] }).waitFor();
    await notice(page, he).waitFor();
    check(true, 'the Wallet shows "script update available" to the admin');
    await page.screenshot({ path: `${SHOTS}/20-script-notice-he.png` });
    await notice(page, he).click();
    await card(page, he).waitFor();
    check(page.url().endsWith('#/settings'), 'the notice opens Settings');
    check(await page.getByText(he['script.step3Warning']).isVisible(), 'the steps warn against "New deployment"');
    await page.screenshot({ path: `${SHOTS}/21-script-card-he.png`, fullPage: true });
    await page.getByRole('button', { name: he['script.copyLink'] }).click();
    check((await page.evaluate(() => navigator.clipboard.readText())) === CODE_GS_URL, 'Copy puts the Code.gs link on the clipboard');
    check((await page.getByRole('link', { name: he['script.openLink'] }).getAttribute('href')) === CODE_GS_URL, 'Open links to the raw Code.gs');
    await page.getByRole('status').filter({ hasText: he['common.copied'] }).waitFor({ state: 'detached' });
    // The card's own Refresh comes first (Settings ▸ Data has another).
    await page.getByRole('button', { name: he['common.refresh'] }).first().click();
    await page.getByRole('status').filter({ hasText: he['script.stillOutdated'] }).waitFor();
    check(await card(page, he).isVisible(), 'Refresh checks again and the card stays while the script is old');
    await page.getByRole('status').waitFor({ state: 'detached' });

    await page.getByRole('tab', { name: 'English' }).click();
    await card(page, en).waitFor();
    await page.screenshot({ path: `${SHOTS}/22-script-card-en.png`, fullPage: true });
    await page.getByRole('link', { name: en['nav.wallet'] }).click();
    await notice(page, en).waitFor();
    check(true, 'the notice is shown in English too');
    await page.screenshot({ path: `${SHOTS}/23-script-notice-en.png` });
    await page.reload();
    await notice(page, en).waitFor();
    check(true, 'the notice comes back after a reload');
    await context.close();
  }

  console.log('Script update reminder (member):');
  {
    const { page, context } = await newPhone(browser);
    await page.goto(joinUrl(BASE, TOKENS.member));
    await page.getByRole('button', { name: he['join.open'] }).click();
    await page.getByRole('heading', { name: he['wallet.title'] }).waitFor();
    await page.getByText('2000000000016').waitFor();
    check((await notice(page, he).count()) === 0, 'a member sees no notice on the Wallet');
    await page.getByRole('link', { name: he['nav.settings'] }).click();
    await page.getByRole('heading', { name: he['settings.title'] }).waitFor();
    check((await card(page, he).count()) === 0, 'a member sees no update card in Settings');
    await context.close();
  }

  await browser.close();
  finish();
}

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
  check((await page.getByRole('link', { name: he['script.updateTitle'] }).count()) === 0, 'no script update notice while the script is current');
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

  // Show at the register: a code with a dash is drawn as Code 128 and reads back exactly
  const register = page.getByRole('dialog', { name: he['register.show'] });
  await page.getByRole('button', { name: he['register.show'] }).click();
  await register.waitFor();
  await shownFormat(page, 'Code128').waitFor({ timeout: 20000 });
  let read = await readRegisterCode(page);
  check(read?.value === '120000000-0001' && read.format === 'code_128', `register screen shows a Code 128 that scans as the code (${JSON.stringify(read)})`);
  await register.getByRole('button', { name: he['common.close'] }).click();
  await register.waitFor({ state: 'detached' });
  check((await page.locator('li').count()) === 3, 'showing the code adds nothing to the history');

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

  // Show at the register: the scanned format is remembered (EAN-13), QR is one tap away
  await page.getByRole('button', { name: he['register.show'] }).click();
  await register.waitFor();
  await shownFormat(page, 'EAN13').waitFor({ timeout: 20000 });
  check(await register.getByText(he['register.tip']).isVisible(), 'register screen has the brightness tip');
  await page.screenshot({ path: `${SHOTS}/07b-register-he.png` });
  read = await readRegisterCode(page);
  check(read?.value === code && read.format === 'ean_13', `the scanned EAN-13 is shown as EAN-13 and scans as the code (${JSON.stringify(read)})`);
  const [saved] = await Promise.all([
    page.waitForResponse((r) => r.url().includes('/fake-api/exec') && r.request().postData()?.includes('qr_code')),
    register.getByRole('tab', { name: he['register.qr'] }).click(),
  ]);
  await shownFormat(page, 'QRCode').waitFor();
  await page.screenshot({ path: `${SHOTS}/07c-register-qr-he.png` });
  read = await readRegisterCode(page);
  check(read?.value === code && read.format === 'qr_code', `QR scans as the code (${JSON.stringify(read)})`);
  check((await saved.json()).data.voucher.barcode_format === 'qr_code', 'the QR choice is saved on the voucher');
  await page.keyboard.press('Escape');
  await register.waitFor({ state: 'detached' });
  await page.getByRole('button', { name: he['register.show'] }).click();
  await shownFormat(page, 'QRCode').waitFor({ timeout: 20000 });
  check(await register.getByRole('tab', { name: he['register.qr'] }).getAttribute('aria-selected') === 'true', 'the register screen opens with QR next time');
  await page.keyboard.press('Escape');
  await register.waitFor({ state: 'detached' });
  check(await page.getByRole('button', { name: he['voucher.checkBalance'] }).isVisible(), 'check-balance button uses the type link');

  // Check balance → back in the app, type the balance the site showed and press Enter
  const [site] = await Promise.all([
    page.context().waitForEvent('page'),
    page.getByRole('button', { name: he['voucher.checkBalance'] }).click(),
  ]);
  await site.close();
  await page.getByRole('dialog').waitFor();
  check(await page.getByRole('tab', { name: he['update.modeSet'] }).getAttribute('aria-selected') === 'true', 'check balance opens "balance left"');
  await page.getByLabel(he['update.balanceLeft']).fill('120');
  await page.keyboard.press('Enter');
  await page.getByRole('dialog').waitFor({ state: 'detached' });
  const checked = await page.locator('li').first().innerText();
  check(checked.includes(he['history.set_balance']) && checked.includes('120'), `checked balance is saved (latest history: "${checked.replace(/\s+/g, ' ')}")`);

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
  check((await page.getByRole('heading', { name: en['script.updateTitle'] }).count()) === 0, 'no script update card while the script is current');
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
  await page.getByRole('link', { name: he['nav.settings'] }).click();
  await page.getByRole('heading', { name: he['settings.title'] }).waitFor();
  check((await page.getByRole('link', { name: new RegExp(he['people.title']) }).count()) === 0, 'non-admin has no People row in Settings');
  await page.goto(`${BASE}#/people`);
  await page.getByText(he['people.adminsOnly']).waitFor();
  check(true, 'non-admin opening People sees "admins only"');
  await context.close();
}

// ---------------------------------------------------------------- people: invite, new link, groups, revoke
console.log('People (admin, in the app):');
{
  /** Opens an invite link in a fresh phone. Returns 'wallet' when it signs in, 'refused' when it is not valid. */
  const tryLink = async (link, inspect) => {
    const { context, page } = await newPhone(browser);
    await page.goto(link);
    const open = page.getByRole('button', { name: he['join.open'] });
    await open.or(page.getByText(he['join.failed'])).waitFor();
    let result = 'refused';
    if (await open.isVisible()) {
      await open.click();
      await page.getByRole('heading', { name: he['wallet.title'] }).waitFor();
      if (inspect) await inspect(page);
      result = 'wallet';
    } else if (!(await page.getByText(he['errors.unauthorized']).isVisible())) result = 'error';
    await context.close();
    return result;
  };

  const { context, page } = await newPhone(browser);
  // Stands in for the phone's share menu, to see what the Share button hands over.
  await context.addInitScript(() => {
    navigator.share = async (data) => {
      window.__shared = data;
    };
  });
  await page.goto(joinUrl(BASE, TOKENS.admin));
  await page.getByRole('button', { name: he['join.open'] }).click();
  await page.getByRole('heading', { name: he['wallet.title'] }).waitFor();
  await page.getByRole('link', { name: he['nav.settings'] }).click();
  await page.getByRole('link', { name: new RegExp(he['people.title']) }).click();
  await page.getByRole('heading', { name: he['people.title'] }).waitFor();
  const row = (name) => page.locator('main').getByRole('button', { name: new RegExp(`^${name}`) });
  await row('Noa').waitFor();
  check((await row('Dev Admin').innerText()).includes(he['people.you']), 'lists the admin, marked as you');
  check((await row('Noa').innerText()).includes('בית') && !(await row('Noa').innerText()).includes('הורים'), "group chips show only the admin's groups");
  check((await row('Other').count()) === 0, "members outside the admin's groups are not listed");
  await page.screenshot({ path: `${SHOTS}/13-people-he.png`, fullPage: true });

  // Invite into a new group
  const sheet = page.getByRole('dialog');
  await page.getByRole('button', { name: he['people.invite'] }).click();
  await sheet.getByLabel(he['people.name'], { exact: true }).fill('Test');
  await sheet.getByLabel(he['people.group']).selectOption({ label: he['people.newGroup'] });
  await sheet.getByLabel(he['people.newGroupName']).fill('משפחת טסט');
  await page.screenshot({ path: `${SHOTS}/14-invite-he.png` });
  await sheet.getByRole('button', { name: he['people.createLink'] }).click();
  const linkBox = sheet.getByLabel(he['people.link']);
  await linkBox.waitFor();
  const firstLink = await linkBox.inputValue();
  check(firstLink.startsWith(`${BASE}#/join?api=%2Ffake-api%2Fexec&t=`) && /&t=[0-9a-f]{64}$/.test(firstLink), 'invite shows the personal join link');
  check(await sheet.getByText(he['people.linkWarning'].replace('{name}', 'Test')).isVisible(), 'warns to send the link only to that person');
  await page.screenshot({ path: `${SHOTS}/15-invite-result-he.png` });
  await sheet.getByRole('button', { name: he['people.share'] }).click();
  const shared = await (await page.waitForFunction(() => window.__shared)).jsonValue();
  check(shared.url === firstLink && shared.title === he['app.name'], 'Share hands the link to the share menu');
  await sheet.getByRole('button', { name: he['common.copy'] }).click();
  check((await page.evaluate(() => navigator.clipboard.readText())) === firstLink, 'Copy puts the link on the clipboard');
  await sheet.getByRole('button', { name: he['people.done'] }).click();
  await sheet.waitFor({ state: 'detached' });
  check((await row('Test').innerText()).includes('משפחת טסט'), 'the new member is listed in the new group');

  check(
    (await tryLink(firstLink, async (p) => check(await p.getByText(he['wallet.empty']).isVisible(), 'the new group starts with an empty wallet'))) ===
      'wallet',
    'the invite link opens the wallet in a fresh browser',
  );

  // New link: the old one stops working
  await row('Test').click();
  await sheet.getByRole('button', { name: he['people.revoke'] }).waitFor();
  await page.screenshot({ path: `${SHOTS}/16-member-he.png` });
  await sheet.getByRole('button', { name: he['people.newLink'] }).click();
  check(await sheet.getByText(he['people.newLinkConfirm'].replace('{name}', 'Test')).isVisible(), 'new link asks to confirm first');
  await sheet.getByRole('button', { name: he['people.newLink'] }).click();
  await linkBox.waitFor();
  const secondLink = await linkBox.inputValue();
  check(secondLink !== firstLink, 'new link differs from the old one');
  await sheet.getByRole('button', { name: he['people.done'] }).click();
  check((await tryLink(firstLink)) === 'refused', 'the old link now shows "not valid"');
  check((await tryLink(secondLink)) === 'wallet', 'the new link works');

  // Groups
  await row('Test').click();
  await sheet.getByRole('button', { name: he['people.groups'] }).click();
  await sheet.getByLabel('בית', { exact: true }).check();
  await sheet.getByRole('button', { name: he['common.save'] }).click();
  await sheet.waitFor({ state: 'detached' });
  check((await row('Test').innerText()).includes('בית'), 'Groups… adds the member to another group');
  await row('Test').click();
  await sheet.getByRole('button', { name: he['people.groups'] }).click();
  await sheet.getByLabel('בית', { exact: true }).uncheck();
  await sheet.getByLabel('משפחת טסט', { exact: true }).uncheck();
  await sheet.getByRole('button', { name: he['common.save'] }).click();
  check(await sheet.getByText(he['errors.last_group']).isVisible(), 'cannot remove the last group');
  await page.keyboard.press('Escape');
  await row('Noa').click();
  await sheet.getByRole('button', { name: he['people.groups'] }).click();
  check(await sheet.getByText(he['people.otherGroups'].replace('{name}', 'Noa')).isVisible(), "says that groups the admin is not in are kept");
  await page.keyboard.press('Escape');
  await row('Dev Admin').click();
  await sheet.getByRole('button', { name: he['people.newLink'] }).waitFor();
  check((await sheet.getByRole('button', { name: he['people.revoke'] }).count()) === 0, 'no Revoke for yourself');
  await page.keyboard.press('Escape');

  // Revoke
  await row('Test').click();
  await sheet.getByRole('button', { name: he['people.revoke'] }).click();
  check(await sheet.getByText(he['people.revokeConfirm'].replace('{name}', 'Test')).isVisible(), 'revoke asks to confirm first');
  await sheet.getByRole('button', { name: he['people.revoke'] }).click();
  await sheet.waitFor({ state: 'detached' });
  check((await row('Test').innerText()).includes(he['people.revoked']), 'the member is shown as revoked');
  check((await tryLink(secondLink)) === 'refused', 'after revoking, the link stops working');
  await page.getByRole('status').filter({ hasText: he['people.revokedDone'] }).waitFor({ state: 'detached' });

  // English: invite into an existing group as admin, and restore the revoked member
  await page.goto(`${BASE}#/settings`);
  await page.getByRole('tab', { name: 'English' }).click();
  await page.getByRole('link', { name: new RegExp(en['people.title']) }).click();
  await page.getByRole('heading', { name: en['people.title'] }).waitFor();
  check(await page.evaluate(() => document.documentElement.dir) === 'ltr', 'People page in English is LTR');
  await page.screenshot({ path: `${SHOTS}/17-people-en.png`, fullPage: true });
  await page.getByRole('button', { name: en['people.invite'] }).click();
  await sheet.getByLabel(en['people.name'], { exact: true }).fill('Dana');
  await sheet.getByLabel(en['people.adminToggle']).check();
  await sheet.getByRole('button', { name: en['people.createLink'] }).click();
  await sheet.getByLabel(en['people.link']).waitFor();
  const danaLink = await sheet.getByLabel(en['people.link']).inputValue();
  await page.screenshot({ path: `${SHOTS}/18-invite-result-en.png` });
  await sheet.getByRole('button', { name: en['people.done'] }).click();
  check((await row('Dana').innerText()).includes(en['settings.admin']) && (await row('Dana').innerText()).includes('בית'), 'invited as admin into the existing group');
  check(
    (await tryLink(danaLink, async (p) => check(await p.getByText('120000000-0001').isVisible(), "the new member sees the group's vouchers"))) === 'wallet',
    'the admin invite link works',
  );

  await row('Test').click();
  check(await sheet.getByText(en['people.revokedHint']).isVisible(), 'a revoked member offers a new link');
  await sheet.getByRole('button', { name: en['people.newLink'] }).click();
  check(await sheet.getByText(en['people.newLinkRestore'].replace('{name}', 'Test')).isVisible(), 'restoring asks to confirm first');
  await sheet.getByRole('button', { name: en['people.newLink'] }).click();
  await sheet.getByLabel(en['people.link']).waitFor();
  const restoredLink = await sheet.getByLabel(en['people.link']).inputValue();
  await sheet.getByRole('button', { name: en['people.done'] }).click();
  check(!(await row('Test').innerText()).includes(en['people.revoked']), 'the member is active again');
  check((await tryLink(restoredLink)) === 'wallet', 'a new link restores a revoked member');

  // A new link for yourself: this device switches to it instead of locking itself out.
  await row('Dev Admin').click();
  await sheet.getByRole('button', { name: en['people.newLink'] }).click();
  check(await sheet.getByText(en['people.newLinkSelf']).isVisible(), 'a new link for yourself says this device switches to it');
  await sheet.getByRole('button', { name: en['people.newLink'] }).click();
  await sheet.getByLabel(en['people.link']).waitFor();
  await sheet.getByRole('button', { name: en['people.done'] }).click();
  await page.goto(`${BASE}#/settings`);
  const [refreshed] = await Promise.all([
    page.waitForResponse((r) => r.url().includes('/fake-api/exec')),
    page.getByRole('button', { name: en['common.refresh'] }).click(),
  ]);
  check((await refreshed.json()).ok === true, 'this device keeps working with its new link');
  check((await tryLink(joinUrl(BASE, TOKENS.admin))) === 'refused', "the admin's old link stops working");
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
  // The barcode writer was never opened in this browser: it must come from the install-time cache.
  await page.getByRole('button', { name: he['register.show'] }).click();
  await shownFormat(page, 'Code128').waitFor({ timeout: 10000 });
  check(true, 'Show at register works offline (barcode writer precached)');
  await page.keyboard.press('Escape');
  await page.getByRole('dialog').waitFor({ state: 'detached' });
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
finish();
