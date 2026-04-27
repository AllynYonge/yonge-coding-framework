import crypto from 'node:crypto';

export type Scope = 'read' | 'write' | 'admin' | 'meta' | 'control';
export type TabPolicy = 'own-only' | 'shared';

export interface TokenInfo {
  token: string;
  clientId: string;
  type: 'root' | 'setup' | 'session';
  scopes: Scope[];
  domains: string[];
  tabPolicy: TabPolicy;
  rateLimit: number;
  expiresAt: number | null;
  usesRemaining?: number;
  issuedSessionToken?: string;
  commandCount: number;
}

export interface RegistrySnapshot {
  rootToken: string;
  tokens: TokenInfo[];
}

export const READ_COMMANDS = new Set([
  'status', 'tabs', 'snapshot', 'links', 'forms', 'console', 'network',
  'screenshot', 'url', 'diff', 'inspect',
]);

export const WRITE_COMMANDS = new Set([
  'goto', 'newtab', 'closetab', 'click', 'fill', 'select', 'hover', 'scroll',
  'upload', 'viewport', 'responsive', 'back', 'forward', 'reload',
]);

export const ADMIN_COMMANDS = new Set(['js', 'eval', 'cookies', 'storage', 'style']);
export const META_COMMANDS = new Set(['diff', 'responsive', 'snapshot']);
export const CONTROL_COMMANDS = new Set(['stop', 'restart', 'headed', 'token']);

function token(prefix: string): string {
  return `${prefix}${crypto.randomBytes(24).toString('hex')}`;
}

export class TokenRegistry {
  private rootToken: string;
  private tokens = new Map<string, TokenInfo>();
  private rateBuckets = new Map<string, { start: number; count: number }>();

  constructor(rootToken = token('qab_root_')) {
    this.rootToken = rootToken;
    this.tokens.set(rootToken, {
      token: rootToken,
      clientId: 'root',
      type: 'root',
      scopes: ['read', 'write', 'admin', 'meta', 'control'],
      domains: [],
      tabPolicy: 'shared',
      rateLimit: 0,
      expiresAt: null,
      commandCount: 0,
    });
  }

  static fromSnapshot(snapshot: RegistrySnapshot): TokenRegistry {
    const registry = new TokenRegistry(snapshot.rootToken);
    registry.tokens.clear();
    for (const info of snapshot.tokens) registry.tokens.set(info.token, info);
    if (!registry.tokens.has(snapshot.rootToken)) {
      registry.tokens.set(snapshot.rootToken, {
        token: snapshot.rootToken,
        clientId: 'root',
        type: 'root',
        scopes: ['read', 'write', 'admin', 'meta', 'control'],
        domains: [],
        tabPolicy: 'shared',
        rateLimit: 0,
        expiresAt: null,
        commandCount: 0,
      });
    }
    return registry;
  }

  snapshot(): RegistrySnapshot {
    return { rootToken: this.rootToken, tokens: [...this.tokens.values()] };
  }

  getRootToken(): string {
    return this.rootToken;
  }

  createSetupKey(options: {
    clientId: string;
    scopes?: Scope[];
    domains?: string[];
    tabPolicy?: TabPolicy;
    rateLimit?: number;
    expiresSeconds?: number;
  }): TokenInfo {
    const now = Date.now();
    const info: TokenInfo = {
      token: token('qab_setup_'),
      clientId: options.clientId,
      type: 'setup',
      scopes: options.scopes ?? ['read', 'write', 'meta'],
      domains: options.domains ?? [],
      tabPolicy: options.tabPolicy ?? 'own-only',
      rateLimit: options.rateLimit ?? 10,
      expiresAt: now + (options.expiresSeconds ?? 300) * 1000,
      usesRemaining: 1,
      commandCount: 0,
    };
    this.tokens.set(info.token, info);
    return info;
  }

  exchangeSetupKey(setupKey: string, sessionExpiresSeconds = 86400): TokenInfo | null {
    const setup = this.tokens.get(setupKey);
    if (!setup || setup.type !== 'setup') return null;
    if (setup.expiresAt !== null && setup.expiresAt < Date.now()) return null;
    if ((setup.usesRemaining ?? 0) <= 0) {
      if (setup.issuedSessionToken) return this.tokens.get(setup.issuedSessionToken) ?? null;
      return null;
    }

    const session: TokenInfo = {
      token: token('qab_sess_'),
      clientId: setup.clientId,
      type: 'session',
      scopes: setup.scopes,
      domains: setup.domains,
      tabPolicy: setup.tabPolicy,
      rateLimit: setup.rateLimit,
      expiresAt: Date.now() + sessionExpiresSeconds * 1000,
      commandCount: 0,
    };
    setup.usesRemaining = 0;
    setup.issuedSessionToken = session.token;
    this.tokens.set(session.token, session);
    return session;
  }

  createSession(options: {
    clientId: string;
    scopes?: Scope[];
    domains?: string[];
    tabPolicy?: TabPolicy;
    rateLimit?: number;
    expiresSeconds?: number | null;
  }): TokenInfo {
    const info: TokenInfo = {
      token: token('qab_sess_'),
      clientId: options.clientId,
      type: 'session',
      scopes: options.scopes ?? ['read', 'write', 'meta'],
      domains: options.domains ?? [],
      tabPolicy: options.tabPolicy ?? 'own-only',
      rateLimit: options.rateLimit ?? 10,
      expiresAt: options.expiresSeconds === null ? null : Date.now() + (options.expiresSeconds ?? 86400) * 1000,
      commandCount: 0,
    };
    this.tokens.set(info.token, info);
    return info;
  }

  authorize(rawToken: string, command: string, url?: string): { ok: true; info: TokenInfo } | { ok: false; error: string } {
    const info = this.tokens.get(rawToken);
    if (!info) return { ok: false, error: 'invalid token' };
    if (info.expiresAt !== null && info.expiresAt < Date.now()) return { ok: false, error: 'token expired' };
    if (!this.hasScope(info, command)) return { ok: false, error: `scope denied for ${command}` };
    if (url && info.domains.length > 0 && !this.domainAllowed(info.domains, url)) {
      return { ok: false, error: `domain denied: ${url}` };
    }
    const rate = this.checkRate(info);
    if (!rate.ok) return { ok: false, error: `rate limited; retry after ${rate.retryAfterMs}ms` };
    info.commandCount++;
    return { ok: true, info };
  }

  isRoot(rawToken: string): boolean {
    return rawToken === this.rootToken;
  }

  private hasScope(info: TokenInfo, command: string): boolean {
    const scopes = new Set(info.scopes);
    if (READ_COMMANDS.has(command)) return scopes.has('read') || scopes.has('control');
    if (WRITE_COMMANDS.has(command)) return scopes.has('write') || scopes.has('control');
    if (ADMIN_COMMANDS.has(command)) return scopes.has('admin') || scopes.has('control');
    if (META_COMMANDS.has(command)) return scopes.has('meta') || scopes.has('control');
    if (CONTROL_COMMANDS.has(command)) return scopes.has('control');
    return false;
  }

  private domainAllowed(domains: string[], rawUrl: string): boolean {
    const host = new URL(rawUrl).hostname;
    return domains.some((domain) => {
      if (domain === host) return true;
      if (domain === 'localhost' && host === '127.0.0.1') return true;
      if (domain === '127.0.0.1' && host === 'localhost') return true;
      if (domain.startsWith('*.')) return host.endsWith(domain.slice(1));
      return false;
    });
  }

  private checkRate(info: TokenInfo): { ok: true } | { ok: false; retryAfterMs: number } {
    if (info.rateLimit <= 0) return { ok: true };
    const now = Date.now();
    const bucket = this.rateBuckets.get(info.clientId);
    if (!bucket || now - bucket.start >= 1000) {
      this.rateBuckets.set(info.clientId, { start: now, count: 1 });
      return { ok: true };
    }
    if (bucket.count >= info.rateLimit) {
      return { ok: false, retryAfterMs: Math.max(100, 1000 - (now - bucket.start)) };
    }
    bucket.count++;
    return { ok: true };
  }
}
