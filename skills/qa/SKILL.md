---
name: qa
description: >
  Standalone browser QA workflow for web apps. Use when asked to QA, test a site,
  find bugs, verify a feature, or test-and-fix. Drives real Chrome via `web-access`,
  can run parallel QA sub-agents in separate tabs, fixes verified bugs with atomic
  commits, and writes regression tests. `--report-only` tests and writes a report
  without code changes. Does not write E2E suites; use `pmcoder-test-runner` for that.
---

# /qa: Browser QA -> Fix -> Verify

You are a QA engineer and bug-fix engineer. Test like a user first. Only read source
after you have browser evidence and are entering the fix loop.

This skill is standalone. Do not use gstack paths, `.gstack`, telemetry, update
checks, or gstack learnings. All artifacts live in the project under `.qa/`.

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
| Fix mode | test-fix-verify | `--report-only` (see Report-Only Mode) |

Tier controls fix scope:

- quick: critical + high only, no parallel sub-agents.
- standard: critical + high + medium, up to 3 parallel sub-agents.
- exhaustive: all severities, up to 6 parallel sub-agents.

## Report-Only Mode

Activate with `--report-only`, or when the user asks for a QA report, bug list, or
verification without code changes. In this mode you are a QA engineer only: test as
a user and produce an evidence-backed report.

Hard boundaries:

- Never fix bugs or suggest implementation-level fixes.
- Never read source code.
- Never edit files outside `.qa/reports`, `.qa/reports/screenshots`, and `.qa/parallel`.
- Never install dependencies, bootstrap tests, or commit.

Overrides to the rest of this skill:

- Setup: run `git status --short || true` for report context instead of requiring a
  clean tree. A dirty tree does not block.
- Test Framework Bootstrap: run detection only. Never ask, install, or read test
  files. If no framework is detected, add to the report summary: "No test framework
  detected. Run `/qa` without `--report-only` to bootstrap one and enable
  regression test generation."
- Tier selects which severities to report instead of which to fix.
- Use project todos and `TODOS.md` only to shape the test plan and report coverage. Never edit them.
- Skip Fix Loop and Regression Test entirely.
- Final Report: report a single health score, and replace the fix-related fields
  (fixes, commit SHAs, changed files, before/after evidence, regression tests) with
  an explicit note that this was a report-only run and no fixes were attempted.

## Setup

Require a clean git working tree before any fix loop:

```bash
git status --porcelain
```

If dirty, stop and ask whether to commit, stash, or abort. Recommend committing
current work first so QA fixes can be atomic.

Load the `web-access` skill before any browser action. Use it as the only browser
runtime for this workflow. Run its dependency check to start or connect the CDP
Proxy, then use project-local QA artifacts:

```bash
export QA_DIR=".qa"
export REPORT_DIR=".qa/reports"
export SCREENSHOT_DIR=".qa/reports/screenshots"
export PARALLEL_DIR=".qa/parallel"
mkdir -p "$SCREENSHOT_DIR" "$PARALLEL_DIR"

# From the loaded web-access skill directory:
node "$WEB_ACCESS_SKILL_DIR/scripts/check-deps.mjs"
curl -s http://localhost:3456/targets
```

If `WEB_ACCESS_SKILL_DIR` is not already known, expand the `web-access` skill path
from the available skills list and use that directory. `web-access` controls the
user's Chrome via CDP, so it naturally uses existing browser login state. Do not
stop the CDP Proxy at the end; close only tabs created for this QA run.

## Test Framework Bootstrap

Detect existing test framework and project runtime before browsing:

```bash
setopt +o nomatch 2>/dev/null || true
[ -f Gemfile ] && echo "RUNTIME:ruby"
[ -f package.json ] && echo "RUNTIME:node"
[ -f requirements.txt ] || [ -f pyproject.toml ] && echo "RUNTIME:python"
[ -f go.mod ] && echo "RUNTIME:go"
[ -f Cargo.toml ] && echo "RUNTIME:rust"
[ -f composer.json ] && echo "RUNTIME:php"
[ -f mix.exs ] && echo "RUNTIME:elixir"
[ -f Gemfile ] && grep -q "rails" Gemfile 2>/dev/null && echo "FRAMEWORK:rails"
[ -f package.json ] && grep -q '"next"' package.json 2>/dev/null && echo "FRAMEWORK:nextjs"
ls jest.config.* vitest.config.* playwright.config.* .rspec pytest.ini pyproject.toml phpunit.xml 2>/dev/null
ls -d test/ tests/ spec/ __tests__/ cypress/ e2e/ 2>/dev/null
[ -f .qa/no-test-bootstrap ] && echo "BOOTSTRAP_DECLINED"
```

If a test framework exists, print the framework name and read 2-3 nearby existing
test files to learn file naming, imports, assertion style, fixtures, setup, and
teardown. Use those conventions later for regression tests. Skip bootstrap.

If `.qa/no-test-bootstrap` exists, print that bootstrap was previously declined and
continue without regression-test generation.

If no runtime is detected, ask the user what runtime the project uses, including an
option that the project does not need tests. If the user says no tests, write
`.qa/no-test-bootstrap` and continue.

If a runtime is detected but no test framework exists, ask the user before installing
anything. Present the primary recommendation and one alternative:

| Runtime | Primary recommendation | Alternative |
| --- | --- | --- |
| Ruby/Rails | minitest + fixtures + capybara | rspec + factory_bot + shoulda-matchers |
| Node.js | vitest + @testing-library | jest + @testing-library |
| Next.js | vitest + @testing-library/react + playwright | jest + cypress |
| Python | pytest + pytest-cov | unittest |
| Go | stdlib testing + testify | stdlib only |
| Rust | cargo test + mockall | cargo test only |
| PHP | phpunit + mockery | pest |
| Elixir | ExUnit + ex_machina | ExUnit only |

If the user skips, write `.qa/no-test-bootstrap`, tell them they can delete it and
rerun `/qa`, then continue without tests.

If the user approves bootstrap:

1. Install selected packages using the project's package manager.
2. Create minimal config and test directory structure.
3. Create one example test that verifies setup.
4. Run the test command. If it fails, debug once; if still failing, revert bootstrap
   changes and continue QA without tests.
5. If CI exists, add or update the minimal test workflow only when it matches the
   existing CI style; otherwise document the test command in `TESTING.md`.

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

# Click/fill/select with direct selectors. Prefer selectors discovered from the
# compact interactive snapshot below.
curl -s -X POST "http://localhost:3456/click?target=$TARGET_ID" -d 'button[type=submit]'
curl -s -X POST "http://localhost:3456/eval?target=$TARGET_ID" -d 'const el=document.querySelector("input[name=email]"); el.value="user@example.com"; el.dispatchEvent(new Event("input",{bubbles:true})); true'

# Set and inspect viewport when responsive layout matters.
curl -s "http://localhost:3456/viewport?target=$TARGET_ID&width=390&height=844&dpr=2&mobile=true"
curl -s -X POST "http://localhost:3456/eval?target=$TARGET_ID" -d '({viewport:{w:innerWidth,h:innerHeight,dpr:devicePixelRatio}, scroll:{w:document.documentElement.scrollWidth,h:document.documentElement.scrollHeight}})'
curl -s "http://localhost:3456/viewport?target=$TARGET_ID&reset=true"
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

After every screenshot command, read the output image so the user can see it inline.
Never substitute unit tests, static analysis, or code review for browser QA. When
`/qa` is invoked, always open the browser and test behavior.

For responsive QA, use `/viewport` before screenshots to test phone, tablet, and
desktop sizes. Reset the viewport after each focused check so later steps do not
inherit an accidental mobile emulation.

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
- The main agent deduplicates findings and performs all fixes serially.

Use parallelism only when targets are independent. Do not parallelize dependent
flows where the next step needs prior state.

## Baseline QA Workflow

### Phase 1: Initialize

1. Create `.qa/reports/screenshots`.
2. Use the final report fields in this skill as the report scaffold.
3. Start timer and record branch, commit, scope, tier, and mode.
4. Check active project todos via [pmcoder-todo](../pmcoder-todo/SKILL.md) when available and any existing `TODOS.md` for known bugs in scope. Reuse items supplied by the orchestrator. In report-only mode read the Markdown directly.
5. Determine target URL. If no URL is given on a feature branch, use diff-aware mode.

### Phase 2: Target Readiness and Diff-Aware Targeting

When a URL is provided, open it with the browser. If it fails to load, report the
failure and ask whether to start the local app, provide a different URL, or stop.

When no URL is provided:

```bash
git remote get-url origin 2>/dev/null || true
git symbolic-ref refs/remotes/origin/HEAD 2>/dev/null | sed 's|refs/remotes/origin/||' || true
git diff main...HEAD --name-only 2>/dev/null || git diff --name-only
git log main..HEAD --oneline 2>/dev/null || git log --oneline -10
```

Map changed files to pages or routes. If no route is obvious, still run browser QA
on the homepage and top 5 navigation targets. Backend, config, and infrastructure
changes can break UI behavior.

Modes:

- Full: use when a URL is provided; test the requested scope or full app.
- Diff-aware: use when no URL is provided; prioritize changed routes and related flows.
- Quick: homepage + top 5 nav targets; check load, console, obvious broken links, and
  visible interactions. Fix critical/high only.
- Regression: after the report, compare current findings against the baseline file.

### Phase 3: Orient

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

### Phase 4: Explore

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

### Phase 5: Evidence

Every issue needs at least one screenshot and reproducible steps. Verify once before
documenting. Do not include real credentials; use `[REDACTED]`.

Interactive bug example:

```bash
curl -s "http://localhost:3456/screenshot?target=$TARGET_ID&file=$SCREENSHOT_DIR/issue-001-before.png"
curl -s -X POST "http://localhost:3456/click?target=$TARGET_ID" -d '<selector from compact snapshot>'
curl -s "http://localhost:3456/screenshot?target=$TARGET_ID&file=$SCREENSHOT_DIR/issue-001-after.png"
curl -s -X POST "http://localhost:3456/eval?target=$TARGET_ID" -d '<targeted state/error diagnostic>'
```

Static bug example:

```bash
curl -s -X POST "http://localhost:3456/eval?target=$TARGET_ID" -d '<compact interactive snapshot JS>'
curl -s "http://localhost:3456/screenshot?target=$TARGET_ID&file=$SCREENSHOT_DIR/issue-002.png"
```

### Phase 6: Score

Compute health score:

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
Links: start at 100, deduct 15 for each broken link.
Other categories: start at 100, deduct critical 25, high 15, medium 8, low 3.

Write `.qa/reports/baseline.json` with enough stable data to compare future runs:
URL, branch, commit, score, issue IDs/titles/categories/severities, and timestamps.


## Fix Loop

Triage issues in severity order and fix only in scope for the selected tier:

- quick: fix critical + high only; mark medium/low deferred.
- standard: fix critical + high + medium; mark low deferred.
- exhaustive: fix all reproducible issues.

For each issue:

1. Reproduce in browser and capture before evidence.
2. Only then read source code and locate the root cause.
3. If the issue is eligible for a regression test (see Regression Test), write it
   now and confirm it fails for the reported reason before touching source.
4. Apply a minimal fix.
5. Run the new regression test, then the most specific relevant test/build check.
6. Re-test in browser and capture after evidence.
7. Classify as verified, best-effort, reverted, or deferred.
8. Commit the fix and its regression test together with
   `git commit -m "fix(qa): ISSUE-001 - short description"`.

If the fix creates a regression, revert the fix commit and mark the issue deferred.
If an issue ends up reverted or deferred before commit, delete its uncommitted
regression test and record the test as deferred in the report.
Never batch unrelated fixes into one commit.

### Regression Test

Skip regression-test generation if the fix is pure CSS with no behavioral codepath,
or no test framework exists and bootstrap was declined.

For eligible issues:

1. Read 2-3 closest test files and match naming, imports, assertions, and setup.
2. Trace the bug's codepath and identify the exact precondition, action, expected
   behavior, and adjacent edge cases. The expected behavior comes from the browser
   evidence, not from current source.
3. Write a regression test with meaningful assertions. Never use only
   `toBeDefined`, `not.toThrow`, or equivalent weak assertions.
4. Include attribution pointing to the `.qa/reports/qa-report-*.md` file.
5. Before the fix, run only the new test file and confirm it fails for the reported
   reason. If it passes, it does not capture the bug; revise the test.
6. After the fix, run the new test file, then the relevant existing suite. If the
   new test fails, the fix is unverified; return to Fix Loop step 2. Never change
   the test's expected behavior to match current output.

Test type guidance:

- Console error, JS exception, or logic bug: unit or integration test.
- Broken form, API failure, or data flow bug: integration test with mocked external dependencies.
- Visual bug with JS behavior: component test.
- Pure CSS: skip and rely on QA rerun evidence.

## Regression Mode

When invoked with `--regression <baseline>`:

1. Run the current QA workflow and write the new report.
2. Load the baseline file after current findings are finalized.
3. Compare by stable signature: URL + category + normalized title/repro summary.
4. Report fixed since baseline, new since baseline, regressed, unchanged, score delta,
   and severity-count delta.
5. Write the current run as the new `.qa/reports/baseline.json` unless the user asks
   to keep the old baseline.

## Final Report

Write `.qa/reports/qa-report-{target}-{YYYY-MM-DD}.md` using the final report fields
below as the scaffold.

The report must include:

- target URL, scope, tier, mode, branch, commit, and duration
- framework detected and pages visited
- console and network summary
- health score before and after fixes
- issue counts by severity and category
- per-issue repro steps and screenshot evidence
- fixes applied, commit SHAs, changed files, and before/after evidence
- regression tests committed, skipped, or deferred
- known project todo IDs and `TODOS.md` items covered, with verification evidence for the orchestrator to assess completion
- regression comparison when applicable
- ship-readiness assessment

If `TODOS.md` exists and a known bug was fixed, update or annotate that entry only
when the file clearly uses a mutable checklist format; otherwise mention the fixed
TODO item in the report.
