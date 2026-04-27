#!/usr/bin/env node
import fs from 'node:fs';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { defaultPort, defaultStateDir, defaultStateFile, startServer, type ServerState } from './server.js';

const args = process.argv.slice(2);
const command = args[0] || 'status';
const fallbackFlag = '--fallback-cdp';

function readState(): ServerState | null {
  try {
    return JSON.parse(fs.readFileSync(defaultStateFile(), 'utf-8'));
  } catch {
    return null;
  }
}

async function healthy(state: ServerState | null): Promise<boolean> {
  if (!state) return false;
  try {
    const res = await fetch(`http://127.0.0.1:${state.port}/status?token=${state.token}`);
    return res.ok;
  } catch {
    return false;
  }
}

async function ensureServer(headed = false): Promise<ServerState> {
  let state = readState();
  if (await healthy(state)) return state!;
  fs.mkdirSync(defaultStateDir(), { recursive: true, mode: 0o700 });
  const cliPath = fileURLToPath(import.meta.url);
  const proc = spawn(process.execPath, [cliPath, '__server', headed ? '--headed' : ''], {
    detached: true,
    stdio: 'ignore',
    env: { ...process.env },
  });
  proc.unref();
  const deadline = Date.now() + 10000;
  while (Date.now() < deadline) {
    await new Promise(r => setTimeout(r, 200));
    state = readState();
    if (await healthy(state)) return state!;
  }
  throw new Error('qa-browser server did not start');
}

async function request(method: string, pathName: string, body?: string): Promise<any> {
  const state = await ensureServer();
  const res = await fetch(`http://127.0.0.1:${state.port}/${pathName}${pathName.includes('?') ? '&' : '?'}token=${state.token}`, {
    method,
    body,
  });
  const json = await res.json();
  if (!res.ok) throw new Error(json.error || res.statusText);
  return json;
}

function query(params: Record<string, string | number | undefined>): string {
  const q = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined) q.set(key, String(value));
  }
  return q.toString();
}

function hasFlag(flag: string): boolean {
  return args.includes(flag);
}

function positional(startIndex: number): string[] {
  return args.slice(startIndex).filter((arg) => arg !== fallbackFlag);
}

async function main(): Promise<void> {
  if (command === '__server') {
    await startServer({
      port: defaultPort(),
      stateDir: defaultStateDir(),
      stateFile: defaultStateFile(),
      headed: args.includes('--headed'),
    });
    return;
  }

  if (command === 'headed') {
    await ensureServer(true);
    const out = await request('GET', 'headed');
    console.log(JSON.stringify(out, null, 2));
    return;
  }

  if (command === 'status') {
    const state = await ensureServer();
    const out = await request('GET', 'status');
    console.log(JSON.stringify({ ...out, stateFile: defaultStateFile(), port: state.port }, null, 2));
    return;
  }

  if (command === 'goto') return console.log(JSON.stringify(await request('GET', `goto?${query({ url: args[1] })}`), null, 2));
  if (command === 'newtab') return console.log(JSON.stringify(await request('GET', `newtab?${query({ url: args[1] })}`), null, 2));
  if (command === 'closetab') return console.log(JSON.stringify(await request('GET', `closetab?${query({ id: args[1] })}`), null, 2));
  if (command === 'tabs') return console.log(JSON.stringify(await request('GET', 'tabs'), null, 2));
  if (command === 'snapshot') {
    const out = await request('GET', `snapshot?${query({ interactive: args.includes('--interactive') || args.includes('-i') ? 1 : 0 })}`);
    return console.log(out.text);
  }
  if (command === 'screenshot') return console.log(JSON.stringify(await request('GET', `screenshot?${query({ file: args[1] })}`), null, 2));
  if (command === 'click') {
    const [selector] = positional(1);
    return console.log(JSON.stringify(await request('POST', 'click', JSON.stringify({ selector, fallbackCdp: hasFlag(fallbackFlag) })), null, 2));
  }
  if (command === 'fill') {
    const [selector, ...valueParts] = positional(1);
    return console.log(JSON.stringify(await request('POST', 'fill', JSON.stringify({ selector, value: valueParts.join(' '), fallbackCdp: hasFlag(fallbackFlag) })), null, 2));
  }
  if (command === 'hover') return console.log(JSON.stringify(await request('POST', 'hover', args[1]), null, 2));
  if (command === 'select') return console.log(JSON.stringify(await request('POST', 'select', JSON.stringify({ selector: args[1], value: args[2] })), null, 2));
  if (command === 'scroll') {
    const [y] = positional(1);
    return console.log(JSON.stringify(await request('POST', 'scroll', JSON.stringify({ y: y ?? 800, fallbackCdp: hasFlag(fallbackFlag) })), null, 2));
  }
  if (command === 'viewport') {
    const [w, h] = String(args[1]).split('x');
    return console.log(JSON.stringify(await request('GET', `viewport?${query({ w, h })}`), null, 2));
  }
  if (command === 'links') return console.log((await request('GET', 'links')).text);
  if (command === 'forms') return console.log((await request('GET', 'forms')).text);
  if (command === 'console') return console.log((await request('GET', `console?${query({ errors: args.includes('--errors') ? 1 : 0 })}`)).text);
  if (command === 'network') return console.log((await request('GET', `network?${query({ errors: args.includes('--errors') ? 1 : 0 })}`)).text);
  if (command === 'diff') return console.log((await request('GET', 'diff')).text);
  if (command === 'js' || command === 'eval') return console.log((await request('POST', 'js', args.slice(1).join(' '))).text);
  if (command === 'inspect') return console.log((await request('POST', 'inspect', args[1])).text);
  if (command === 'token') {
    const clientId = args[args.indexOf('--client') + 1] || `worker-${Date.now()}`;
    const scopes = args[args.indexOf('--scopes') + 1] || 'read,write,meta';
    const domains = args[args.indexOf('--domains') + 1] || '';
    const setup = args.includes('--setup');
    return console.log(JSON.stringify(await request('POST', 'token', JSON.stringify({ clientId, scopes, domains, setup })), null, 2));
  }
  if (command === 'pair') return console.log(JSON.stringify(await request('POST', 'pair', JSON.stringify({ setupKey: args[1] })), null, 2));
  if (command === 'stop') return console.log(JSON.stringify(await request('GET', 'stop'), null, 2));

  throw new Error(`Unknown command: ${command}`);
}

main().catch((error) => {
  const message = String(error?.message || error);
  if (message.includes('Please run the following command to download new browsers')) {
    console.error('Playwright Chromium is not installed. Run: npx playwright install chromium');
  } else {
    console.error(message);
  }
  process.exit(1);
});
