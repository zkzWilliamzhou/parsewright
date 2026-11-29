# Round 1 — Functional correctness

Date: 2026-11-29
Commit: b64ce60
Environment: macOS, Node 26.12.0, Chrome 158.0.8127.38, Playwright Core 1.65.1

Commands / steps:
  - Load every bundled sample: implied structure, table rescue, misnested formatting, raw text, duplicate attributes.
  - Compare engine output with hand-checked expected results: 17 engine tests pass; see docs/evidence/unit-tests.log.
  - Confirm each visible diagnostic has a rule code, severity, and explanation: 20 browser checks pass; see docs/evidence/browser-parsewright.log.

Observed:
  - Core samples produced the expected structures and findings. 17 unit tests and 20 browser checks passed after the functional fixes below.

Defects:
  - S1: treeToText indexed a Map with bracket notation, producing empty trees; changed to nodes.get(id).

Fixes:
  - See the defect lines above; each fix has a regression test or browser assertion and was re-run.

Re-test:
  - npm test: 17 pass, 0 fail. npm run test:browser: 20 checks pass.

Residual risk:
  - Print-engine-specific pagination is not reproduced. Confirm with the real printer.
