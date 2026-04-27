import { chromium, type Browser, type BrowserContext, type Page, type ConsoleMessage, type Request, type Response } from 'playwright';

export interface SnapshotEntry {
  ref: string;
  selector: string;
  role: string;
  name: string;
  visible: boolean;
}

export interface TabInfo {
  id: number;
  owner: string;
  url: string;
  title: string;
  active: boolean;
}

interface ConsoleEntry {
  type: string;
  text: string;
  location: unknown;
  ts: string;
}

interface NetworkEntry {
  url: string;
  method: string;
  status?: number;
  failure?: string;
  ts: string;
}

export interface ActionOptions {
  fallbackCdp?: boolean;
}

export interface ActionResult {
  ok: true;
  strategy: 'playwright' | 'cdp-fallback';
}

export class BrowserManager {
  private browser: Browser | null = null;
  private context: BrowserContext | null = null;
  private pages = new Map<number, Page>();
  private owners = new Map<number, string>();
  private refs = new Map<string, SnapshotEntry>();
  private consoleEntries = new Map<number, ConsoleEntry[]>();
  private networkEntries = new Map<number, NetworkEntry[]>();
  private activeTab = 0;
  private nextTab = 1;
  private lastSnapshot = '';
  private headed = false;
  private stateDir: string;

  constructor(stateDir: string) {
    this.stateDir = stateDir;
  }

  async launch(headed = false): Promise<void> {
    if (this.context) return;
    this.headed = headed;
    if (headed) {
      this.context = await chromium.launchPersistentContext(`${this.stateDir}/profile`, {
        headless: false,
        viewport: null,
      });
      this.browser = this.context.browser();
      const page = this.context.pages()[0] ?? await this.context.newPage();
      this.adoptPage(page, 'root');
    } else {
      this.browser = await chromium.launch({ headless: true });
      this.context = await this.browser.newContext({ viewport: { width: 1280, height: 720 } });
      await this.newTab('root');
    }
  }

  async relaunchHeaded(): Promise<void> {
    await this.close();
    await this.launch(true);
  }

  async close(): Promise<void> {
    if (this.context) await this.context.close().catch(() => undefined);
    else if (this.browser) await this.browser.close().catch(() => undefined);
    this.context = null;
    this.browser = null;
    this.pages.clear();
    this.owners.clear();
    this.consoleEntries.clear();
    this.networkEntries.clear();
    this.activeTab = 0;
    this.nextTab = 1;
  }

  mode(): string {
    return this.headed ? 'headed' : 'headless';
  }

  async newTab(owner: string, url = 'about:blank'): Promise<number> {
    if (!this.context) throw new Error('browser not launched');
    const page = await this.context.newPage();
    const id = this.adoptPage(page, owner);
    if (url !== 'about:blank') await page.goto(url, { waitUntil: 'domcontentloaded' });
    return id;
  }

  async goto(owner: string, url: string): Promise<void> {
    const page = this.pageFor(owner);
    await page.goto(url, { waitUntil: 'domcontentloaded' });
  }

  async closeTab(owner: string, id: number): Promise<void> {
    const page = this.pageFor(owner, id);
    await page.close();
    this.pages.delete(id);
    this.owners.delete(id);
    if (this.activeTab === id) this.activeTab = [...this.pages.keys()][0] ?? 0;
  }

  async tabs(): Promise<TabInfo[]> {
    const out: TabInfo[] = [];
    for (const [id, page] of this.pages) {
      out.push({
        id,
        owner: this.owners.get(id) ?? 'root',
        url: page.url(),
        title: await page.title().catch(() => ''),
        active: id === this.activeTab,
      });
    }
    return out;
  }

  async screenshot(owner: string, path: string): Promise<void> {
    await this.pageFor(owner).screenshot({ path, fullPage: true });
  }

  async snapshot(owner: string, interactive = false): Promise<string> {
    const page = this.pageFor(owner);
    const data = await page.evaluate(() => {
      function visible(el: Element): boolean {
        const style = window.getComputedStyle(el);
        const rect = el.getBoundingClientRect();
        return style.visibility !== 'hidden' && style.display !== 'none' && rect.width > 0 && rect.height > 0;
      }
      function cssPath(el: Element): string {
        if (el.id) return `#${CSS.escape(el.id)}`;
        const parts: string[] = [];
        let cur: Element | null = el;
        while (cur && cur.nodeType === Node.ELEMENT_NODE && parts.length < 5) {
          let part = cur.tagName.toLowerCase();
          const parent: Element | null = cur.parentElement;
          if (parent) {
            const currentTag = cur.tagName;
            const same = [...parent.children].filter(c => c.tagName === currentTag);
            if (same.length > 1) part += `:nth-of-type(${same.indexOf(cur) + 1})`;
          }
          parts.unshift(part);
          cur = parent;
        }
        return parts.join(' > ');
      }
      const candidates = [...document.querySelectorAll('a,button,input,select,textarea,[role=button],[tabindex],summary')];
      const entries = candidates.slice(0, 300).map((el, i) => ({
        ref: `@e${i + 1}`,
        selector: cssPath(el),
        role: el.getAttribute('role') || el.tagName.toLowerCase(),
        name: ((el.getAttribute('aria-label') || el.getAttribute('placeholder') || (el as HTMLInputElement).value || el.textContent || '') as string).trim().replace(/\s+/g, ' ').slice(0, 120),
        visible: visible(el),
      }));
      const headings = [...document.querySelectorAll('h1,h2,h3')].slice(0, 30).map(h => `${h.tagName.toLowerCase()} ${(h.textContent || '').trim()}`);
      const text = (document.body?.innerText || '').replace(/\s+/g, ' ').slice(0, 2000);
      return { url: location.href, title: document.title, headings, entries, text };
    });

    this.refs.clear();
    for (const entry of data.entries as SnapshotEntry[]) this.refs.set(entry.ref, entry);

    const lines = [`URL: ${data.url}`, `TITLE: ${data.title}`];
    for (const h of data.headings as string[]) lines.push(`HEADING: ${h}`);
    if (interactive) {
      for (const entry of data.entries as SnapshotEntry[]) {
        lines.push(`${entry.ref} [${entry.role}] "${entry.name}" selector=${entry.selector} visible=${entry.visible}`);
      }
    }
    lines.push(`TEXT: ${data.text}`);
    const current = lines.join('\n');
    this.lastSnapshot = current;
    return current;
  }

  async diff(owner: string): Promise<string> {
    const before = this.lastSnapshot;
    const after = await this.snapshot(owner, true);
    if (!before) return after;
    const oldLines = new Set(before.split('\n'));
    const newLines = new Set(after.split('\n'));
    const added = [...newLines].filter(l => !oldLines.has(l)).map(l => `+ ${l}`);
    const removed = [...oldLines].filter(l => !newLines.has(l)).map(l => `- ${l}`);
    return [...removed, ...added].join('\n') || '(no snapshot changes)';
  }

  async click(owner: string, refOrSelector: string, options: ActionOptions = {}): Promise<ActionResult> {
    const page = this.pageFor(owner);
    const selector = this.resolve(refOrSelector);
    return this.runWithFallback(
      page,
      'click',
      options,
      async () => {
        await page.locator(selector).first().click();
      },
      async () => {
        await this.cdpClick(page, selector);
      },
    );
  }

  async fill(owner: string, refOrSelector: string, value: string, options: ActionOptions = {}): Promise<ActionResult> {
    const page = this.pageFor(owner);
    const selector = this.resolve(refOrSelector);
    return this.runWithFallback(
      page,
      'fill',
      options,
      async () => {
        await page.locator(selector).first().fill(value);
      },
      async () => {
        await this.cdpFill(page, selector, value);
      },
    );
  }

  async hover(owner: string, refOrSelector: string): Promise<void> {
    await this.pageFor(owner).locator(this.resolve(refOrSelector)).first().hover();
  }

  async select(owner: string, refOrSelector: string, value: string): Promise<void> {
    await this.pageFor(owner).locator(this.resolve(refOrSelector)).first().selectOption(value);
  }

  async scroll(owner: string, y: number, options: ActionOptions = {}): Promise<ActionResult> {
    const page = this.pageFor(owner);
    return this.runWithFallback(
      page,
      'scroll',
      options,
      async () => {
        await page.evaluate((amount) => window.scrollBy(0, amount), y);
      },
      async () => {
        await this.cdpScroll(page, y);
      },
    );
  }

  async viewport(owner: string, width: number, height: number): Promise<void> {
    await this.pageFor(owner).setViewportSize({ width, height });
  }

  async links(owner: string): Promise<string> {
    const links = await this.pageFor(owner).evaluate(() => [...document.links].map(a => ({ text: a.textContent?.trim().slice(0, 80), href: a.href })));
    return JSON.stringify(links, null, 2);
  }

  async forms(owner: string): Promise<string> {
    const forms = await this.pageFor(owner).evaluate(() => [...document.forms].map((form, i) => ({
      index: i,
      action: form.action,
      method: form.method,
      fields: [...form.querySelectorAll('input,select,textarea,button')].map((el: Element) => ({
        tag: el.tagName.toLowerCase(),
        type: el.getAttribute('type'),
        name: el.getAttribute('name'),
        placeholder: el.getAttribute('placeholder'),
        label: el.getAttribute('aria-label') || el.textContent?.trim().slice(0, 80),
      })),
    })));
    return JSON.stringify(forms, null, 2);
  }

  console(owner: string, errorsOnly: boolean): string {
    const entries = this.consoleEntries.get(this.activeTab) ?? [];
    const filtered = errorsOnly ? entries.filter(e => ['error', 'warning'].includes(e.type)) : entries;
    return JSON.stringify(filtered, null, 2);
  }

  network(owner: string, errorsOnly: boolean): string {
    const entries = this.networkEntries.get(this.activeTab) ?? [];
    const filtered = errorsOnly ? entries.filter(e => e.failure || (e.status && e.status >= 400)) : entries;
    return JSON.stringify(filtered, null, 2);
  }

  async js(owner: string, expression: string): Promise<string> {
    const result = await this.pageFor(owner).evaluate(`(${expression})`);
    return typeof result === 'string' ? result : JSON.stringify(result, null, 2);
  }

  async inspect(owner: string, refOrSelector: string): Promise<string> {
    const page = this.pageFor(owner);
    const selector = this.resolve(refOrSelector);
    return this.withCDPSession(page, async (session) => {
      await session.send('CSS.enable');
      const { nodeId } = await this.resolveNode(session, selector);
      const matched = await session.send('CSS.getMatchedStylesForNode', { nodeId });
      const box = await session.send('DOM.getBoxModel', { nodeId }).catch((err: Error) => ({ error: err.message }));
      return JSON.stringify({ selector, box, matchedRules: matched.matchedCSSRules?.length ?? 0 }, null, 2);
    });
  }

  private async runWithFallback(
    page: Page,
    action: string,
    options: ActionOptions,
    primary: () => Promise<void>,
    fallback: () => Promise<void>,
  ): Promise<ActionResult> {
    try {
      await primary();
      return { ok: true, strategy: 'playwright' };
    } catch (playwrightError) {
      if (!options.fallbackCdp) throw playwrightError;
      try {
        await fallback();
        return { ok: true, strategy: 'cdp-fallback' };
      } catch (cdpError) {
        throw new Error(
          `${action} failed via Playwright (${this.errorMessage(playwrightError)}) and CDP fallback (${this.errorMessage(cdpError)})`,
        );
      }
    }
  }

  private async cdpClick(page: Page, selector: string): Promise<void> {
    await this.withCDPSession(page, async (session) => {
      const { nodeId } = await this.resolveNode(session, selector);
      await session.send('DOM.scrollIntoViewIfNeeded', { nodeId }).catch(() => undefined);
      const box = await session.send('DOM.getBoxModel', { nodeId });
      const quad: number[] = box.model?.content ?? box.model?.border;
      if (!quad || quad.length < 8) throw new Error(`No clickable box for ${selector}`);
      const x = (quad[0] + quad[2] + quad[4] + quad[6]) / 4;
      const y = (quad[1] + quad[3] + quad[5] + quad[7]) / 4;
      await session.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: 'none' });
      await session.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
      await session.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
    });
  }

  private async cdpFill(page: Page, selector: string, value: string): Promise<void> {
    await this.withCDPSession(page, async (session) => {
      const { nodeId, objectId } = await this.resolveNode(session, selector);
      if (!objectId) throw new Error(`Could not resolve runtime object for ${selector}`);
      await session.send('DOM.focus', { nodeId }).catch(() => undefined);
      await session.send('Runtime.callFunctionOn', {
        objectId,
        functionDeclaration: `function(nextValue) {
          const el = this;
          if (!el) return null;
          if ('value' in el) {
            el.value = nextValue;
          } else {
            el.textContent = nextValue;
          }
          el.dispatchEvent(new Event('input', { bubbles: true }));
          el.dispatchEvent(new Event('change', { bubbles: true }));
          return 'value' in el ? el.value : el.textContent;
        }`,
        arguments: [{ value }],
        awaitPromise: true,
        returnByValue: true,
      });
    });
  }

  private async cdpScroll(page: Page, y: number): Promise<void> {
    await this.withCDPSession(page, async (session) => {
      await session.send('Runtime.evaluate', {
        expression: `window.scrollBy(0, ${JSON.stringify(y)})`,
        awaitPromise: true,
      });
    });
  }

  private async withCDPSession<T>(page: Page, run: (session: any) => Promise<T>): Promise<T> {
    const session = await page.context().newCDPSession(page);
    try {
      await session.send('DOM.enable');
      await session.send('Runtime.enable');
      return await run(session);
    } finally {
      await session.detach().catch(() => undefined);
    }
  }

  private async resolveNode(session: any, selector: string): Promise<{ nodeId: number; objectId?: string }> {
    const { root } = await session.send('DOM.getDocument', { depth: 0 });
    const { nodeId } = await session.send('DOM.querySelector', { nodeId: root.nodeId, selector });
    if (!nodeId) throw new Error(`Element not found: ${selector}`);
    const resolved = await session.send('DOM.resolveNode', { nodeId }).catch(() => undefined);
    return { nodeId, objectId: resolved?.object?.objectId };
  }

  private errorMessage(error: unknown): string {
    return error instanceof Error ? error.message : String(error);
  }

  private adoptPage(page: Page, owner: string): number {
    const id = this.nextTab++;
    this.pages.set(id, page);
    this.owners.set(id, owner);
    this.activeTab = id;
    this.consoleEntries.set(id, []);
    this.networkEntries.set(id, []);
    page.on('console', (msg: ConsoleMessage) => {
      const list = this.consoleEntries.get(id) ?? [];
      list.push({ type: msg.type(), text: msg.text(), location: msg.location(), ts: new Date().toISOString() });
      this.consoleEntries.set(id, list.slice(-200));
    });
    page.on('request', (req: Request) => {
      const list = this.networkEntries.get(id) ?? [];
      list.push({ url: req.url(), method: req.method(), ts: new Date().toISOString() });
      this.networkEntries.set(id, list.slice(-500));
    });
    page.on('response', (res: Response) => {
      const list = this.networkEntries.get(id) ?? [];
      list.push({ url: res.url(), method: res.request().method(), status: res.status(), ts: new Date().toISOString() });
      this.networkEntries.set(id, list.slice(-500));
    });
    page.on('requestfailed', (req: Request) => {
      const list = this.networkEntries.get(id) ?? [];
      list.push({ url: req.url(), method: req.method(), failure: req.failure()?.errorText, ts: new Date().toISOString() });
      this.networkEntries.set(id, list.slice(-500));
    });
    return id;
  }

  private pageFor(owner: string, id = this.activeTab): Page {
    const page = this.pages.get(id);
    if (!page) throw new Error(`No tab ${id}`);
    const pageOwner = this.owners.get(id);
    if (owner !== 'root' && pageOwner !== owner) throw new Error(`Tab ${id} is owned by ${pageOwner}`);
    this.activeTab = id;
    return page;
  }

  private resolve(refOrSelector: string): string {
    return this.refs.get(refOrSelector)?.selector ?? refOrSelector;
  }
}
