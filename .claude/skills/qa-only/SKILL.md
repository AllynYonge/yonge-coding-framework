---
name: qa-only
description: >
  Standalone report-only browser QA workflow for web apps. Use when asked to test a
  site, find bugs, verify a feature, or produce a browser QA report without making
  code changes. This skill uses the sibling `/qa-browser` runtime for real
  Playwright browser control and can coordinate multiple parallel QA sub-agents, but
  it must not modify source code, install app dependencies, write fixes, or commit.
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

Resolve the sibling browser skill and start the shared runtime:

```bash
export QA_DIR=".qa"
export REPORT_DIR=".qa/reports"
export SCREENSHOT_DIR=".qa/reports/screenshots"
export PARALLEL_DIR=".qa/parallel"
export QA_BROWSER_STATE_DIR="${QA_BROWSER_STATE_DIR:-$QA_DIR/browser-state}"
mkdir -p "$SCREENSHOT_DIR" "$PARALLEL_DIR"

QA_BROWSER_SKILL_DIR="$(cd "$CLAUDE_SKILL_DIR/../qa-browser" && pwd)"
QB="$QA_BROWSER_SKILL_DIR/scripts/qa-browser/dist/qa-browser"
if [ ! -x "$QB" ]; then
  bash "$QA_BROWSER_SKILL_DIR/scripts/setup-browser.sh"
fi
"$QB" status
```

If headed mode is needed for auth or observation:

```bash
"$QB" headed
```

After every screenshot command, read the output image so the user can see it inline.

## Parallel Sub-Agent QA

For standard or exhaustive runs, split independent pages or workflows across
sub-agents. Each sub-agent receives a scoped browser token and a concrete testing
assignment.

```bash
"$QB" token --client qa-worker-1 --scopes read,write,meta --domains localhost,127.0.0.1
PAIR_JSON="$PARALLEL_DIR/qa-worker-2-token.json"
"$QB" token --setup --client qa-worker-2 --scopes read,write,meta --domains localhost,127.0.0.1 > "$PAIR_JSON"
cat "$PAIR_JSON"
```

Remote worker exchange:

```bash
"$QB" pair <setup-key>
```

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
"$QB" goto <target-url>
"$QB" snapshot --interactive
"$QB" links
"$QB" forms
"$QB" console --errors
"$QB" network --errors
"$QB" screenshot "$SCREENSHOT_DIR/initial.png"
```

Detect framework from DOM, script paths, and network names. Note it in the report.

### Phase 3: Explore

For each page or flow:

1. Navigate or click to the page.
2. Take and read a screenshot.
3. Check `console --errors` and `network --errors`.
4. Test visible buttons, links, menus, forms, loading, empty, and error states.
5. Test back/forward, deep links, and state persistence where relevant.
6. Test mobile and tablet viewports when layout or navigation matters.
7. Record each issue immediately.

Use the shared rubric at `../qa-browser/references/issue-taxonomy.md`.

### Phase 4: Evidence

Every issue needs at least one screenshot and reproducible steps. Verify once before
documenting.

Interactive bugs:

```bash
"$QB" screenshot "$SCREENSHOT_DIR/issue-001-before.png"
"$QB" click @e5
"$QB" screenshot "$SCREENSHOT_DIR/issue-001-after.png"
"$QB" diff
"$QB" console --errors
"$QB" network --errors
```

Static bugs:

```bash
"$QB" snapshot --interactive
"$QB" screenshot "$SCREENSHOT_DIR/issue-002.png"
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

Use the shared scaffold at `../qa-browser/templates/qa-report-template.md`.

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
