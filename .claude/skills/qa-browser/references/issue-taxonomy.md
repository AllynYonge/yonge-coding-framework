# QA Issue Taxonomy

## Severity

| Severity | Definition | Examples |
| --- | --- | --- |
| critical | Blocks a core workflow, causes data loss, or crashes the app | checkout broken, submit crashes, destructive action without confirmation |
| high | Major feature broken or unusable with no workaround | upload fails, auth loop, search returns wrong data |
| medium | Feature works with noticeable problem or workaround | mobile-only layout break, missing validation, slow page >5s |
| low | Minor polish or cosmetic issue | typo, 1px alignment, inconsistent hover |

## Categories

- visual: layout breaks, clipped text, broken images, z-index, alignment, theme issues.
- functional: broken links, dead buttons, failed submit, state loss, race conditions.
- ux: confusing flow, missing loading indicators, unclear errors, dead ends.
- content: typo, placeholder text, wrong labels, missing empty states.
- performance: slow loads, layout shifts, excessive requests, blocking JS.
- console: JS exceptions, failed requests, CORS, CSP, mixed content.
- accessibility: missing alt/labels, broken keyboard nav, missing ARIA, contrast.

## Per-Page Checklist

1. Visual scan with screenshot.
2. Click every visible button, link, menu, and control.
3. Test forms with empty, invalid, long, and realistic data.
4. Check navigation paths, back/forward, deep links, and mobile menu.
5. Check loading, empty, error, full, and overflow states.
6. Check console and network after every interaction.
7. Check mobile/tablet viewports when layout matters.
8. Check auth boundaries and role-specific states when applicable.
