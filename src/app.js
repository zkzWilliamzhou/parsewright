import { SAMPLES, buildReport, getSample, teachParse } from './engine.js';

const els = {
  sample: document.querySelector('#sample-select'),
  description: document.querySelector('#sample-description'),
  input: document.querySelector('#html-input'),
  parse: document.querySelector('#parse-button'),
  reset: document.querySelector('#reset-button'),
  copy: document.querySelector('#copy-report'),
  stats: document.querySelector('#stats'),
  status: document.querySelector('#status'),
  tokenList: document.querySelector('#token-list'),
  tokenCount: document.querySelector('#token-count'),
  slider: document.querySelector('#step-slider'),
  prev: document.querySelector('#prev-button'),
  next: document.querySelector('#next-button'),
  stepOutput: document.querySelector('#step-output'),
  currentKind: document.querySelector('#current-kind'),
  currentToken: document.querySelector('#current-token'),
  modeBefore: document.querySelector('#mode-before'),
  modeAfter: document.querySelector('#mode-after'),
  currentAction: document.querySelector('#current-action'),
  teachTree: document.querySelector('#teach-tree'),
  stackRow: document.querySelector('#stack-row'),
  stackInline: document.querySelector('#stack-inline'),
  browserTree: document.querySelector('#browser-tree'),
  frame: document.querySelector('#preview-frame'),
  diagnostics: document.querySelector('#diagnostics-list'),
  count: document.querySelector('#diagnostic-count'),
  filters: [...document.querySelectorAll('.filter')],
  method: document.querySelector('#method-button'),
  dialog: document.querySelector('#method-dialog'),
  closeDialog: document.querySelector('#close-method'),
};

const state = {
  sampleId: SAMPLES[0].id,
  analysis: null,
  report: '',
  step: 0,
  filter: 'all',
  lastFocused: null,
};

function setStatus(text, kind = '') {
  els.status.textContent = text;
  els.status.className = `status${kind ? ` ${kind}` : ''}`;
}

function sanitizeHtml(raw) {
  let html = String(raw || '');
  html = html.replace(/<script\b[^>]*>[\s\S]*?<\/script\s*>/gi, '');
  html = html.replace(/<script\b[^>]*\/?>/gi, '');
  html = html.replace(/<(iframe|object|embed|base|form)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, '');
  html = html.replace(/<(iframe|object|embed|base|form)\b[^>]*\/?>/gi, '');
  html = html.replace(/<meta\b[^>]*http-equiv\s*=\s*["']?refresh["']?[^>]*>/gi, '');
  html = html.replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '');
  html = html.replace(/<link\b[^>]*rel\s*=\s*["']?[^>]*stylesheet[^>]*>/gi, '');
  html = html.replace(/<img\b[^>]*src\s*=\s*["']?(?:https?:)?\/\/[^>]*>/gi, '');
  const csp = '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; img-src data: blob:; font-src data:; media-src data:; frame-src \'none\'; connect-src \'none\'; script-src \'none\'">';
  if (/<head\b[^>]*>/i.test(html)) html = html.replace(/<head\b[^>]*>/i, (match) => `${match}${csp}`);
  else html = csp + html;
  return html;
}

function browserOutline(html) {
  const doc = new DOMParser().parseFromString(sanitizeHtml(html), 'text/html');
  const lines = [];
  let count = 0;
  function label(node) {
    if (node.nodeType === Node.TEXT_NODE) {
      const value = (node.textContent || '').replace(/\s+/g, ' ').trim();
      return value ? `"${value.slice(0, 42)}${value.length > 42 ? '…' : ''}"` : '#text';
    }
    if (node.nodeType === Node.COMMENT_NODE) return '#comment';
    const name = (node.nodeName || '').toLowerCase();
    const id = node.id ? `#${node.id}` : '';
    return `${name}${id}`;
  }
  function walk(node, prefix, depth) {
    if (!node || count >= 70) return;
    lines.push(`${prefix}${label(node)}`);
    count += 1;
    if (depth >= 7) return;
    const children = [...node.childNodes].filter((child) => child.nodeType === Node.ELEMENT_NODE || (child.nodeType === Node.TEXT_NODE && child.textContent.trim()));
    children.forEach((child, index) => {
      const last = index === children.length - 1;
      walk(child, `${prefix}${last ? '└─ ' : '├─ '}`, depth + 1);
    });
  }
  walk(doc.documentElement, '', 0);
  if (count >= 70) lines.push('…');
  return lines.join('\n');
}

function loadSample(id, { focus = false } = {}) {
  const sample = getSample(id);
  state.sampleId = sample.id;
  els.sample.value = sample.id;
  els.input.value = sample.html;
  els.description.textContent = sample.description;
  if (focus) {
    els.input.focus();
    els.input.setSelectionRange(0, 0);
  }
}

function renderStats(analysis) {
  const issues = analysis.counts.error + analysis.counts.warning;
  const values = [
    [String(analysis.tokens.length), 'tokens'],
    [String(analysis.steps.length), 'steps'],
    [String(analysis.treeNodes), 'nodes'],
    [String(issues), 'issues'],
  ];
  els.stats.innerHTML = '';
  for (const [value, label] of values) {
    const span = document.createElement('span');
    const strong = document.createElement('strong');
    strong.textContent = value;
    span.append(strong, document.createTextNode(` ${label}`));
    els.stats.append(span);
  }
}

function renderTokens() {
  els.tokenList.innerHTML = '';
  const analysis = state.analysis;
  els.tokenCount.textContent = `${analysis.tokens.length} token${analysis.tokens.length === 1 ? '' : 's'}`;
  for (const [index, token] of analysis.tokens.entries()) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'token-row';
    button.dataset.index = String(index);
    if (index === state.step) button.classList.add('active');
    button.setAttribute('aria-label', `Go to step ${index + 1}: ${token.type} ${token.name || token.value.slice(0, 30)}`);
    const kind = document.createElement('span');
    kind.className = 'kind';
    kind.textContent = token.type === 'start' ? `<${token.name}>` : token.type === 'end' ? `</${token.name}>` : token.type;
    const value = document.createElement('span');
    value.className = 'value';
    value.textContent = token.name ? (token.attrs && Object.keys(token.attrs).length ? JSON.stringify(token.attrs) : token.value) : token.value;
    value.title = value.textContent;
    button.append(kind, value);
    button.addEventListener('click', () => selectStep(index));
    els.tokenList.append(button);
  }
}

function selectStep(index) {
  if (!state.analysis) return;
  const max = Math.max(0, state.analysis.steps.length - 1);
  state.step = Math.min(max, Math.max(0, index));
  renderStep();
  renderTokens();
  const active = els.tokenList.querySelector('.token-row.active');
  active?.scrollIntoView({ block: 'nearest' });
}

function renderStep() {
  const analysis = state.analysis;
  if (!analysis) return;
  const step = analysis.steps[state.step] || null;
  els.slider.max = String(Math.max(0, analysis.steps.length - 1));
  els.slider.value = String(state.step);
  els.stepOutput.value = `${state.step + 1} / ${analysis.steps.length}`;
  els.prev.disabled = state.step <= 0;
  els.next.disabled = state.step >= analysis.steps.length - 1;

  if (!step) {
    els.currentKind.textContent = '—';
    els.currentToken.textContent = 'No tokens';
    els.modeBefore.textContent = '—';
    els.modeAfter.textContent = '—';
    els.currentAction.textContent = 'Parse a document to see the first decision.';
    els.teachTree.textContent = '#document';
    els.stackRow.innerHTML = '';
    els.stackInline.textContent = '—';
    return;
  }

  els.currentKind.textContent = step.token.type;
  els.currentToken.textContent = step.token.name
    ? (step.token.type === 'end' ? `</${step.token.name}>` : `<${step.token.name}>`)
    : (step.token.value || '(empty text)');
  els.modeBefore.textContent = step.modeBefore;
  els.modeAfter.textContent = step.modeAfter;
  els.currentAction.textContent = `Token ${step.index + 1} · ${step.action}`;
  els.teachTree.textContent = step.tree;
  els.stackRow.innerHTML = '';
  for (const [index, tag] of step.stack.entries()) {
    const chip = document.createElement('span');
    chip.className = `stack-chip${index === step.stack.length - 1 ? ' top' : ''}`;
    chip.textContent = tag;
    els.stackRow.append(chip);
  }
  els.stackInline.textContent = step.stack.length ? step.stack.at(-1) : 'empty';
}

function renderDiagnostics() {
  const all = state.analysis?.diagnostics || [];
  const filtered = state.filter === 'all' ? all : all.filter((item) => item.severity === state.filter);
  els.count.textContent = String(all.length);
  els.diagnostics.innerHTML = '';
  if (!filtered.length) {
    const empty = document.createElement('div');
    empty.className = 'empty-diagnostics';
    const p = document.createElement('p');
    p.textContent = all.length ? `No ${state.filter} findings.` : 'No findings. The source parsed without visible repairs.';
    empty.append(p);
    els.diagnostics.append(empty);
    return;
  }
  for (const item of filtered) {
    const card = document.createElement('div');
    card.className = `diagnostic ${item.severity}`;
    const bar = document.createElement('span');
    bar.className = 'bar';
    bar.setAttribute('aria-hidden', 'true');
    const body = document.createElement('div');
    body.className = 'body';
    const meta = document.createElement('div');
    meta.className = 'meta';
    const code = document.createElement('span');
    code.className = 'code';
    code.textContent = item.code;
    const where = document.createElement('span');
    where.className = 'severity';
    where.textContent = item.token ? `token ${item.token}` : item.severity;
    meta.append(code, where);
    const title = document.createElement('h3');
    title.textContent = item.title || item.code;
    const message = document.createElement('p');
    message.textContent = item.message || item.help || '';
    body.append(meta, title, message);
    card.append(bar, body);
    els.diagnostics.append(card);
  }
}

function parse() {
  try {
    setStatus('Tokenizing and stepping through the tree…', 'busy');
    const analysis = teachParse(els.input.value);
    state.analysis = analysis;
    state.report = buildReport(analysis);
    state.step = 0;
    renderStats(analysis);
    renderTokens();
    renderStep();
    renderDiagnostics();
    els.browserTree.textContent = browserOutline(els.input.value);
    els.frame.srcdoc = sanitizeHtml(els.input.value);
    setStatus(`Parsed ${analysis.tokens.length} tokens into ${analysis.treeNodes} teaching nodes.`);
  } catch (error) {
    setStatus(error.message || 'The document could not be parsed.', 'error');
  }
}

function openMethod(event) {
  state.lastFocused = event.currentTarget;
  els.dialog.showModal();
  els.closeDialog.focus();
}

function closeMethod() {
  els.dialog.close();
  state.lastFocused?.focus();
}

function copyReport() {
  if (!state.report) {
    setStatus('Parse a document before copying a report.', 'error');
    return;
  }
  navigator.clipboard?.writeText(state.report).then(() => {
    setStatus('Report copied as Markdown.');
  }).catch(() => {
    const blob = new Blob([state.report], { type: 'text/markdown' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'parsewright-report.md';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setStatus('Clipboard blocked; downloaded the report.');
  });
}

for (const sample of SAMPLES) {
  const option = document.createElement('option');
  option.value = sample.id;
  option.textContent = sample.name;
  els.sample.append(option);
}

els.sample.addEventListener('change', () => {
  loadSample(els.sample.value);
  parse();
});
els.input.addEventListener('input', () => {
  state.sampleId = null;
});
els.parse.addEventListener('click', parse);
els.reset.addEventListener('click', () => {
  loadSample(state.sampleId || SAMPLES[0].id);
  parse();
});
els.copy.addEventListener('click', copyReport);
els.slider.addEventListener('input', () => selectStep(Number(els.slider.value)));
els.prev.addEventListener('click', () => selectStep(state.step - 1));
els.next.addEventListener('click', () => selectStep(state.step + 1));
els.method.addEventListener('click', openMethod);
els.closeDialog.addEventListener('click', closeMethod);
els.dialog.addEventListener('close', () => state.lastFocused?.focus());
els.dialog.addEventListener('click', (event) => {
  if (event.target === els.dialog) closeMethod();
});
for (const filter of els.filters) {
  filter.addEventListener('click', () => {
    state.filter = filter.dataset.filter;
    for (const button of els.filters) {
      const active = button === filter;
      button.classList.toggle('active', active);
      button.setAttribute('aria-pressed', String(active));
    }
    renderDiagnostics();
  });
}
document.addEventListener('keydown', (event) => {
  if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
    event.preventDefault();
    parse();
    return;
  }
  if (event.key === 'ArrowLeft' && !['TEXTAREA', 'INPUT', 'SELECT'].includes(document.activeElement?.tagName)) {
    selectStep(state.step - 1);
  }
  if (event.key === 'ArrowRight' && !['TEXTAREA', 'INPUT', 'SELECT'].includes(document.activeElement?.tagName)) {
    selectStep(state.step + 1);
  }
});

loadSample(SAMPLES[0].id);
parse();
window.__parsewright = { parse, selectStep, state };
