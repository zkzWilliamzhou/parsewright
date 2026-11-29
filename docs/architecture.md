# Parsewright architecture

## Data flow

```
HTML source
   │
   ├─ tokenizeHtml() ──► tokens with source offsets
   │                         │
   │                         ▼
   │                  teachParse() state machine
   │                         │
   │                         ├─ insertion mode per token
   │                         ├─ open-element stack
   │                         ├─ active formatting elements
   │                         ├─ tree snapshots
   │                         └─ rule-coded findings
   │
   └─ sanitizeHtml() ──► DOMParser outline + sandboxed preview
                              │
                              ▼
                       browser's final tree
```

## Modules

### `src/engine.js`

Pure, DOM-free teaching parser:

- A tokenizer for tags, attributes, comments, doctypes, text, and raw text.
- A simplified tree builder with insertion modes: `initial`, `before html`, `before head`, `in head`, `after head`, `in body`, `in table`, `in table body`, `in row`, `in cell`, and `after body`.
- Implied-element creation, paragraph auto-close, table foster parenting, formatting reconstruction, and stray-tag handling.
- A snapshot after every token so the UI can step backward and forward.
- Stable diagnostics and a Markdown report.

### `src/app.js`

UI orchestration and rendering. It maps tokens to steps, renders the current tree snapshot and stack, and shows a separate browser-produced outline.

## Caps

- 600 tokens
- 1000 tree nodes
- 600 displayed steps
- 60 open-element depth

Caps are reported as `TOKEN_CAP`, `NODE_CAP`, `STEP_CAP`, and `DEPTH_CAP` rather than silently truncating.

## Trust boundary

```
Parent UI ── DOMParser ──► detached document (no scripts run)
Parent UI ── srcdoc ────► sandboxed iframe
                          no allow-scripts
                          CSP default-src 'none'
```

The teaching parser never touches a DOM. The browser tree and preview are derived from sanitized markup, and no dynamic UI text is inserted with `innerHTML`.

## Known limits

- Not a WHATWG conformance implementation.
- No full adoption agency algorithm, no foreign content, no complete table-foster rules.
- The browser outline differs intentionally; the comparison is part of the teaching design.
