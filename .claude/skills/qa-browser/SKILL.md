---
name: qa-browser
description: >
  Standalone browser control skill for web QA and browser debugging. Use when asked
  to open a real browser, run headed or headless Playwright Chromium, take
  screenshots, inspect DOM/CSS state, capture console or network errors, or set up
  scoped browser access for multiple local or remote QA sub-agents. Playwright is
  the main control path; CDP is supplemental for deep inspection only.
---

# /qa-browser: Browser Runtime And Parallel Access

This is the shared browser-control layer used by `/qa` and `/qa-only`.
It is also safe to use directly when the task is browser exploration, auth setup,
or manual bug reproduction without the higher-level QA workflow.

This skill is standalone. Do not use gstack paths, `.gstack`, telemetry, update
checks, or gstack learnings. Store runtime state under the project-local `.qa/`
directory.

## Setup

Prepare project-local browser state:

```bash
export QA_DIR=".qa"
export REPORT_DIR="$QA_DIR/reports"
export SCREENSHOT_DIR="$REPORT_DIR/screenshots"
export PARALLEL_DIR="$QA_DIR/parallel"
export QA_BROWSER_STATE_DIR="${QA_BROWSER_STATE_DIR:-$QA_DIR/browser-state}"
mkdir -p "$SCREENSHOT_DIR" "$PARALLEL_DIR"
```

Resolve the bundled runtime:

```bash
QB="$CLAUDE_SKILL_DIR/scripts/qa-browser/dist/qa-browser"
if [ ! -x "$QB" ]; then
  bash "$CLAUDE_SKILL_DIR/scripts/setup-browser.sh"
fi
"$QB" status
```

If auth or interactive debugging needs a visible browser window:

```bash
"$QB" headed
```

Use `"$QB" stop` only when the session is finished or the server is unhealthy.

## Core Commands

Use the bundled `qa-browser` runtime for all browser actions:

```bash
"$QB" status
"$QB" goto <url>
"$QB" snapshot --interactive
"$QB" tabs
"$QB" newtab <url>
"$QB" closetab <id>
"$QB" links
"$QB" forms
"$QB" console --errors
"$QB" network --errors
"$QB" screenshot "$SCREENSHOT_DIR/shot.png"
"$QB" click @e3
"$QB" fill @e4 "value"
"$QB" hover @e5
"$QB" select @e6 "option-value"
"$QB" scroll 1200
"$QB" click @e3 --fallback-cdp
"$QB" fill @e4 "value" --fallback-cdp
"$QB" scroll 1200 --fallback-cdp
"$QB" viewport 375x812
"$QB" diff
"$QB" inspect @e3
```

Refs like `@e3` come from the most recent `snapshot --interactive`.
Re-run snapshot after navigation or major DOM changes.

Main path:

- Use Playwright commands for navigation, clicking, filling, screenshots, viewport,
  forms, links, and tab control.
- Use `inspect` only when you need deeper CSS or DOM detail. It is the CDP-backed
  supplemental path, not the main control model.
- For flaky controls, you can add `--fallback-cdp` to `click`, `fill`, or `scroll`.
  Those commands still try Playwright first. If Playwright fails, `qa-browser`
  automatically retries once through CDP and reports whether the final strategy was
  `playwright` or `cdp-fallback`.
- Use `js` only for diagnostics. It is admin-level and should stay with the main
  agent unless there is a strong reason to delegate it.

## Parallel Sub-Agents

For multi-agent QA, the root agent owns the browser runtime and issues scoped
tokens for child or remote workers.

Issue a direct scoped session token:

```bash
"$QB" token --client qa-worker-1 --scopes read,write,meta --domains localhost,127.0.0.1
```

Issue a one-time setup key for a remote pair-agent:

```bash
"$QB" token --setup --client qa-worker-2 --scopes read,write,meta --domains localhost,127.0.0.1
```

The remote pair-agent exchanges the emitted setup key locally:

```bash
"$QB" pair <setup-key>
```

Rules:

- Never give remote workers the root token.
- Keep worker scopes to `read,write,meta` unless there is a specific need for
  admin or control behavior.
- Workers should only use their own assigned tab or create a fresh tab.
- Use domain restrictions whenever the target host is known.
- Record findings under `.qa/parallel/{clientId}.md` or `.json`.

## Recommended Uses

Use `/qa-browser` directly when:

- you need headed mode for login or cookie setup
- you want to inspect a page without entering a fix workflow
- you are validating browser connectivity before using `/qa` or `/qa-only`
- you want to hand out scoped tokens to multiple local or remote QA workers
- you need Playwright browser control plus occasional CDP inspection

Shared QA references:

- Severity and category rubric: [issue-taxonomy.md](references/issue-taxonomy.md)
- Report scaffold used by `/qa` and `/qa-only`: [qa-report-template.md](templates/qa-report-template.md)
