/**
 * Vite plugin: serves the real Apps Script backend (in the fake runtime, with demo data)
 * at /fake-api/exec, for `npm run dev` and `npm run preview`. Never part of the production build.
 *
 *   POST /fake-api/exec   -> doPost (same JSON protocol as the deployed web app)
 *   GET  /fake-api/exec   -> doGet health check
 *   POST /fake-api/reset  -> fresh demo data (used by E2E tests)
 *
 * FAKE_SCRIPT_BUILD=old (or any other id) acts like an outdated deployed script, and
 * FAKE_SCRIPT_BUILD=none like a script from before build ids. Unset: up to date.
 */
import type { Connect, Plugin } from 'vite';
import type { Gas, GasOptions } from './fake-gas.ts';
import { createSeededGas, DEV_TOKENS } from './seed.ts';
import { demoGmail } from './fake-gmail.ts';

/** FAKE_SCRIPT_BUILD: unset = the current build, 'none' = no build id, 'old' = an outdated build. */
export function fakeScriptBuild(env = process.env.FAKE_SCRIPT_BUILD): GasOptions['scriptBuild'] {
  if (!env) return undefined;
  if (env === 'none') return null;
  if (env === 'old') return '000000000000';
  return env;
}

export function fakeApiPlugin(): Plugin {
  let gas: Gas | null = null;
  const delay = Number(process.env.FAKE_API_DELAY_MS || 300);
  // The demo admin can try Settings ▸ Import from Gmail on made-up Hever emails.
  const seed = () => createSeededGas({ scriptBuild: fakeScriptBuild(), gmail: demoGmail() });

  const middleware: Connect.NextHandleFunction = (req, res, next) => {
    const url = req.url || '';
    if (!url.startsWith('/fake-api/')) return next();
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Content-Type', 'application/json');
    if (req.method === 'OPTIONS') {
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
      res.end();
      return;
    }
    if (url.startsWith('/fake-api/reset')) {
      gas = seed();
      res.end('{"ok":true}');
      return;
    }
    gas ||= seed();
    if (req.method === 'GET') {
      res.end(JSON.stringify(gas.get()));
      return;
    }
    let body = '';
    req.setEncoding('utf8');
    req.on('data', (chunk) => (body += chunk));
    req.on('end', () => {
      const out = gas!.postRaw(body);
      setTimeout(() => res.end(out), delay);
    });
  };

  return {
    name: 'shovarim-fake-api',
    configureServer(server) {
      server.middlewares.use(middleware);
      server.httpServer?.once('listening', () => {
        const base = server.config.base;
        setTimeout(() => {
          server.config.logger.info(
            `\n  Fake API ready. Join as demo admin:\n  ${devJoinPath(base, DEV_TOKENS.admin)}\n` +
              `  Join as a member of two groups:\n  ${devJoinPath(base, DEV_TOKENS.member)}\n` +
              (process.env.FAKE_SCRIPT_BUILD ? `  FAKE_SCRIPT_BUILD=${process.env.FAKE_SCRIPT_BUILD}: the script acts outdated.\n` : ''),
          );
        }, 50);
      });
    },
    configurePreviewServer(server) {
      server.middlewares.use(middleware);
    },
  };
}

export function devJoinPath(base: string, token: string) {
  return `${base}#/join?api=${encodeURIComponent('/fake-api/exec')}&t=${token}`;
}
