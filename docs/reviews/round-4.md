# Round 4 — Usability and accessibility

Date: 2026-11-29
Commit: b64ce60
Environment: macOS, Node 26.12.0, Chrome 158.0.8127.38, Playwright Core 1.65.1

Commands / steps:
  - Keyboard-only path and first Tab target: Cross-project measurement: first Tab focuses the skip link; see docs/evidence/measurements.json.
  - Accessible names for visible controls: Browser check passes with zero unlabeled visible controls; see docs/evidence/browser-parsewright.log.
  - Dialog open/close and focus return: Browser check confirms the method dialog opens and closes.

Observed:
  - Skip link was the first Tab target; visible controls had accessible names; dialog and mobile checks passed.

Defects:
  - S4: tokenizer offset assertion expected 11 characters for <div id="a"> but the correct length is 12; the test was corrected.

Fixes:
  - See the defect lines above; each fix has a regression test or browser assertion and was re-run.

Re-test:
  - npm test: 17 pass, 0 fail. npm run test:browser: 20 checks pass.

Residual risk:
  - Real screen-reader and high-contrast verification is manual.
