# Round 3 — Compatibility

Date: 2026-11-29
Commit: b64ce60
Environment: macOS, Node 26.12.0, Chrome 158.0.8127.38, Playwright Core 1.65.1

Commands / steps:
  - Check platform APIs and layout in Chrome 158.0.8127.38: Chrome 158.0.8127.38; CSS.escape, dialog, and Range.getClientRects available. Layout checked at 1440, 768, and 390 px; no horizontal overflow at 390 px. The browser tree uses DOMParser rather than renderer-specific recovery.
  - Check 1440 px, 768 px, and 390 px layouts: Evidence: docs/evidence/parsewright-desktop.png, parsewright-mobile.png; no horizontal overflow at 390 px.

Observed:
  - Chrome rendered all three widths without horizontal overflow. Platform API support was recorded; non-Chromium browsers remain manual.

Defects:
  - S3: a stray </em> was classified as misnested formatting; it is now classified as STRAY_END_TAG when neither active formatting nor the stack contains it.

Fixes:
  - See the defect lines above; each fix has a regression test or browser assertion and was re-run.

Re-test:
  - npm test: 17 pass, 0 fail. npm run test:browser: 20 checks pass.

Residual risk:
  - Safari and Firefox were not run locally; manual confirmation is required.
