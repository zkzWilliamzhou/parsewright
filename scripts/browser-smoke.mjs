import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const port = 4186;
const server = spawn(process.execPath, ['scripts/serve.mjs'], {
  cwd: root,
  env: { ...process.env, PORT: String(port) },
  stdio: 'ignore',
});
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
for (let i = 0; i < 40; i += 1) {
  try {
    if ((await fetch(`http://127.0.0.1:${port}/`)).ok) break;
  } catch {}
  await wait(100);
}

const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: true,
});
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
const consoleErrors = [];
page.on('console', (message) => {
  if (message.type() === 'error') consoleErrors.push(message.text());
});
page.on('pageerror', (error) => consoleErrors.push(error.message));
const results = [];
function check(name, condition, detail = '') {
  results.push({ name, ok: Boolean(condition), detail });
  if (!condition) throw new Error(`${name}${detail ? `: ${detail}` : ''}`);
}

try {
  await page.goto(`http://127.0.0.1:${port}/`, { waitUntil: 'networkidle' });
  check('document title', (await page.title()).includes('Parsewright'));
  const tokenCount = await page.locator('.token-row').count();
  check('token stream renders', tokenCount > 5, String(tokenCount));
  check('step output is populated', (await page.locator('#step-output').innerText()).includes('/'), await page.locator('#step-output').innerText());
  check('teaching tree starts with document', (await page.locator('#teach-tree').innerText()).includes('#document'));
  check('browser tree has html', (await page.locator('#browser-tree').innerText()).includes('html'));

  await page.locator('#step-slider').fill('3');
  await page.waitForTimeout(50);
  const stepText = await page.locator('#step-output').innerText();
  check('slider changes step', stepText.startsWith('4 /'), stepText);
  check('action card updates', (await page.locator('#current-action').innerText()).includes('Token 4'));

  await page.click('#next-button');
  check('next button advances', (await page.locator('#step-output').innerText()).startsWith('5 /'));
  await page.click('#prev-button');
  check('prev button goes back', (await page.locator('#step-output').innerText()).startsWith('4 /'));

  await page.selectOption('#sample-select', 'table');
  await page.waitForFunction(() => document.querySelector('#status')?.textContent.includes('Parsed'), null, { timeout: 5000 });
  const tableFindings = await page.locator('#diagnostics-list').innerText();
  check('table sample reports foster parenting', tableFindings.includes('FOSTER_PARENTING'), tableFindings.slice(0, 240));
  check('table sample reports implied tbody', tableFindings.includes('IMPLIED_TBODY'));

  await page.selectOption('#sample-select', 'formatting');
  await page.waitForFunction(() => document.querySelector('#status')?.textContent.includes('Parsed'), null, { timeout: 5000 });
  check('formatting sample reports recovery', (await page.locator('#diagnostics-list').innerText()).includes('MISNESTED_FORMATTING'));

  await page.selectOption('#sample-select', 'implied');
  await page.waitForFunction(() => document.querySelector('#status')?.textContent.includes('Parsed'), null, { timeout: 5000 });
  await page.screenshot({ path: 'docs/evidence/parsewright-desktop.png', fullPage: false });
  await page.setViewportSize({ width: 390, height: 844 });
  await wait(200);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1);
  check('no horizontal overflow at 390px', !overflow);
  await page.screenshot({ path: 'docs/evidence/parsewright-mobile.png', fullPage: false });
  await page.setViewportSize({ width: 1440, height: 1000 });
  await wait(200);

  const payload = '<!doctype html><html><head><meta http-equiv="refresh" content="0;url=https://example.com/"><style>body{color:#000}</style></head><body onload="parent.__pwpwn=true"><script>parent.__pwpwn=true</script><img src="https://example.com/x.png" onerror="parent.__pwpwn=true"><p>Probe</p></body></html>';
  await page.fill('#html-input', payload);
  await page.click('#parse-button');
  await page.waitForFunction(() => document.querySelector('#status')?.textContent.includes('Parsed'), null, { timeout: 5000 });
  await wait(250);
  check('script and handlers do not execute', !(await page.evaluate(() => Boolean(window.__pwpwn))));
  const csp = await page.locator('#preview-frame').evaluate((iframe) => iframe.contentDocument?.querySelector('meta[http-equiv="Content-Security-Policy"]')?.getAttribute('content') || '');
  check('preview CSP blocks scripts', /script-src 'none'/.test(csp), csp);
  const refreshed = await page.locator('#preview-frame').evaluate((iframe) => [...iframe.contentDocument.querySelectorAll('meta')].some((meta) => (meta.getAttribute('http-equiv') || '').toLowerCase() === 'refresh'));
  check('meta refresh removed', !refreshed);

  await page.click('#method-button');
  check('method dialog opens', await page.locator('#method-dialog').evaluate((el) => el.open));
  await page.click('#close-method');
  check('method dialog closes', !(await page.locator('#method-dialog').evaluate((el) => el.open)));

  const unlabeled = await page.evaluate(() => {
    const controls = [...document.querySelectorAll('button, input, select, textarea')];
    return controls.filter((el) => el.offsetParent !== null).filter((el) => {
      if (el.getAttribute('aria-label') || el.getAttribute('aria-labelledby')) return false;
      if (el.id && document.querySelector(`label[for="${CSS.escape(el.id)}"]`)) return false;
      if (el.closest('label')) return false;
      return !(el.textContent || '').trim();
    }).map((el) => el.id || el.outerHTML.slice(0, 80));
  });
  check('visible controls have accessible names', unlabeled.length === 0, JSON.stringify(unlabeled));

  const unexpected = consoleErrors.filter((message) => !/Content Security Policy|ERR_BLOCKED_BY_CSP/.test(message));
  check('no unexpected console errors', unexpected.length === 0, unexpected.join(' | '));
  console.log(JSON.stringify({ ok: true, checks: results, consoleErrors }, null, 2));
} catch (error) {
  console.error(JSON.stringify({ ok: false, error: error.message, checks: results, consoleErrors }, null, 2));
  await page.screenshot({ path: 'docs/evidence/parsewright-failure.png', fullPage: false }).catch(() => {});
  process.exitCode = 1;
} finally {
  await browser.close();
  server.kill();
}
