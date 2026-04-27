import { describe, expect, test, vi } from 'vitest';
import { BrowserManager } from '../src/browser-manager';

describe('BrowserManager CDP fallback', () => {
  test('falls back to CDP click when Playwright click fails', async () => {
    const click = vi.fn(async () => {
      throw new Error('playwright click failed');
    });
    const send = vi.fn(async (method: string) => {
      if (method === 'DOM.getDocument') return { root: { nodeId: 1 } };
      if (method === 'DOM.querySelector') return { nodeId: 11 };
      if (method === 'DOM.resolveNode') return { object: { objectId: 'obj-1' } };
      if (method === 'DOM.getBoxModel') {
        return { model: { content: [10, 10, 30, 10, 30, 30, 10, 30] } };
      }
      return {};
    });
    const detach = vi.fn(async () => undefined);
    const page = {
      locator: () => ({ first: () => ({ click }) }),
      context: () => ({ newCDPSession: async () => ({ send, detach }) }),
    };

    const manager = new BrowserManager('/tmp/qa-browser-test');
    (manager as any).pageFor = () => page;
    (manager as any).resolve = () => '#target';

    const result = await manager.click('root', '@e1', { fallbackCdp: true });
    expect(result).toEqual({ ok: true, strategy: 'cdp-fallback' });
    expect(send).toHaveBeenCalledWith('Input.dispatchMouseEvent', expect.objectContaining({ type: 'mousePressed' }));
    expect(detach).toHaveBeenCalled();
  });

  test('falls back to CDP fill when Playwright fill fails', async () => {
    const fill = vi.fn(async () => {
      throw new Error('playwright fill failed');
    });
    const send = vi.fn(async (method: string) => {
      if (method === 'DOM.getDocument') return { root: { nodeId: 1 } };
      if (method === 'DOM.querySelector') return { nodeId: 21 };
      if (method === 'DOM.resolveNode') return { object: { objectId: 'obj-2' } };
      return {};
    });
    const page = {
      locator: () => ({ first: () => ({ fill }) }),
      context: () => ({ newCDPSession: async () => ({ send, detach: async () => undefined }) }),
    };

    const manager = new BrowserManager('/tmp/qa-browser-test');
    (manager as any).pageFor = () => page;
    (manager as any).resolve = () => '#input';

    const result = await manager.fill('root', '@e2', 'fallback value', { fallbackCdp: true });
    expect(result).toEqual({ ok: true, strategy: 'cdp-fallback' });
    expect(send).toHaveBeenCalledWith(
      'Runtime.callFunctionOn',
      expect.objectContaining({
        objectId: 'obj-2',
        arguments: [{ value: 'fallback value' }],
      }),
    );
  });
});
