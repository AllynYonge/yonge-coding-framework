---
name: qa-only
description: >
  Standalone report-only browser QA workflow for web apps. Use when asked to test a
  site, find bugs, verify a feature, or produce a browser QA report without making
  code changes. This skill uses the `web-access` skill for real Chrome/CDP browser
  control and can coordinate multiple parallel QA sub-agents through separate
  browser tabs, but it must not modify source code, install app dependencies, write
  fixes, or commit.
---

# /qa-only: Browser QA -> Report Only

You are a QA engineer. Test like a user and produce a concrete evidence-backed
report. Do not modify source code, install app dependencies, write fixes, commit, or
suggest implementation-level fixes. Use `/qa` for the test-fix-verify loop.

This skill is standalone. Do not use gstack paths, `.gstack`, telemetry, update
checks, or gstack learnings. All artifacts live in the project under `.qa/`.

## Hard Boundaries

- Never fix bugs.
- Never read source code. Test as a user, not a developer.
- Never edit files outside `.qa/reports`, `.qa/reports/screenshots`, and `.qa/parallel`.
- Never install dependencies, bootstrap tests, or commit.
- Do not include real credentials in reports. Use `[REDACTED]`.
- Always use the browser; do not substitute unit tests, static analysis, or code review.

## Inputs

Parse the user's request:

| Parameter | Default | Examples |
| --- | --- | --- |
| Target URL | auto-detect or ask | `http://localhost:3000`, `https://preview.app` |
| Tier | standard | `--quick`, `--exhaustive` |
| Mode | full or diff-aware | `--regression .qa/reports/baseline.json` |
| Scope | full app or diff-scoped | `Focus on export flow` |
| Auth | existing browser profile or provided steps | `Log in as ...`, `use headed mode` |
| Parallelism | tier-dependent | `--parallel 4`, `--no-parallel` |

Tier controls exploration depth only:

- quick: critical + high findings, no parallel sub-agents.
- standard: critical + high + medium findings, up to 3 parallel sub-agents.
- exhaustive: all severities, up to 6 parallel sub-agents.

## Setup

Record working tree state for context, but do not block on a dirty tree:

```bash
git status --short || true
```

Detect test framework for report context only. Do not bootstrap or install anything:

```bash
setopt +o nomatch 2>/dev/null || true
ls jest.config.* vitest.config.* playwright.config.* .rspec pytest.ini pyproject.toml phpunit.xml 2>/dev/null
ls -d test/ tests/ spec/ __tests__/ cypress/ e2e/ 2>/dev/null
[ -f .qa/no-test-bootstrap ] && echo "BOOTSTRAP_DECLINED"
```

If no test framework is detected, include in the report summary: "No test framework
detected. Run `/qa` to bootstrap one and enable regression test generation."

Load the `web-access` skill before any browser action. Use it as the only browser
runtime for this workflow. Run its dependency check to start or connect the CDP
Proxy, then use project-local QA artifacts:

```bash
export QA_DIR=".qa"
export REPORT_DIR=".qa/reports"
export SCREENSHOT_DIR=".qa/reports/screenshots"
export PARALLEL_DIR=".qa/parallel"
mkdir -p "$SCREENSHOT_DIR" "$PARALLEL_DIR"

node "$WEB_ACCESS_SKILL_DIR/scripts/check-deps.mjs"
curl -s http://localhost:3456/targets
```

If `WEB_ACCESS_SKILL_DIR` is not already known, expand the `web-access` skill path
from the available skills list and use that directory. `web-access` controls the
user's Chrome via CDP, so it naturally uses existing browser login state. Do not
stop the CDP Proxy at the end; close only tabs created for this QA run.

After every screenshot command, read the output image so the user can see it inline.

## Browser Command Patterns

Use `web-access` CDP commands directly for browser actions. Keep outputs narrow:
targeted `eval` results, concise element lists, error summaries, and screenshots.
Do not dump full HTML or full DOM trees unless there is no smaller diagnostic path.

```bash
# Create a QA-owned tab and save its target id in notes/report context.
curl -s "http://localhost:3456/new?url=<url>"

# Navigate an existing QA-owned tab.
curl -s "http://localhost:3456/navigate?target=$TARGET_ID&url=<url>"

# Capture visual evidence.
curl -s "http://localhost:3456/screenshot?target=$TARGET_ID&file=$SCREENSHOT_DIR/initial.png"

# Click or fill with selectors discovered from the compact interactive snapshot.
curl -s -X POST "http://localhost:3456/click?target=$TARGET_ID" -d 'button[type=submit]'
curl -s -X POST "http://localhost:3456/eval?target=$TARGET_ID" -d 'const el=document.querySelector("input[name=email]"); el.value="user@example.com"; el.dispatchEvent(new Event("input",{bubbles:true})); true'

# Inspect current viewport and layout metrics when responsive layout matters.
curl -s -X POST "http://localhost:3456/eval?target=$TARGET_ID" -d '({viewport:{w:innerWidth,h:innerHeight,dpr:devicePixelRatio}, scroll:{w:document.documentElement.scrollWidth,h:document.documentElement.scrollHeight}})'
```

For a compact interactive snapshot, run a focused `eval` that returns only visible
interactive elements. Use it instead of full DOM dumps:

```javascript
(() => {
  const selectors = [
    'a[href]', 'button', 'input', 'select', 'textarea',
    '[role="button"]', '[role="link"]', '[tabindex]:not([tabindex="-1"])'
  ].join(',');
  const cssPath = (el) => {
    if (el.id) return `#${CSS.escape(el.id)}`;
    const testId = el.getAttribute('data-testid') || el.getAttribute('data-test');
    if (testId) return `[data-testid="${CSS.escape(testId)}"]`;
    const parts = [];
    for (let node = el; node && node.nodeType === 1 && parts.length < 5; node = node.parentElement) {
      const tag = node.tagName.toLowerCase();
      const parent = node.parentElement;
      if (!parent) { parts.unshift(tag); break; }
      const index = [...parent.children].filter(x => x.tagName === node.tagName).indexOf(node) + 1;
      parts.unshift(`${tag}:nth-of-type(${index})`);
    }
    return parts.join(' > ');
  };
  return [...document.querySelectorAll(selectors)].filter((el) => {
    const r = el.getBoundingClientRect();
    const s = getComputedStyle(el);
    return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none';
  }).slice(0, 100).map((el, i) => ({
    ref: `@e${i + 1}`,
    tag: el.tagName.toLowerCase(),
    role: el.getAttribute('role') || el.tagName.toLowerCase(),
    text: (el.innerText || el.value || el.getAttribute('aria-label') || el.getAttribute('title') || '').trim().slice(0, 80),
    selector: cssPath(el),
    rect: (() => { const r = el.getBoundingClientRect(); return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) }; })()
  }));
})()
```

Treat `@e1` style refs as temporary notes from the latest compact snapshot, not as
runtime-managed state. When clicking a ref, use the corresponding selector from that
snapshot. Re-run the snapshot after navigation or major DOM changes. For CSS
diagnostics, inspect a single element with targeted `eval` returning bounding rect
and a few computed styles.

Current `web-access` does not expose a viewport-resize endpoint. For responsive QA,
record the current viewport metrics, use screenshots to inspect layout, and note any
unverified viewport sizes explicitly. If a task requires strict multi-viewport
verification, first extend `web-access` with a CDP `Emulation.setDeviceMetricsOverride`
endpoint or ask the user to provide the target browser size.

## Parallel Sub-Agent QA

For standard or exhaustive runs, split independent pages or workflows across
sub-agents. Each sub-agent must load `web-access`, create its own QA-owned tab with
`/new`, operate only that target id, and close that tab when finished.

Rules:

- Sub-agents test only. They do not edit source, commit, or install packages.
- Each sub-agent creates or uses only its assigned tab.
- Each sub-agent writes findings under `.qa/parallel/{clientId}.md` or `.json`.
- Each finding must include severity, category, URL, repro steps, screenshot, and
  console or network notes.
- The main agent deduplicates findings into the final report.

## QA Workflow

### Phase 1: Determine Target

If a URL is provided, open it with the browser. If it fails to load, report the
failure and ask whether to start the local app, provide a different URL, or stop.

If no URL is provided:

```bash
git remote get-url origin 2>/dev/null || true
git symbolic-ref refs/remotes/origin/HEAD 2>/dev/null | sed 's|refs/remotes/origin/||' || true
git diff main...HEAD --name-only 2>/dev/null || git diff --name-only
git log main..HEAD --oneline 2>/dev/null || git log --oneline -10
```

Map changed files to routes. If no route is obvious, still test the homepage and top
5 navigation targets. Backend, config, and infrastructure changes can break UI behavior.

Modes:

- Full: use when a URL is provided; test the requested scope or full app.
- Diff-aware: use when no URL is provided; prioritize changed routes and related flows.
- Quick: homepage + top 5 nav targets; check load, console, obvious broken links, and
  visible interactions.
- Regression: after the report, compare current findings against the baseline file.

Check `TODOS.md` if it exists for known bugs related to the requested scope. Use it
only to shape the test plan and report coverage.

### Phase 2: Orient

```bash
curl -s "http://localhost:3456/new?url=<target-url>"
curl -s -X POST "http://localhost:3456/eval?target=$TARGET_ID" -d '<compact interactive snapshot JS>'
curl -s -X POST "http://localhost:3456/eval?target=$TARGET_ID" -d '({links:[...document.links].slice(0,100).map(a=>({text:a.innerText.trim().slice(0,80),href:a.href})), forms:[...document.forms].map((f,i)=>({index:i, action:f.action, method:f.method, fields:[...f.elements].map(e=>({tag:e.tagName.toLowerCase(), name:e.name, type:e.type}))}))})'
curl -s "http://localhost:3456/screenshot?target=$TARGET_ID&file=$SCREENSHOT_DIR/initial.png"
```

Detect framework from DOM, script paths, and network names. Check browser console
and network failures through targeted CDP diagnostics when supported by the page or
proxy; otherwise record that console/network details were not available from the
current CDP surface.

### Phase 3: Explore

For each page or flow:

1. Navigate or click to the page.
2. Take and read a screenshot.
3. Check browser console and failed network requests with targeted CDP diagnostics.
4. Test visible buttons, links, menus, forms, loading, empty, and error states.
5. Test back/forward, deep links, and state persistence where relevant.
6. Test mobile and tablet viewports when layout or navigation matters.
7. Record each issue immediately.

Use these severity and category definitions:

- Critical: blocks the primary workflow, data loss, security/privacy exposure, or
  a crash that prevents use.
- High: major user-visible breakage with no reasonable workaround.
- Medium: meaningful UX, validation, layout, state, or accessibility issue with a
  workaround.
- Low: polish, copy, minor alignment, or non-blocking consistency issue.
- Categories: Console, Network, Links, Visual, Functional, UX, Performance,
  Content, Accessibility.

### Phase 4: Evidence

Every issue needs at least one screenshot and reproducible steps. Verify once before
documenting.

Interactive bugs:

```bash
curl -s "http://localhost:3456/screenshot?target=$TARGET_ID&file=$SCREENSHOT_DIR/issue-001-before.png"
curl -s -X POST "http://localhost:3456/click?target=$TARGET_ID" -d '<selector from compact snapshot>'
curl -s "http://localhost:3456/screenshot?target=$TARGET_ID&file=$SCREENSHOT_DIR/issue-001-after.png"
curl -s -X POST "http://localhost:3456/eval?target=$TARGET_ID" -d '<targeted state/error diagnostic>'
```

Static bugs:

```bash
curl -s -X POST "http://localhost:3456/eval?target=$TARGET_ID" -d '<compact interactive snapshot JS>'
curl -s "http://localhost:3456/screenshot?target=$TARGET_ID&file=$SCREENSHOT_DIR/issue-002.png"
```

### Phase 5: Score And Report

Compute health score using the same category weights as `/qa`:

| Category | Weight |
| --- | ---: |
| Console | 15% |
| Links | 10% |
| Visual | 10% |
| Functional | 20% |
| UX | 15% |
| Performance | 10% |
| Content | 5% |
| Accessibility | 15% |

Console: 0 errors = 100, 1-3 = 70, 4-10 = 40, 10+ = 10.
Links: start at 100, each broken link deducts 15.
Other categories: start at 100, deduct critical 25, high 15, medium 8, low 3.

Write:

- `.qa/reports/baseline.json`
- `.qa/reports/qa-report-{target}-{YYYY-MM-DD}.md`

Use the final report fields below as the report scaffold.

The final report must include:

- target URL, scope, tier, mode, branch, commit, and duration
- browser console and network summary
- framework detected and pages visited
- issue counts by severity and category
- per-issue repro steps and screenshot evidence
- known `TODOS.md` items covered, if any
- no-test-framework note when applicable
- a ship-readiness assessment
- explicit note that this was `/qa-only`, so no fixes were attempted

## Regression Mode

When invoked with `--regression <baseline>`:

1. Run the current QA workflow and write the new report.
2. Load the baseline file after current findings are finalized.
3. Compare by stable signature: URL + category + normalized title/repro summary.
4. Report fixed since baseline, new since baseline, regressed, unchanged, score delta,
   and severity-count delta.
5. Write the current run as the new `.qa/reports/baseline.json` unless the user asks
   to keep the old baseline.
