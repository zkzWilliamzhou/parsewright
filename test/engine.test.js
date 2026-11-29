import test from 'node:test';
import assert from 'node:assert/strict';
import { SAMPLES, buildReport, getSample, teachParse, tokenizeHtml } from '../src/engine.js';

const parse = (html) => teachParse(html);
const codes = (analysis) => analysis.diagnostics.map((item) => item.code);

test('tokenizer records offsets and attributes', () => {
  const tokens = tokenizeHtml('<div id="a"><span>Hi</span></div>');
  assert.equal(tokens[0].type, 'start');
  assert.equal(tokens[0].attrs.id, 'a');
  assert.equal(tokens[1].name, 'span');
  assert.equal(tokens[2].value, 'Hi');
  assert.equal(tokens[3].type, 'end');
  assert.ok(tokens[0].start === 0 && tokens[0].end === 12);
});

test('tokenizer treats style content as raw text', () => {
  const tokens = tokenizeHtml('<style>.a > b { color: red }</style>');
  assert.ok(tokens.some((token) => token.type === 'text' && token.rawText && token.value.includes('>')));
  assert.ok(!tokens.some((token) => token.type === 'start' && token.name === 'b'));
});

test('implied html, head, and body are inserted for a fragment', () => {
  const analysis = parse(getSample('implied').html);
  assert.ok(codes(analysis).includes('IMPLIED_HTML'));
  assert.ok(codes(analysis).includes('IMPLIED_HEAD'));
  assert.ok(codes(analysis).includes('IMPLIED_BODY'));
  assert.match(analysis.tree, /html/);
  assert.match(analysis.tree, /body/);
});

test('every token produces a step with mode, stack, action, and tree', () => {
  const analysis = parse('<p>Hello</p>');
  assert.equal(analysis.steps.length, analysis.tokens.length);
  for (const step of analysis.steps) {
    assert.ok(step.modeBefore && step.modeAfter);
    assert.ok(Array.isArray(step.stack));
    assert.ok(step.action.length > 0);
    assert.match(step.tree, /#document/);
  }
});

test('table sample foster-parents stray content', () => {
  const analysis = parse(getSample('table').html);
  assert.ok(codes(analysis).includes('FOSTER_PARENTING'));
  const foster = analysis.diagnostics.filter((item) => item.code === 'FOSTER_PARENTING');
  assert.ok(foster.length >= 2);
  assert.ok(codes(analysis).includes('IMPLIED_TBODY'));
});

test('table foster parenting happens before the table in tree order', () => {
  const analysis = parse('<table><div>stray</div><tr><td>x</td></tr></table>');
  const divIndex = analysis.tree.indexOf('div');
  const tableIndex = analysis.tree.indexOf('table');
  assert.ok(divIndex !== -1 && tableIndex !== -1 && divIndex < tableIndex);
});

test('misnested formatting triggers recovery', () => {
  const analysis = parse(getSample('formatting').html);
  assert.ok(codes(analysis).includes('MISNESTED_FORMATTING'));
  assert.ok(codes(analysis).includes('FORMATTING_RECONSTRUCTION'));
});

test('raw text sample does not create p inside textarea', () => {
  const analysis = parse(getSample('raw').html);
  assert.ok(codes(analysis).includes('RAW_TEXT'));
  assert.match(analysis.tree, /textarea/);
  assert.match(analysis.tree, /not a paragraph/);
  const textareaTokens = analysis.tokens.filter((token) => token.start >= analysis.tokens.find((item) => item.name === 'textarea' && item.type === 'start').start && token.end <= analysis.tokens.find((item) => item.name === 'textarea' && item.type === 'end').end);
  assert.ok(!textareaTokens.some((token) => token.type === 'start' && token.name === 'p'));
});

test('duplicate attributes are reported', () => {
  const analysis = parse(getSample('duplicates').html);
  assert.ok(codes(analysis).includes('DUPLICATE_ATTRIBUTE'));
  const item = analysis.diagnostics.find((entry) => entry.code === 'DUPLICATE_ATTRIBUTE');
  assert.match(item.message, /id/);
});

test('stray end tag is reported', () => {
  const analysis = parse(getSample('duplicates').html);
  assert.ok(codes(analysis).includes('STRAY_END_TAG'));
});

test('paragraph is implicitly closed before a block element', () => {
  const analysis = parse('<p>one<div>two</div>');
  assert.ok(codes(analysis).includes('IMPLIED_P_CLOSE'));
});

test('unclosed elements are reported at the end', () => {
  const analysis = parse('<ul><li>one<li>two');
  assert.ok(codes(analysis).includes('UNCLOSED_ELEMENT'));
});

test('doctype and comments produce nodes and findings', () => {
  const analysis = parse('<!doctype html><!-- note --><p>x</p>');
  assert.ok(codes(analysis).includes('DOCTYPE'));
  assert.ok(codes(analysis).includes('COMMENT'));
  assert.match(analysis.tree, /#comment/);
});

test('empty source is handled without throwing', () => {
  const analysis = parse('');
  assert.equal(analysis.steps.length, 0);
  assert.match(analysis.tree, /#document/);
});

test('oversized input is capped deterministically', () => {
  const html = '<p>x</p>'.repeat(900);
  const analysis = parse(html);
  assert.ok(codes(analysis).includes('TOKEN_CAP'));
  assert.ok(analysis.steps.length <= 600);
  const again = parse(html);
  assert.equal(analysis.steps.length, again.steps.length);
});

test('report includes tree, counts, and rule codes', () => {
  const analysis = parse(getSample('table').html);
  const report = buildReport(analysis);
  assert.match(report, /# Parsewright tree-construction report/);
  assert.match(report, /FOSTER_PARENTING/);
  assert.match(report, /## Tree/);
  assert.doesNotMatch(report, /undefined/);
});

test('all samples are non-empty and named', () => {
  assert.equal(SAMPLES.length, 5);
  for (const sample of SAMPLES) {
    assert.ok(sample.html.length > 30);
    assert.ok(sample.name.length > 3);
    assert.ok(sample.description.length > 30);
  }
});
