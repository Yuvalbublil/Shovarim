/**
 * Runs the real Apps Script backend (apps-script/src/*.js) inside Node with an in-memory
 * fake of the Google services it uses. Used by the unit tests and by the dev server
 * (vite plugin in dev/vite-fake-api.ts), so local work exercises the actual backend code.
 *
 * The fake mimics the Sheets behaviours that matter here: cells that are not formatted as
 * plain text ("@") turn numeric-looking strings into numbers (losing digits past ~15) and
 * strings starting with "=" into formulas.
 */
import vm from 'node:vm';
import { createHash, randomUUID } from 'node:crypto';
import { readScriptSources, scriptBuildId } from '../scripts/script-build.mjs';
import { createFakeGmail, type FakeGmailState } from './fake-gmail.ts';

export type Cell = string | number | boolean | Date;

function isEmpty(v: unknown) {
  return v === '' || v === undefined || v === null;
}

export class FakeSheet {
  name: string;
  rows: Cell[][] = [];
  formats: string[][] = [];
  maxRows = 1000;
  maxCols = 26;
  frozenRows = 0;

  constructor(name: string) {
    this.name = name;
  }

  getName() {
    return this.name;
  }

  getLastRow() {
    for (let r = this.rows.length - 1; r >= 0; r--) {
      if (this.rows[r] && this.rows[r].some((c) => !isEmpty(c))) return r + 1;
    }
    return 0;
  }

  getLastColumn() {
    let max = 0;
    for (const row of this.rows) {
      if (!row) continue;
      for (let c = row.length - 1; c >= 0; c--) {
        if (!isEmpty(row[c])) {
          max = Math.max(max, c + 1);
          break;
        }
      }
    }
    return max;
  }

  getMaxRows() {
    return this.maxRows;
  }

  getMaxColumns() {
    return this.maxCols;
  }

  insertRowsAfter(_after: number, n: number) {
    this.maxRows += n;
    return this;
  }

  setFrozenRows(n: number) {
    this.frozenRows = n;
    return this;
  }

  getRange(row: number, col: number, numRows = 1, numCols = 1) {
    if (row < 1 || col < 1 || numRows < 1 || numCols < 1) throw new Error('Invalid range');
    if (row + numRows - 1 > this.maxRows || col + numCols - 1 > this.maxCols) {
      throw new Error('The coordinates of the range are outside the dimensions of the sheet.');
    }
    return new FakeRange(this, row, col, numRows, numCols);
  }

  getDataRange() {
    return this.getRange(1, 1, Math.max(1, this.getLastRow()), Math.max(1, this.getLastColumn()));
  }

  cell(r: number, c: number): Cell {
    const v = this.rows[r] ? this.rows[r][c] : undefined;
    return v === undefined || v === null ? '' : v;
  }

  format(r: number, c: number) {
    return (this.formats[r] && this.formats[r][c]) || '';
  }

  /** Stores a value the way Sheets would interpret user-entered input. */
  put(r: number, c: number, v: Cell) {
    let stored: Cell = v;
    if (typeof v === 'string' && this.format(r, c) !== '@') {
      if (/^[+-]?\d+(\.\d+)?$/.test(v.trim())) stored = Number(v);
      else if (v.startsWith('=')) stored = `#FORMULA${v}`;
      else if (/^(true|false)$/i.test(v)) stored = v.toUpperCase() === 'TRUE';
    }
    (this.rows[r] ||= [])[c] = stored;
  }

  /** Test helper: header + rows as plain objects. */
  dump() {
    const values = this.getLastRow() ? this.getDataRange().getValues() : [];
    const [header = [], ...rest] = values;
    return rest.map((row) => Object.fromEntries(header.map((h, i) => [String(h), row[i]])));
  }
}

export class FakeRange {
  private sheet: FakeSheet;
  private row: number;
  private col: number;
  private numRows: number;
  private numCols: number;

  constructor(sheet: FakeSheet, row: number, col: number, numRows: number, numCols: number) {
    this.sheet = sheet;
    this.row = row;
    this.col = col;
    this.numRows = numRows;
    this.numCols = numCols;
  }

  private each(fn: (r: number, c: number, i: number, j: number) => void) {
    for (let i = 0; i < this.numRows; i++) {
      for (let j = 0; j < this.numCols; j++) fn(this.row - 1 + i, this.col - 1 + j, i, j);
    }
  }

  private check(values: unknown[][]) {
    if (values.length !== this.numRows || values.some((r) => r.length !== this.numCols)) {
      throw new Error(`Data has ${values.length}x${values[0]?.length} but range is ${this.numRows}x${this.numCols}`);
    }
  }

  getValues() {
    const out: Cell[][] = [];
    this.each((r, c, i) => {
      (out[i] ||= []).push(this.sheet.cell(r, c));
    });
    return out;
  }

  getValue() {
    return this.sheet.cell(this.row - 1, this.col - 1);
  }

  setValues(values: Cell[][]) {
    this.check(values);
    this.each((r, c, i, j) => this.sheet.put(r, c, values[i][j]));
    return this;
  }

  setValue(v: Cell) {
    this.each((r, c) => this.sheet.put(r, c, v));
    return this;
  }

  getNumberFormats() {
    const out: string[][] = [];
    this.each((r, c, i) => {
      (out[i] ||= []).push(this.sheet.format(r, c));
    });
    return out;
  }

  setNumberFormats(formats: string[][]) {
    this.check(formats);
    this.each((r, c, i, j) => {
      (this.sheet.formats[r] ||= [])[c] = formats[i][j];
    });
    return this;
  }

  setNumberFormat(format: string) {
    this.each((r, c) => {
      (this.sheet.formats[r] ||= [])[c] = format;
    });
    return this;
  }

  setFontWeight() {
    return this;
  }
}

export class FakeSpreadsheet {
  sheets: FakeSheet[] = [];

  getSheetByName(name: string) {
    return this.sheets.find((s) => s.name === name) || null;
  }

  insertSheet(name: string) {
    if (this.getSheetByName(name)) throw new Error(`A sheet named ${name} already exists`);
    const sh = new FakeSheet(name);
    this.sheets.push(sh);
    return sh;
  }

  getSheets() {
    return this.sheets;
  }
}

export interface FakeTrigger {
  fn: string;
  everyDays: number;
  atHour: number;
}

export interface Gas {
  ss: FakeSpreadsheet;
  props: Map<string, string>;
  /** Emails sent with MailApp. */
  sent: { to: string; subject: string; body: string; htmlBody?: string }[];
  /** Installed time triggers (ScriptApp). */
  triggers: FakeTrigger[];
  /** Sets the script's "today" (yyyy-MM-dd) for date-dependent code; undefined = the real date. */
  setToday(day: string | undefined): void;
  /** The script's global scope: every function declared in apps-script/src. */
  g: Record<string, any>;
  /** Simulates an HTTP POST from the app and returns the parsed JSON response. */
  post(body: unknown): any;
  /** Raw doPost on a string body (as the dev server receives it). */
  postRaw(body: string): string;
  get(): any;
}

export interface GasOptions {
  timeZone?: string;
  /**
   * The SCRIPT_BUILD that npm run gas:bundle appends to Code.gs. Defaults to the current build
   * (an up-to-date deployment); another value acts like an outdated script, and null like a
   * script from before build ids existed.
   */
  scriptBuild?: string | null;
  /** A fake mailbox for the Gmail advanced service; without it `Gmail` is undefined (not connected). */
  gmail?: FakeGmailState;
}

export function createGas(opts: GasOptions = {}): Gas {
  const timeZone = opts.timeZone || 'Asia/Jerusalem';
  const scriptBuild = opts.scriptBuild === undefined ? scriptBuildId() : opts.scriptBuild;
  const ss = new FakeSpreadsheet();
  const props = new Map<string, string>();
  const sent: Gas['sent'] = [];
  const triggers: FakeTrigger[] = [];

  const globals: Record<string, unknown> = {
    console,
    SpreadsheetApp: {
      getActiveSpreadsheet: () => ss,
      getActive: () => ss,
      flush() {},
      getUi() {
        throw new Error('No UI available in the fake Apps Script runtime');
      },
    },
    LockService: {
      getScriptLock: () => ({ tryLock: () => true, waitLock() {}, releaseLock() {}, hasLock: () => true }),
    },
    Utilities: {
      getUuid: () => randomUUID(),
      DigestAlgorithm: { SHA_256: 'SHA_256' },
      Charset: { UTF_8: 'UTF_8' },
      // Apps Script returns signed bytes (-128..127).
      computeDigest: (_alg: string, value: string) =>
        Array.from(createHash('sha256').update(value, 'utf8').digest()).map((b) => (b > 127 ? b - 256 : b)),
      base64Decode: (s: string) => Array.from(Buffer.from(s, 'base64')).map((b) => (b > 127 ? b - 256 : b)),
      newBlob: (bytes: number[]) => ({
        getDataAsString: (charset = 'UTF-8') =>
          Buffer.from(bytes.map((b) => (b + 256) % 256)).toString(/^utf-?8$/i.test(charset) ? 'utf8' : 'latin1'),
      }),
      formatDate: (date: Date, tz: string, fmt: string) => {
        if (fmt !== 'yyyy-MM-dd') throw new Error(`fake formatDate: unsupported format ${fmt}`);
        return new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);
      },
    },
    Session: { getScriptTimeZone: () => timeZone, getEffectiveUser: () => ({ getEmail: () => 'owner@example.com' }) },
    MailApp: {
      sendEmail(msg: { to: string; subject: string; body: string; htmlBody?: string }) {
        sent.push({ to: msg.to, subject: msg.subject, body: msg.body, htmlBody: msg.htmlBody });
      },
    },
    ScriptApp: {
      getProjectTriggers: () => triggers.map((t) => ({ _t: t, getHandlerFunction: () => t.fn })),
      deleteTrigger(handle: { _t: FakeTrigger }) {
        const i = triggers.indexOf(handle._t);
        if (i >= 0) triggers.splice(i, 1);
      },
      newTrigger(fn: string) {
        const t: FakeTrigger = { fn, everyDays: 0, atHour: 0 };
        const b = {
          timeBased: () => b,
          everyDays: (n: number) => ((t.everyDays = n), b),
          atHour: (h: number) => ((t.atHour = h), b),
          create: () => (triggers.push(t), t),
        };
        return b;
      },
    },
    ContentService: {
      MimeType: { JSON: 'JSON' },
      createTextOutput(content: string) {
        return {
          content,
          setMimeType() {
            return this;
          },
          getContent() {
            return this.content;
          },
        };
      },
    },
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: (k: string) => (props.has(k) ? props.get(k)! : null),
        setProperty: (k: string, v: string) => void props.set(k, v),
        setProperties: (o: Record<string, string>) => Object.entries(o).forEach(([k, v]) => props.set(k, v)),
      }),
    },
  };

  if (scriptBuild !== null) globals.SCRIPT_BUILD = scriptBuild;
  if (opts.gmail) globals.Gmail = createFakeGmail(opts.gmail);

  const context = vm.createContext(globals);
  for (const f of readScriptSources()) vm.runInContext(f.text, context, { filename: f.name });
  const g = context as Record<string, any>;
  const realToday = g.util_todayIso;

  return {
    ss,
    props,
    sent,
    triggers,
    setToday(day) {
      g.util_todayIso = day ? () => day : realToday;
    },
    g,
    postRaw: (body: string) => g.doPost({ postData: { contents: body } }).getContent(),
    post: (body: unknown) => JSON.parse(g.doPost({ postData: { contents: JSON.stringify(body) } }).getContent()),
    get: () => JSON.parse(g.doGet().getContent()),
  };
}

/** Adds a member with a known token (dev/test only; real invites use members_create). */
export function addMember(gas: Gas, opts: { name: string; role?: 'admin' | 'member'; groups: string[]; token: string }) {
  const m = {
    id: gas.g.util_newId('m'),
    name: opts.name,
    role: opts.role || 'member',
    groups: opts.groups.join(','),
    token_hash: gas.g.auth_hashToken(opts.token),
    active: true,
    created_at: new Date().toISOString(),
  };
  gas.g.db_insert('Members', m);
  return m;
}
