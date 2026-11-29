# Round 2 — Edge cases

Date: 2026-11-29
Commit: b64ce60
Environment: macOS, Node 26.12.0, Chrome 158.0.8127.38, Playwright Core 1.65.1

Commands / steps:
  - Run empty, malformed, truncated, duplicate, nested, oversized, and mixed-script inputs: Empty source, unclosed elements, raw text, duplicate attributes, stray close tags, implied paragraph closes, table foster parenting, misnested formatting, and a 900-paragraph oversized input are covered by engine tests; caps are reported as findings.
  - Confirm caps and invalid-input diagnostics are explicit: Capped work is reported as a finding rather than silently truncated; see engine tests and README.

Observed:
  - Edge inputs were accepted, capped, or reported explicitly. No unhandled exception was observed.

Defects:
  - S2: misnested formatting was only detected when the closing formatting element was absent from the stack; the check now also flags elements skipped above the matched close.

Fixes:
  - See the defect lines above; each fix has a regression test or browser assertion and was re-run.

Re-test:
  - npm test: 17 pass, 0 fail. npm run test:browser: 20 checks pass.

Residual risk:
  - Exotic malformed markup may recover differently in a real browser.
