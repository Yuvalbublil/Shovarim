// The Apps Script build id: a short hash of apps-script/src/*.js. It changes exactly when the
// script must be pasted again. The bundler writes it into Code.gs (SCRIPT_BUILD), and the app is
// built with the same id (__SCRIPT_BUILD__), so the app can tell admins when the deployed script
// is older than the app.
import { readdirSync, readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

export const SCRIPT_SRC = join(dirname(fileURLToPath(import.meta.url)), '..', 'apps-script', 'src');

/** The script files in bundle order, with line endings normalized so every machine reads the same text. */
export function readScriptSources() {
  return readdirSync(SCRIPT_SRC)
    .filter((f) => f.endsWith('.js'))
    .sort()
    .map((name) => ({ name, text: readFileSync(join(SCRIPT_SRC, name), 'utf8').replace(/\r\n?/g, '\n') }));
}

/** First 12 hex characters of a SHA-256 over every file's name and contents. */
export function scriptBuildId() {
  const hash = createHash('sha256');
  for (const { name, text } of readScriptSources()) hash.update(`${name}\0${text}\0`);
  return hash.digest('hex').slice(0, 12);
}
