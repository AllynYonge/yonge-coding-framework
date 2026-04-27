---
name: qa
description: >
  Standalone browser QA workflow for web apps. Use when asked to QA, test a site,
  find bugs, verify a feature, or test-and-fix. This skill uses the sibling
  `/qa-browser` runtime for real Playwright browser control, can coordinate multiple
  parallel QA sub-agents, fixes verified bugs with atomic commits, bootstraps a
  test framework when the user approves, and writes regression tests.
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

Tier controls fix scope:

- quick: critical + high only, no parallel sub-agents.
- standard: critical + high + medium, up to 3 parallel sub-agents.
- exhaustive: all severities, up to 6 parallel sub-agents.

## Setup

Require a clean git working tree before any fix loop:

```bash
git status --porcelain
```

If dirty, stop and ask whether to commit, stash, or abort. Recommend committing
current work first so QA fixes can be atomic.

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

If headed mode is needed for auth or user observation:

```bash
"$QB" headed
```

Use `"$QB" stop` only when the QA session is finished or the server is unhealthy.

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
4. Add 1-5 real tests for recently changed or high-risk code.
5. Run the test command. If it fails, debug once; if still failing, revert bootstrap
   changes and continue QA without tests.
6. If CI exists, add or update the minimal test workflow only when it matches the
   existing CI style; otherwise document the test command in `TESTING.md`.

## Browser Command Patterns

Use the sibling `/qa-browser` runtime for all browser actions:

```bash
"$QB" goto <url>
"$QB" snapshot --interactive
"$QB" links
"$QB" forms
"$QB" console --errors
"$QB" network --errors
"$QB" screenshot "$SCREENSHOT_DIR/initial.png"
"$QB" click @e3
"$QB" fill @e4 "realistic value"
"$QB" hover @e5
"$QB" select @e6 "option-value"
"$QB" viewport 375x812
"$QB" viewport 768x1024
"$QB" diff
"$QB" inspect @e3
```

Refs like `@e3` come from the latest `snapshot --interactive`. Re-run snapshot after
navigation or major DOM changes. Playwright is the main path. `inspect` is a
CDP-backed supplemental path for deeper DOM or CSS diagnostics only.

After every screenshot command, read the output image so the user can see it inline.
Never substitute unit tests, static analysis, or code review for browser QA. When
`/qa` is invoked, always open the browser and test behavior.

## Parallel Sub-Agent QA

For standard or exhaustive runs, split independent pages or workflows across
sub-agents. Each sub-agent must receive a scoped browser token and a concrete
testing assignment.

```bash
"$QB" token --client qa-worker-1 --scopes read,write,meta --domains localhost,127.0.0.1
PAIR_JSON="$PARALLEL_DIR/qa-worker-2-token.json"
"$QB" token --setup --client qa-worker-2 --scopes read,write,meta --domains localhost,127.0.0.1 > "$PAIR_JSON"
cat "$PAIR_JSON"
```

Send the emitted one-time setup key to the remote pair-agent. The remote agent runs:

```bash
"$QB" pair <setup-key>
```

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
2. Use the shared report scaffold at `../qa-browser/templates/qa-report-template.md`.
3. Start timer and record branch, commit, scope, tier, and mode.
4. Check `TODOS.md` if it exists for known bugs related to the target scope.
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
"$QB" goto <target-url>
"$QB" snapshot --interactive
"$QB" links
"$QB" forms
"$QB" console --errors
"$QB" network --errors
"$QB" screenshot "$SCREENSHOT_DIR/initial.png"
```

Detect framework from DOM, script paths, and network names. Note it in the report.

### Phase 4: Explore

For each page or flow:

1. Navigate or click to the page.
2. Take and read a screenshot.
3. Check `console --errors` and `network --errors`.
4. Test visible buttons, links, menus, forms, loading, empty, and error states.
5. Test back/forward, deep links, and state persistence where relevant.
6. Test mobile and tablet viewports when layout or navigation matters.
7. Record each issue immediately.

Use the shared rubric at `../qa-browser/references/issue-taxonomy.md` for severity
and category definitions.

### Phase 5: Evidence

Every issue needs at least one screenshot and reproducible steps. Verify once before
documenting. Do not include real credentials; use `[REDACTED]`.

Interactive bug example:

```bash
"$QB" screenshot "$SCREENSHOT_DIR/issue-001-before.png"
"$QB" click @e5
"$QB" screenshot "$SCREENSHOT_DIR/issue-001-after.png"
"$QB" diff
"$QB" console --errors
"$QB" network --errors
```

Static bug example:

```bash
"$QB" snapshot --interactive
"$QB" screenshot "$SCREENSHOT_DIR/issue-002.png"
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
3. Apply a minimal fix.
4. Run the most specific relevant test/build check available.
5. Re-test in browser and capture after evidence.
6. Classify as verified, best-effort, reverted, or deferred.
7. Commit atomically with `git commit -m "fix(qa): ISSUE-001 - short description"`.

If the fix creates a regression, revert the fix commit and mark the issue deferred.
Never batch unrelated fixes into one commit.

### Regression Test

Skip regression-test generation if classification is not verified, the fix is pure
CSS with no behavioral codepath, or no test framework exists and bootstrap was
declined.

For eligible fixes:

1. Read 2-3 closest test files and match naming, imports, assertions, and setup.
2. Trace the bug's codepath and identify the exact precondition, action, expected
   behavior, and adjacent edge cases.
3. Write a regression test with meaningful assertions. Never use only
   `toBeDefined`, `not.toThrow`, or equivalent weak assertions.
4. Include attribution pointing to the `.qa/reports/qa-report-*.md` file.
5. Run only the new test file first, then the relevant existing suite.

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

Write `.qa/reports/qa-report-{target}-{YYYY-MM-DD}.md` using the shared scaffold at
`../qa-browser/templates/qa-report-template.md`.

The report must include:

- target URL, scope, tier, mode, branch, commit, and duration
- framework detected and pages visited
- console and network summary
- health score before and after fixes
- issue counts by severity and category
- per-issue repro steps and screenshot evidence
- fixes applied, commit SHAs, changed files, and before/after evidence
- regression tests committed, skipped, or deferred
- known `TODOS.md` items covered, if any
- regression comparison when applicable
- ship-readiness assessment

If `TODOS.md` exists and a known bug was fixed, update or annotate that entry only
when the file clearly uses a mutable checklist format; otherwise mention the fixed
TODO item in the report.
