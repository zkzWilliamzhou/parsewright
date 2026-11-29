# Round 6 — Performance

Date: 2026-11-29
Commit: b64ce60
Environment: macOS, Node 26.12.0, Chrome 158.0.8127.38, Playwright Core 1.65.1

Commands / steps:
  - Measure end-to-end action time and DOM node count: 63 ms, 221 UI DOM nodes; see docs/evidence/measurements.json.
  - Check caps for unbounded work: Teaching snapshots are capped at 600 steps and 70 tree lines, with 600 tokens, 1,000 nodes, and 60 stack depth. Cross-project measurement parsed the sample in 63 ms with 221 UI nodes.

Observed:
  - End-to-end action completed in 63 ms with 221 UI nodes.

Defects:
  - No new defect in this lens after the recorded fixes.

Fixes:
  - None required.

Re-test:
  - npm test: 17 pass, 0 fail. npm run test:browser: 20 checks pass.

Residual risk:
  - Large real documents may be slower than the bundled samples; caps keep the UI responsive.
