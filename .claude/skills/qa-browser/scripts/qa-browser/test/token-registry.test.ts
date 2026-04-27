import { describe, expect, test } from 'vitest';
import { TokenRegistry } from '../src/token-registry';

describe('TokenRegistry', () => {
  test('exchanges setup key for session once idempotently', () => {
    const registry = new TokenRegistry('root');
    const setup = registry.createSetupKey({ clientId: 'worker-1' });
    const first = registry.exchangeSetupKey(setup.token);
    const second = registry.exchangeSetupKey(setup.token);
    expect(first?.token).toBeTruthy();
    expect(second?.token).toBe(first?.token);
  });

  test('denies admin command without admin scope', () => {
    const registry = new TokenRegistry('root');
    const session = registry.createSession({ clientId: 'worker-1', scopes: ['read', 'write', 'meta'] });
    expect(registry.authorize(session.token, 'js')).toMatchObject({ ok: false });
  });

  test('allows same localhost domain aliases', () => {
    const registry = new TokenRegistry('root');
    const session = registry.createSession({ clientId: 'worker-1', domains: ['localhost'] });
    expect(registry.authorize(session.token, 'goto', 'http://127.0.0.1:3000')).toMatchObject({ ok: true });
  });

  test('denies disallowed domain', () => {
    const registry = new TokenRegistry('root');
    const session = registry.createSession({ clientId: 'worker-1', domains: ['example.com'] });
    expect(registry.authorize(session.token, 'goto', 'http://evil.test')).toMatchObject({ ok: false });
  });
});
