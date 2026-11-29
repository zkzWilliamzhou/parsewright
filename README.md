# Parsewright

**An HTML tree-construction visualizer that shows the parser's decisions one token at a time.**

Parsewright makes the invisible work of the HTML parser visible: token stream, insertion mode, open-element stack, active formatting elements, tree snapshots, and plain-language notes about what just happened.

![Parsewright step-through](docs/evidence/parsewright-desktop.png)

## Quick start

```bash
npm install
npm start
# open http://127.0.0.1:4176/
```

No build step. The app is plain HTML, CSS, and ES modules.

## What you can see

- **Token stream** — doctypes, tags, attributes, comments, text, and raw text.
- **Insertion mode** — `initial`, `before html`, `in head`, `in body`, `in table`, and more.
- **Open-element stack** — which elements the parser considers open at this step.
- **Teaching tree** — a snapshot of the DOM after each token.
- **Browser tree** — a separate outline produced by the browser's real parser for comparison.
- **Findings** — implied elements, foster parenting, raw text, formatting recovery, stray tags, duplicate attributes, and caps.

Use the slider, Previous/Next buttons, or arrow keys to step through. Click any token to jump to that step.

## Samples

- **Implied structure** — a fragment with no `html`, `head`, or `body`.
- **Table rescue** — a `div` and loose text inside a table, plus implied `tbody`.
- **Misnested formatting** — `<b><i>…</b>…</i>` and formatting reconstruction.
- **Raw text** — a `<style>` rule and a `<textarea>` containing markup.
- **Duplicate attributes** — repeated `id` and `class`, plus a stray close tag.

## What this parser teaches — and what it does not

Parsewright is a **teaching parser**. It covers the common tree-construction cases that explain the surprises developers actually meet:

- Implied `html`, `head`, `body`, `tbody`, and paragraph closes.
- Foster parenting of content that cannot live directly in a table.
- Raw-text elements such as `style`, `script`, and `textarea`.
- Misnested formatting and reconstruction of active formatting elements.
- Stray end tags and duplicate attributes.

It deliberately does **not** implement the full WHATWG tokenizer, every insertion mode, the complete adoption agency algorithm, foreign content, or exact recovery for every malformed document. The browser tree panel exists so you can compare the teaching model with a real parser and see where the model stops.

When they differ, that gap is a subject for research, not a claim that either parser is wrong.

## Security

- The teaching algorithm is pure JavaScript with no DOM access.
- The browser outline uses `DOMParser` on sanitized markup; parsed documents do not execute scripts.
- The preview iframe uses `sandbox="allow-same-origin"` with no `allow-scripts` and a CSP that blocks scripts, network requests, frames, and remote resources.
- Scripts, inline event handlers, meta refresh, forms, remote stylesheets, and remote images are removed before rendering.
- No pasted markup is uploaded. All dynamic UI text uses `textContent`.

## Development

```bash
npm test              # 17 engine tests
npm run test:browser  # Chrome stepper, security, accessibility, responsive checks
```

## License

MIT. See [LICENSE](LICENSE).
