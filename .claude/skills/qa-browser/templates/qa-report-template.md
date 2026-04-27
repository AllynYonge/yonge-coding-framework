# QA Report: {APP_NAME}

| Field | Value |
| --- | --- |
| Date | {DATE} |
| URL | {URL} |
| Branch | {BRANCH} |
| Commit | {COMMIT_SHA} ({COMMIT_DATE}) |
| PR | {PR_NUMBER} ({PR_URL}) or — |
| Tier | quick / standard / exhaustive |
| Mode | full / diff-aware / regression |
| Scope | {SCOPE or "Full app"} |
| Duration | {DURATION} |
| Pages visited | {COUNT} |
| Screenshots | {COUNT} |
| Framework | {DETECTED or "Unknown"} |
| Index | [All QA runs](./index.md) |

## Health Score: {SCORE}/100

| Category | Score |
| --- | ---: |
| Console | {0-100} |
| Links | {0-100} |
| Visual | {0-100} |
| Functional | {0-100} |
| UX | {0-100} |
| Performance | {0-100} |
| Content | {0-100} |
| Accessibility | {0-100} |

## Top 3 Things To Fix

1. **{ISSUE-NNN}: {title}** - {one-line description}
2. **{ISSUE-NNN}: {title}** - {one-line description}
3. **{ISSUE-NNN}: {title}** - {one-line description}

## Console And Network Health

| Signal | Count | First seen |
| --- | ---: | --- |
| {console error or failed request} | {N} | {URL} |

## Summary

| Severity | Count |
| --- | ---: |
| Critical | 0 |
| High | 0 |
| Medium | 0 |
| Low | 0 |
| Total | 0 |

| Category | Count |
| --- | ---: |
| Visual | 0 |
| Functional | 0 |
| UX | 0 |
| Content | 0 |
| Performance | 0 |
| Console | 0 |
| Accessibility | 0 |

## Known TODO Coverage

| TODO Item | Status | Notes |
| --- | --- | --- |
| {known bug} | covered / fixed / unrelated | {notes} |

## Issues

### ISSUE-001: {Short title}

| Field | Value |
| --- | --- |
| Severity | critical / high / medium / low |
| Category | visual / functional / ux / content / performance / console / accessibility |
| URL | {page URL} |
| Status | open / verified-fixed / best-effort / reverted / deferred |

**Description:** {What is wrong, expected vs actual.}

**Repro Steps:**

1. Navigate to {URL}
   ![Step 1](screenshots/issue-001-step-1.png)
2. {Action}
   ![Step 2](screenshots/issue-001-step-2.png)
3. Observe {problem}
   ![Result](screenshots/issue-001-result.png)

**Console/Network Notes:** {errors, failed requests, or "none observed"}

---

## Fixes Applied

| Issue | Fix Status | Commit | Files Changed |
| --- | --- | --- | --- |
| ISSUE-NNN | verified / best-effort / reverted / deferred | {SHA} | {files} |

### Before/After Evidence

#### ISSUE-NNN: {title}

**Before:** ![Before](screenshots/issue-NNN-before.png)
**After:** ![After](screenshots/issue-NNN-after.png)

---

## Regression Tests

| Issue | Test File | Status | Description |
| --- | --- | --- | --- |
| ISSUE-NNN | path/to/test | committed / deferred / skipped | description |

### Deferred Tests

#### ISSUE-NNN: {title}

**Precondition:** {setup state that triggers the bug}
**Action:** {what the user does}
**Expected:** {correct behavior}
**Why deferred:** {reason}

---

## Test Infrastructure

| Field | Value |
| --- | --- |
| Test framework detected | yes / no |
| Bootstrap attempted | yes / no / skipped |
| Bootstrap result | configured / declined / failed / not applicable |
| Test command | {command or —} |

**No-test-framework note:** {include when applicable: No test framework detected. Run `/qa` to bootstrap one and enable regression test generation.}

---

## Regression Comparison

| Metric | Baseline | Current | Delta |
| --- | ---: | ---: | ---: |
| Health score | {N} | {N} | {+/-N} |
| Critical issues | {N} | {N} | {+/-N} |
| High issues | {N} | {N} | {+/-N} |
| Medium issues | {N} | {N} | {+/-N} |
| Low issues | {N} | {N} | {+/-N} |

**Fixed since baseline:** {list}
**New since baseline:** {list}
**Regressed:** {list}
**Unchanged:** {list}

---

## Ship Readiness

| Metric | Value |
| --- | --- |
| Health score | {before} -> {after} ({delta}) |
| Issues found | N |
| Fixes applied | N (verified: X, best-effort: Y, reverted: Z) |
| Deferred | N |
| Report-only run | yes / no |

**Assessment:** ship / ship with known issues / do not ship

**PR Summary:** QA found N issues, fixed M, health score X -> Y.
