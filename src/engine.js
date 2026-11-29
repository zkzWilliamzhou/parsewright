/**
 * Parsewright engine — a teaching HTML tree-constructor.
 *
 * It shows the decisions behind common parser surprises: implied elements,
 * foster parenting, raw text, auto-closing tags, and formatting recovery.
 * It is deliberately not a WHATWG conformance implementation.
 */

const VOID_ELEMENTS = new Set([
  'area', 'base', 'basefont', 'bgsound', 'br', 'col', 'embed', 'hr', 'img',
  'input', 'keygen', 'link', 'meta', 'param', 'source', 'track', 'wbr',
]);

const FORMATTING = new Set([
  'a', 'b', 'big', 'code', 'em', 'font', 'i', 'nobr', 's', 'small', 'strike',
  'strong', 'tt', 'u',
]);

const HEAD_TAGS = new Set([
  'base', 'basefont', 'bgsound', 'link', 'meta', 'title', 'noscript',
  'noframes', 'style', 'script', 'template',
]);

const BLOCK_START = new Set([
  'address', 'article', 'aside', 'blockquote', 'center', 'details', 'dialog',
  'dir', 'div', 'dl', 'fieldset', 'figcaption', 'figure', 'footer', 'form',
  'header', 'hgroup', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'hr', 'li', 'main',
  'menu', 'nav', 'ol', 'p', 'pre', 'search', 'section', 'summary', 'table',
  'ul', 'xmp',
]);

const RAW_TEXT = new Set(['script', 'style', 'textarea', 'title', 'xmp', 'iframe', 'noembed', 'noframes', 'plaintext']);

const MAX_TOKENS = 600;
const MAX_NODES = 1000;
const MAX_STEPS = 600;
const MAX_DEPTH = 60;

const RULE_CATALOG = {
  IMPLIED_HTML: { severity: 'info', title: 'Implied <html>', help: 'The parser inserts an html element even though the source omitted it.' },
  IMPLIED_HEAD: { severity: 'info', title: 'Implied <head>', help: 'The parser inserts a head element before the document body.' },
  IMPLIED_BODY: { severity: 'info', title: 'Implied <body>', help: 'The parser inserts a body element when content begins.' },
  IMPLIED_TBODY: { severity: 'info', title: 'Implied <tbody>', help: 'Rows inside a table are wrapped in an implicit tbody.' },
  IMPLIED_P_CLOSE: { severity: 'info', title: 'Paragraph auto-closed', help: 'A block-level start tag implicitly closes the open paragraph.' },
  FOSTER_PARENTING: { severity: 'warning', title: 'Foster parenting', help: 'Content that cannot live directly inside a table is moved before the table in the DOM.' },
  MISNESTED_FORMATTING: { severity: 'warning', title: 'Misnested formatting', help: 'The adoption agency algorithm repairs this markup in a way that is hard to predict.' },
  FORMATTING_RECONSTRUCTION: { severity: 'info', title: 'Formatting reconstruction', help: 'An active formatting element is recreated around later text.' },
  STRAY_END_TAG: { severity: 'warning', title: 'Stray end tag', help: 'The close tag has no matching open element and is ignored by the browser.' },
  UNCLOSED_ELEMENT: { severity: 'warning', title: 'Unclosed element', help: 'The parser closes this element implicitly at the end of the document.' },
  DUPLICATE_ATTRIBUTE: { severity: 'warning', title: 'Duplicate attribute', help: 'The browser keeps the first value and ignores later duplicates.' },
  RAW_TEXT: { severity: 'info', title: 'Raw text element', help: 'Tags inside this element are text, not markup.' },
  TOKEN_CAP: { severity: 'warning', title: 'Token cap reached', help: 'Only the first 600 tokens were stepped through.' },
  NODE_CAP: { severity: 'warning', title: 'Node cap reached', help: 'Only the first 1000 tree nodes were created.' },
  STEP_CAP: { severity: 'warning', title: 'Step cap reached', help: 'Only the first 600 steps are shown.' },
  DEPTH_CAP: { severity: 'warning', title: 'Depth cap reached', help: 'Open elements beyond depth 60 were not pushed onto the stack.' },
  DOCTYPE: { severity: 'info', title: 'Doctype', help: 'A standards-mode doctype was found.' },
  COMMENT: { severity: 'info', title: 'Comment', help: 'A comment node was inserted.' },
  TEXT: { severity: 'info', title: 'Text inserted', help: 'Text was inserted at the current insertion point.' },
  START_TAG: { severity: 'info', title: 'Start tag', help: 'An element was created and inserted.' },
  END_TAG: { severity: 'info', title: 'End tag', help: 'Open elements were closed.' },
  INSERTION_MODE: { severity: 'info', title: 'Insertion mode change', help: 'The parser switched insertion mode.' },
};

export function diagnostic(code, fields = {}) {
  const rule = RULE_CATALOG[code] || { severity: 'info', title: code, help: '' };
  return {
    code,
    severity: fields.severity || rule.severity,
    title: fields.title || rule.title,
    message: fields.message || rule.help,
    help: rule.help,
    ...fields,
  };
}

function findTagEnd(text, start) {
  let quote = null;
  for (let i = start; i < text.length; i += 1) {
    const ch = text[i];
    if (quote) {
      if (ch === '\\') i += 1;
      else if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") quote = ch;
    else if (ch === '>') return i;
  }
  return -1;
}

function parseAttributes(source) {
  const attrs = {};
  const duplicates = [];
  const re = /([^\s=/>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g;
  let match;
  while ((match = re.exec(source))) {
    const name = match[1].toLowerCase();
    const value = match[2] ?? match[3] ?? match[4] ?? '';
    if (Object.prototype.hasOwnProperty.call(attrs, name)) duplicates.push(name);
    else attrs[name] = value;
  }
  return { attrs, duplicates };
}

export function tokenizeHtml(html) {
  const text = String(html ?? '');
  const tokens = [];
  let i = 0;
  let textStart = 0;

  function pushText(end) {
    if (end > textStart) tokens.push({ type: 'text', value: text.slice(textStart, end), start: textStart, end });
  }

  while (i < text.length) {
    if (text[i] !== '<') {
      i += 1;
      continue;
    }
    pushText(i);
    textStart = i;

    if (text.startsWith('<!--', i)) {
      const close = text.indexOf('-->', i + 4);
      const end = close === -1 ? text.length : close + 3;
      tokens.push({ type: 'comment', value: text.slice(i, end), start: i, end });
      i = end;
      textStart = i;
      continue;
    }
    if (/^<!doctype/i.test(text.slice(i, i + 9))) {
      const close = findTagEnd(text, i + 2);
      const end = close === -1 ? text.length : close + 1;
      tokens.push({ type: 'doctype', value: text.slice(i, end), start: i, end });
      i = end;
      textStart = i;
      continue;
    }
    const endMatch = /^<\/([A-Za-z][^\s/>]*)\s*>/.exec(text.slice(i));
    if (endMatch) {
      tokens.push({ type: 'end', name: endMatch[1].toLowerCase(), value: endMatch[0], start: i, end: i + endMatch[0].length });
      i += endMatch[0].length;
      textStart = i;
      continue;
    }
    const startMatch = /^<([A-Za-z][^\s/>]*)/.exec(text.slice(i));
    if (startMatch) {
      const close = findTagEnd(text, i + 1);
      if (close === -1) {
        tokens.push({ type: 'text', value: text.slice(i), start: i, end: text.length, incomplete: true });
        break;
      }
      const raw = text.slice(i, close + 1);
      const name = startMatch[1].toLowerCase();
      const inner = raw.slice(1 + startMatch[1].length, -1);
      const selfClosing = /\/\s*$/.test(inner);
      const { attrs, duplicates } = parseAttributes(inner.replace(/\/\s*$/, ''));
      tokens.push({ type: 'start', name, attrs, duplicates, selfClosing, value: raw, start: i, end: close + 1 });
      i = close + 1;
      textStart = i;

      if (RAW_TEXT.has(name) && !selfClosing && name !== 'plaintext') {
        const closeRe = new RegExp(`</${name}\\s*>`, 'i');
        const match = closeRe.exec(text.slice(i));
        if (!match) {
          if (i < text.length) tokens.push({ type: 'text', value: text.slice(i), start: i, end: text.length, rawText: true });
          i = text.length;
          textStart = i;
          break;
        }
        const contentEnd = i + match.index;
        if (contentEnd > i) tokens.push({ type: 'text', value: text.slice(i, contentEnd), start: i, end: contentEnd, rawText: true });
        const endEnd = contentEnd + match[0].length;
        tokens.push({ type: 'end', name, value: match[0], start: contentEnd, end: endEnd });
        i = endEnd;
        textStart = i;
      }
      continue;
    }
    i += 1;
  }
  pushText(text.length);
  return tokens;
}

function treeToText(root, nodes, maxDepth = 7, maxLines = 70) {
  const lines = [];
  let count = 0;
  function walk(id, prefix, depth) {
    const node = nodes.get(id);
    if (!node || count >= maxLines) return;
    let label = node.tag;
    if (node.tag === '#text') {
      const value = String(node.text || '').replace(/\s+/g, ' ').trim();
      label = value ? `"${value.slice(0, 42)}${value.length > 42 ? '…' : ''}"` : '#text';
    } else if (node.attrs?.id) {
      label += `#${node.attrs.id}`;
    }
    lines.push(`${prefix}${label}`);
    count += 1;
    if (depth >= maxDepth) return;
    const children = node.children || [];
    children.forEach((child, index) => {
      const last = index === children.length - 1;
      walk(child, `${prefix}${last ? '└─ ' : '├─ '}`, depth + 1);
    });
  }
  walk(root, '', 0);
  if (count >= maxLines) lines.push('…');
  return lines.join('\n');
}

/**
 * Teach the common tree-construction path for a source document.
 */
export function teachParse(html) {
  const source = String(html ?? '');
  const tokens = tokenizeHtml(source);
  const diagnostics = [];
  const nodes = new Map();
  let nextId = 1;
  const root = 'doc';
  nodes.set(root, { id: root, tag: '#document', children: [], parent: null, attrs: {} });

  const stack = [];
  const activeFormatting = [];
  let htmlId = null;
  let headId = null;
  let bodyId = null;
  let mode = 'initial';
  let steps = [];
  let nodeCount = 1;

  function currentId() {
    return stack[stack.length - 1] || root;
  }

  function makeNode(tag, attrs = {}, extra = {}) {
    if (nodeCount >= MAX_NODES) {
      diagnostics.push(diagnostic('NODE_CAP', { message: 'The teaching tree was capped at 1000 nodes.' }));
      return root;
    }
    const id = `n${nextId += 1}`;
    nodeCount += 1;
    nodes.set(id, { id, tag, attrs: { ...attrs }, children: [], parent: null, ...extra });
    return id;
  }

  function appendNode(parentId, childId) {
    const parent = nodes.get(parentId);
    const child = nodes.get(childId);
    if (!parent || !child || childId === parentId) return;
    if (child.parent) {
      const oldParent = nodes.get(child.parent);
      if (oldParent) oldParent.children = oldParent.children.filter((id) => id !== childId);
    }
    child.parent = parentId;
    parent.children.push(childId);
  }

  function insertNodeBefore(parentId, childId, beforeId) {
    const parent = nodes.get(parentId);
    const child = nodes.get(childId);
    if (!parent || !child) return;
    const index = parent.children.indexOf(beforeId);
    if (child.parent) {
      const oldParent = nodes.get(child.parent);
      if (oldParent) oldParent.children = oldParent.children.filter((id) => id !== childId);
    }
    child.parent = parentId;
    if (index === -1) parent.children.push(childId);
    else parent.children.splice(index, 0, childId);
  }

  function add(code, message, tokenIndex, extra = {}) {
    diagnostics.push(diagnostic(code, { message, token: tokenIndex + 1, ...extra }));
  }

  function ensureHtml(tokenIndex) {
    if (htmlId) return htmlId;
    htmlId = makeNode('html');
    appendNode(root, htmlId);
    add('IMplied_HTML'.replace('IMplied', 'IMPLIED'), 'An <html> element was inserted.', tokenIndex);
    return htmlId;
  }

  function ensureHead(tokenIndex) {
    ensureHtml(tokenIndex);
    if (headId) return headId;
    headId = makeNode('head');
    appendNode(htmlId, headId);
    add('IMPLIED_HEAD', 'A <head> element was inserted.', tokenIndex);
    return headId;
  }

  function ensureBody(tokenIndex) {
    ensureHtml(tokenIndex);
    if (bodyId) return bodyId;
    bodyId = makeNode('body');
    appendNode(htmlId, bodyId);
    add('IMPLIED_BODY', 'A <body> element was inserted.', tokenIndex);
    return bodyId;
  }

  function openElement(id) {
    if (stack.length >= MAX_DEPTH) {
      add('DEPTH_CAP', 'The open-element stack was capped at 60.', steps.length, { element: nodes.get(id)?.tag });
      return;
    }
    stack.push(id);
  }

  function hasOpen(tag) {
    return stack.some((id) => nodes.get(id)?.tag === tag);
  }

  function popTo(tag, tokenIndex, { silent = false } = {}) {
    const index = stack.map((id) => nodes.get(id)?.tag).lastIndexOf(tag);
    if (index === -1) return false;
    const removed = stack.splice(index);
    if (!silent) {
      add('END_TAG', `Closed ${removed.map((id) => `<${nodes.get(id).tag}>`).join(', ')}.`, tokenIndex);
    }
    return true;
  }

  function setMode(next, tokenIndex, action) {
    if (mode === next) return;
    mode = next;
    add('INSERTION_MODE', `Switched to the ${next} insertion mode.`, tokenIndex, { mode: next });
    if (action) action.push(`mode → ${next}`);
  }

  function foster(nodeId, tokenIndex, beforeId) {
    const tableIndex = stack.map((id) => nodes.get(id)?.tag).lastIndexOf('table');
    const tableId = tableIndex === -1 ? null : stack[tableIndex];
    if (!tableId) {
      appendNode(currentId(), nodeId);
      return;
    }
    const table = nodes.get(tableId);
    const parentId = table.parent || root;
    insertNodeBefore(parentId, nodeId, beforeId || tableId);
    add('FOSTER_PARENTING', `Content was moved before <table> in <${nodes.get(parentId).tag}>.`, tokenIndex, { element: nodes.get(nodeId)?.tag });
  }

  function closeParagraph(tokenIndex) {
    if (hasOpen('p')) popTo('p', tokenIndex, { silent: true });
    add('IMPLIED_P_CLOSE', 'An open <p> was closed before a block element.', tokenIndex);
  }

  function reconstructFormatting(tokenIndex) {
    for (const id of [...activeFormatting]) {
      if (stack.includes(id)) continue;
      const original = nodes.get(id);
      if (!original) continue;
      const clone = makeNode(original.tag, original.attrs);
      appendNode(currentId(), clone);
      openElement(clone);
      stack[stack.length - 1] = clone;
      activeFormatting[activeFormatting.indexOf(id)] = clone;
      add('FORMATTING_RECONSTRUCTION', `Recreated <${original.tag}> around later text.`, tokenIndex, { element: original.tag });
    }
  }

  function handleStart(token, index) {
    const name = token.name;
    const action = [];
    const attrs = token.attrs || {};
    if (token.duplicates?.length) {
      add('DUPLICATE_ATTRIBUTE', `Duplicate attribute${token.duplicates.length === 1 ? '' : 's'}: ${token.duplicates.join(', ')}.`, index, { attributes: token.duplicates });
    }

    if (mode === 'initial') {
      const html = ensureHtml(index);
      openElement(html);
      action.push('created <html>');
      setMode('before head', index, action);
    }

    if (name === 'html') {
      if (!htmlId) {
        const html = ensureHtml(index);
        openElement(html);
      }
      action.push('html start tag');
      return action;
    }

    if (mode === 'before html') {
      const html = ensureHtml(index);
      openElement(html);
      action.push('created <html>');
      setMode('before head', index, action);
    }

    if (mode === 'before head') {
      const head = ensureHead(index);
      openElement(head);
      action.push('created <head>');
      setMode('in head', index, action);
    }

    if (mode === 'in head') {
      if (name === 'head') {
        action.push('head start tag');
        return action;
      }
      if (HEAD_TAGS.has(name)) {
        const node = makeNode(name, attrs);
        appendNode(headId, node);
        action.push(`inserted <${name}> into <head>`);
        if (RAW_TEXT.has(name)) add('RAW_TEXT', `<${name}> content is parsed as raw text.`, index, { element: name });
        if (!VOID_ELEMENTS.has(name) && !token.selfClosing) openElement(node);
        return action;
      }
      popTo('head', index, { silent: true });
      setMode('after head', index, action);
    }

    if (mode === 'after head') {
      const body = ensureBody(index);
      openElement(body);
      action.push('created <body>');
      setMode('in body', index, action);
    }

    if (mode === 'in body') {
      if (name === 'body') {
        action.push('body start tag');
        return action;
      }
      if (BLOCK_START.has(name) && hasOpen('p')) closeParagraph(index);
      if (name === 'li' && hasOpen('li')) popTo('li', index, { silent: true });
      if (name === 'table') {
        const table = makeNode('table', attrs);
        appendNode(currentId(), table);
        openElement(table);
        action.push('inserted <table>');
        setMode('in table', index, action);
        return action;
      }
      const node = makeNode(name, attrs);
      appendNode(currentId(), node);
      action.push(`inserted <${name}>`);
      if (!VOID_ELEMENTS.has(name) && !token.selfClosing) openElement(node);
      if (FORMATTING.has(name)) {
        activeFormatting.push(node);
        action.push(`added <${name}> to active formatting`);
      }
      if (RAW_TEXT.has(name)) add('RAW_TEXT', `<${name}> content is parsed as raw text.`, index, { element: name });
      return action;
    }

    if (mode === 'in table') {
      if (name === 'table') {
        const table = makeNode('table', attrs);
        appendNode(currentId(), table);
        openElement(table);
        action.push('inserted nested <table>');
        return action;
      }
      if (name === 'tr') {
        let tbody = makeNode('tbody');
        appendNode(currentId(), tbody);
        openElement(tbody);
        add('IMPLIED_TBODY', 'A <tbody> was inserted around the row.', index);
        const tr = makeNode('tr', attrs);
        appendNode(tbody, tr);
        openElement(tr);
        action.push('inserted implied <tbody> and <tr>');
        setMode('in row', index, action);
        return action;
      }
      if (name === 'td' || name === 'th') {
        let tbody = makeNode('tbody');
        appendNode(currentId(), tbody);
        openElement(tbody);
        const tr = makeNode('tr');
        appendNode(tbody, tr);
        openElement(tr);
        add('IMPLIED_TBODY', 'A <tbody> and <tr> were inserted around the cell.', index);
        setMode('in row', index, action);
        return handleStart({ ...token, name }, index);
      }
      if (HEAD_TAGS.has(name)) {
        const node = makeNode(name, attrs);
        appendNode(currentId(), node);
        action.push(`inserted <${name}> while in table`);
        if (!VOID_ELEMENTS.has(name) && !token.selfClosing) openElement(node);
        return action;
      }
      const node = makeNode(name, attrs);
      foster(node, index);
      action.push(`foster-parented <${name}> before the table`);
      return action;
    }

    if (mode === 'in table body') {
      if (name === 'tr') {
        const tr = makeNode('tr', attrs);
        appendNode(currentId(), tr);
        openElement(tr);
        action.push('inserted <tr>');
        setMode('in row', index, action);
        return action;
      }
      if (name === 'td' || name === 'th') {
        const tr = makeNode('tr');
        appendNode(currentId(), tr);
        openElement(tr);
        setMode('in row', index, action);
        return handleStart(token, index);
      }
      setMode('in table', index, action);
      return handleStart(token, index);
    }

    if (mode === 'in row') {
      if (name === 'td' || name === 'th') {
        const cell = makeNode(name, attrs);
        appendNode(currentId(), cell);
        openElement(cell);
        action.push(`inserted <${name}>`);
        setMode('in cell', index, action);
        return action;
      }
      setMode('in table', index, action);
      return handleStart(token, index);
    }

    if (mode === 'in cell') {
      if (name === 'td' || name === 'th' || name === 'tr') {
        popTo(name === 'tr' ? 'tr' : (name === 'td' ? 'td' : 'th'), index, { silent: true });
        setMode(name === 'tr' ? 'in table body' : 'in row', index, action);
        return handleStart(token, index);
      }
      const node = makeNode(name, attrs);
      appendNode(currentId(), node);
      action.push(`inserted <${name}> in cell`);
      if (!VOID_ELEMENTS.has(name) && !token.selfClosing) openElement(node);
      return action;
    }

    if (mode === 'after body') {
      setMode('in body', index, action);
      return handleStart(token, index);
    }

    const node = makeNode(name, attrs);
    appendNode(currentId(), node);
    action.push(`inserted <${name}>`);
    if (!VOID_ELEMENTS.has(name) && !token.selfClosing) openElement(node);
    return action;
  }

  function handleEnd(token, index) {
    const name = token.name;
    const action = [];

    if (name === 'head') {
      popTo('head', index, { silent: true });
      setMode('after head', index, action);
      action.push('closed <head>');
      return action;
    }
    if (name === 'body') {
      popTo('body', index, { silent: true });
      setMode('after body', index, action);
      action.push('closed <body>');
      return action;
    }
    if (name === 'html') {
      setMode('after after body', index, action);
      action.push('closed <html>');
      return action;
    }
    if (name === 'p') {
      if (!hasOpen('p')) {
        const implied = makeNode('p');
        appendNode(currentId(), implied);
        add('IMPLIED_P_CLOSE', 'A <p> was inserted and closed for the stray close tag.', index);
      } else {
        popTo('p', index, { silent: true });
      }
      action.push('closed <p>');
      return action;
    }
    if (FORMATTING.has(name)) {
      const formattingIndex = activeFormatting.map((id) => nodes.get(id)?.tag).lastIndexOf(name);
      if (formattingIndex !== -1) activeFormatting.splice(formattingIndex, 1);
      const stackIndex = stack.map((id) => nodes.get(id)?.tag).lastIndexOf(name);
      if (stackIndex === -1 && formattingIndex === -1) {
        add('STRAY_END_TAG', `</${name}> had no matching open element and was ignored.`, index, { element: name });
        action.push(`ignored stray </${name}>`);
        return action;
      }
      if (stackIndex === -1) {
        add('MISNESTED_FORMATTING', `</${name}> did not match an open element on the stack.`, index, { element: name });
        let closest = -1;
        for (let i = stack.length - 1; i >= 0; i -= 1) {
          if (FORMATTING.has(nodes.get(stack[i])?.tag)) { closest = i; break; }
        }
        if (closest !== -1) stack.splice(closest);
      } else {
        if (stackIndex !== stack.length - 1) {
          const skipped = stack.slice(stackIndex + 1).map((id) => `<${nodes.get(id)?.tag}>`).join(', ');
          add('MISNESTED_FORMATTING', `</${name}> skipped over ${skipped} on the open-element stack.`, index, { element: name });
        }
        popTo(name, index, { silent: true });
      }
      action.push(`closed <${name}>`);
      return action;
    }
    if (name === 'td' || name === 'th') {
      popTo(name, index, { silent: true });
      setMode('in row', index, action);
      action.push(`closed <${name}>`);
      return action;
    }
    if (name === 'tr') {
      popTo('tr', index, { silent: true });
      setMode('in table body', index, action);
      action.push('closed <tr>');
      return action;
    }
    if (name === 'tbody' || name === 'thead' || name === 'tfoot') {
      popTo(name, index, { silent: true });
      setMode('in table', index, action);
      action.push(`closed <${name}>`);
      return action;
    }
    if (name === 'table') {
      popTo('table', index, { silent: true });
      setMode('in body', index, action);
      action.push('closed <table>');
      return action;
    }
    if (popTo(name, index, { silent: true })) {
      action.push(`closed <${name}>`);
      return action;
    }
    add('STRAY_END_TAG', `</${name}> had no matching open element and was ignored.`, index, { element: name });
    action.push(`ignored stray </${name}>`);
    return action;
  }

  function handleText(token, index) {
    const action = [];
    const value = token.value || '';
    const whitespace = !/\S/.test(value);
    if (RAW_TEXT.has(stack.map((id) => nodes.get(id)?.tag).at(-1)) || token.rawText) {
      const node = makeNode('#text', {}, { text: value });
      appendNode(currentId(), node);
      action.push('inserted raw text');
      return action;
    }
    if (!whitespace && activeFormatting.some((id) => !stack.includes(id))) {
      reconstructFormatting(index);
      action.push('reconstructed formatting');
    }
    if (!whitespace && ['in table', 'in table body', 'in row'].includes(mode)) {
      const node = makeNode('#text', {}, { text: value });
      foster(node, index);
      action.push('foster-parented text');
      return action;
    }
    const node = makeNode('#text', {}, { text: value });
    appendNode(currentId(), node);
    action.push('inserted text');
    return action;
  }

  function record(token, index, action) {
    if (steps.length >= MAX_STEPS) return;
    steps.push({
      index,
      token: {
        type: token.type,
        name: token.name || null,
        value: String(token.value || '').replace(/\s+/g, ' ').trim().slice(0, 120),
        start: token.start,
        end: token.end,
      },
      modeBefore: token._modeBefore,
      modeAfter: mode,
      action: [...new Set(action)].join(' · ') || 'no mutation',
      stack: stack.map((id) => {
        const node = nodes.get(id);
        return `<${node.tag}${node.attrs?.id ? ` id="${node.attrs.id}"` : ''}>`;
      }),
      activeFormatting: activeFormatting.map((id) => nodes.get(id)?.tag || '?'),
      tree: treeToText(root, nodes),
    });
  }

  for (const [index, token] of tokens.entries()) {
    if (index >= MAX_TOKENS) {
      add('TOKEN_CAP', 'Only the first 600 tokens were stepped through.', index);
      break;
    }
    let action = [];
    token._modeBefore = mode;
    if (token.type === 'doctype') {
      add('DOCTYPE', 'A doctype was found; the parser uses standards mode.', index);
      action.push('doctype');
      setMode('before html', index, action);
    } else if (token.type === 'comment') {
      const node = makeNode('#comment', {}, { text: token.value });
      appendNode(currentId(), node);
      action.push('inserted comment');
      add('COMMENT', 'A comment node was inserted.', index);
    } else if (token.type === 'start') {
      action = handleStart(token, index);
    } else if (token.type === 'end') {
      action = handleEnd(token, index);
    } else if (token.type === 'text') {
      action = handleText(token, index);
    }
    record(token, index, action);
  }

  if (steps.length >= MAX_STEPS && tokens.length > MAX_STEPS) {
    add('STEP_CAP', 'Only the first 600 steps are shown.', MAX_STEPS - 1);
  }

  for (const id of stack) {
    const node = nodes.get(id);
    if (!node || ['html', 'body'].includes(node.tag)) continue;
    add('UNCLOSED_ELEMENT', `<${node.tag}> was still open at the end of the source.`, tokens.length - 1, { element: node.tag });
  }

  const unique = [];
  const seen = new Set();
  for (const item of diagnostics) {
    const key = `${item.code}|${item.token}|${item.message}`;
    if (!seen.has(key)) {
      seen.add(key);
      unique.push(item);
    }
  }
  unique.sort((a, b) => ({ error: 0, warning: 1, info: 2 }[a.severity] ?? 3) - ({ error: 0, warning: 1, info: 2 }[b.severity] ?? 3) || (a.token || 0) - (b.token || 0));

  return {
    source,
    tokens,
    steps,
    tree: treeToText(root, nodes, 12, 160),
    treeNodes: nodeCount,
    diagnostics: unique,
    counts: unique.reduce((acc, item) => {
      acc[item.severity] = (acc[item.severity] || 0) + 1;
      return acc;
    }, { error: 0, warning: 0, info: 0 }),
    finalStack: stack.map((id) => nodes.get(id)?.tag),
  };
}

export function buildReport(analysis) {
  const lines = [];
  lines.push('# Parsewright tree-construction report');
  lines.push('');
  lines.push(`Tokens: ${analysis.tokens.length}`);
  lines.push(`Steps: ${analysis.steps.length}`);
  lines.push(`Tree nodes: ${analysis.treeNodes}`);
  lines.push('');
  lines.push('## Tree');
  lines.push('```');
  lines.push(analysis.tree);
  lines.push('```');
  lines.push('');
  lines.push(`Findings: ${analysis.counts.error} error, ${analysis.counts.warning} warning, ${analysis.counts.info} info`);
  lines.push('');
  for (const item of analysis.diagnostics) {
    const where = item.token ? ` (token ${item.token})` : '';
    lines.push(`- [${item.severity}] ${item.code}${where}: ${item.message}`);
  }
  lines.push('');
  lines.push('Generated locally by Parsewright. This is a teaching parser, not a WHATWG conformance implementation.');
  return lines.join('\n');
}

export const SAMPLES = [
  {
    id: 'implied',
    name: 'Implied structure',
    description: 'A fragment with no html, head, or body tags. Watch the parser insert them.',
    html: '<p>Hello from a fragment.</p>\n<p>Each paragraph is a separate tree node.</p>',
  },
  {
    id: 'table',
    name: 'Table rescue',
    description: 'A div and stray text inside a table are foster-parented before it; rows gain an implicit tbody.',
    html: '<table>\n  <div>stray</div>\n  <tr><td>Oak shelf</td><td>12</td></tr>\n  loose text\n</table>',
  },
  {
    id: 'formatting',
    name: 'Misnested formatting',
    description: 'Bold and italic close in the wrong order, triggering formatting recovery.',
    html: '<p><b>Bold <i>italic</b> trailing</i> tail</p>',
  },
  {
    id: 'raw',
    name: 'Raw text',
    description: 'A style rule and a textarea containing markup. The angle brackets are text, not tags.',
    html: '<style>.card > strong { color: red; }</style>\n<textarea><p>not a paragraph</p></textarea>\n<p>after the raw text</p>',
  },
  {
    id: 'duplicates',
    name: 'Duplicate attributes',
    description: 'Repeated id and class attributes, plus an unmatched close tag.',
    html: '<div id="first" id="second" class="a" class="b">\n  <span>kept the first id</span>\n</div>\n</em>',
  },
];

export function getSample(id) {
  return SAMPLES.find((sample) => sample.id === id) || SAMPLES[0];
}
