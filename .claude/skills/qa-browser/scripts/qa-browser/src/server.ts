import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { BrowserManager } from './browser-manager.js';
import { TokenRegistry, type Scope } from './token-registry.js';

export interface ServerState {
  pid: number;
  port: number;
  token: string;
  stateDir: string;
  startedAt: string;
}

function readBody(req: http.IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', chunk => body += chunk);
    req.on('end', () => resolve(body));
    req.on('error', reject);
  });
}

function json(res: http.ServerResponse, status: number, body: unknown): void {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(body, null, 2));
}

function bearer(req: http.IncomingMessage): string {
  const auth = req.headers.authorization || '';
  return auth.startsWith('Bearer ') ? auth.slice(7) : '';
}

function parseBody(raw: string): any {
  const text = raw.trim();
  if (!text) return {};
  if (text.startsWith('{')) return JSON.parse(text);
  return { selector: raw };
}

export async function startServer(options: {
  port: number;
  stateDir: string;
  stateFile: string;
  headed?: boolean;
}): Promise<http.Server> {
  fs.mkdirSync(options.stateDir, { recursive: true, mode: 0o700 });
  const registryPath = path.join(options.stateDir, 'tokens.json');
  const registry = fs.existsSync(registryPath)
    ? TokenRegistry.fromSnapshot(JSON.parse(fs.readFileSync(registryPath, 'utf-8')))
    : new TokenRegistry();
  const browser = new BrowserManager(options.stateDir);
  await browser.launch(options.headed ?? false);

  const saveRegistry = () => fs.writeFileSync(registryPath, JSON.stringify(registry.snapshot(), null, 2), { mode: 0o600 });
  saveRegistry();

  const server = http.createServer(async (req, res) => {
    try {
      const parsed = new URL(req.url || '/', `http://127.0.0.1:${options.port}`);
      const command = parsed.pathname.slice(1) || 'status';
      if (command === 'pair') {
        const body = JSON.parse(await readBody(req) || '{}');
        const info = registry.exchangeSetupKey(body.setupKey);
        saveRegistry();
        return info ? json(res, 200, info) : json(res, 403, { error: 'invalid setup key' });
      }
      const token = bearer(req) || parsed.searchParams.get('token') || registry.getRootToken();
      const targetUrl = parsed.searchParams.get('url') ?? undefined;
      const auth = registry.authorize(token, command, targetUrl);
      if (!auth.ok) return json(res, 403, { error: auth.error });
      const owner = auth.info.clientId;

      if (command === 'status') return json(res, 200, { ok: true, mode: browser.mode(), pid: process.pid, port: options.port });
      if (command === 'tabs') return json(res, 200, await browser.tabs());
      if (command === 'goto') {
        const url = parsed.searchParams.get('url');
        if (!url) return json(res, 400, { error: 'url required' });
        await browser.goto(owner, url);
        return json(res, 200, { ok: true });
      }
      if (command === 'newtab') {
        const id = await browser.newTab(owner, parsed.searchParams.get('url') ?? 'about:blank');
        return json(res, 200, { id });
      }
      if (command === 'closetab') {
        await browser.closeTab(owner, Number(parsed.searchParams.get('id')));
        return json(res, 200, { ok: true });
      }
      if (command === 'snapshot') return json(res, 200, { text: await browser.snapshot(owner, parsed.searchParams.get('interactive') === '1') });
      if (command === 'screenshot') {
        const file = parsed.searchParams.get('file');
        if (!file) return json(res, 400, { error: 'file required' });
        await browser.screenshot(owner, file);
        return json(res, 200, { saved: file });
      }
      if (command === 'click') {
        const body = parseBody(await readBody(req));
        const result = await browser.click(owner, body.selector, { fallbackCdp: Boolean(body.fallbackCdp) });
        return json(res, 200, result);
      }
      if (command === 'fill') {
        const body = JSON.parse(await readBody(req));
        const result = await browser.fill(owner, body.selector, body.value, { fallbackCdp: Boolean(body.fallbackCdp) });
        return json(res, 200, result);
      }
      if (command === 'hover') {
        await browser.hover(owner, await readBody(req));
        return json(res, 200, { ok: true });
      }
      if (command === 'select') {
        const body = JSON.parse(await readBody(req));
        await browser.select(owner, body.selector, body.value);
        return json(res, 200, { ok: true });
      }
      if (command === 'scroll') {
        const body = req.method === 'POST' ? JSON.parse(await readBody(req) || '{}') : {};
        const y = Number(body.y ?? parsed.searchParams.get('y') ?? 800);
        const result = await browser.scroll(owner, y, { fallbackCdp: Boolean(body.fallbackCdp) });
        return json(res, 200, result);
      }
      if (command === 'viewport') {
        await browser.viewport(owner, Number(parsed.searchParams.get('w')), Number(parsed.searchParams.get('h')));
        return json(res, 200, { ok: true });
      }
      if (command === 'links') return json(res, 200, { text: await browser.links(owner) });
      if (command === 'forms') return json(res, 200, { text: await browser.forms(owner) });
      if (command === 'console') return json(res, 200, { text: browser.console(owner, parsed.searchParams.get('errors') === '1') });
      if (command === 'network') return json(res, 200, { text: browser.network(owner, parsed.searchParams.get('errors') === '1') });
      if (command === 'diff') return json(res, 200, { text: await browser.diff(owner) });
      if (command === 'js' || command === 'eval') return json(res, 200, { text: await browser.js(owner, await readBody(req)) });
      if (command === 'inspect') return json(res, 200, { text: await browser.inspect(owner, await readBody(req)) });
      if (command === 'headed') {
        await browser.relaunchHeaded();
        return json(res, 200, { ok: true, mode: 'headed' });
      }
      if (command === 'token') {
        if (!registry.isRoot(token)) return json(res, 403, { error: 'root token required' });
        const body = JSON.parse(await readBody(req) || '{}');
        const scopes = String(body.scopes ?? 'read,write,meta').split(',').filter(Boolean) as Scope[];
        const domains = String(body.domains ?? '').split(',').filter(Boolean);
        const info = body.setup
          ? registry.createSetupKey({ clientId: body.clientId, scopes, domains })
          : registry.createSession({ clientId: body.clientId, scopes, domains });
        saveRegistry();
        return json(res, 200, info);
      }
      if (command === 'stop') {
        json(res, 200, { ok: true });
        setTimeout(async () => {
          await browser.close();
          process.exit(0);
        }, 50);
        return;
      }

      return json(res, 404, { error: `unknown command: ${command}` });
    } catch (error: any) {
      return json(res, 500, { error: error.message });
    }
  });

  await new Promise<void>((resolve) => server.listen(options.port, '127.0.0.1', resolve));

  const state: ServerState = {
    pid: process.pid,
    port: options.port,
    token: registry.getRootToken(),
    stateDir: options.stateDir,
    startedAt: new Date().toISOString(),
  };
  fs.writeFileSync(options.stateFile, JSON.stringify(state, null, 2), { mode: 0o600 });

  return server;
}

export function defaultStateDir(): string {
  return path.resolve(process.env.QA_BROWSER_STATE_DIR || path.join(process.cwd(), '.qa', 'browser-state'));
}

export function defaultStateFile(): string {
  return path.join(defaultStateDir(), 'browser.json');
}

export function defaultPort(): number {
  return Number(process.env.QA_BROWSER_PORT || 3743);
}
