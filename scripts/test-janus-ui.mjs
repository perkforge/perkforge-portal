// Presentation-only QA. No Portal server, session, or identity.
import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';

const runtime = new URL('../janus-runtime/', import.meta.url);
const source = await readFile(new URL('index.html', runtime), 'utf8');
const nav = /<nav aria-label="Portal">.*?<\/nav>/s;
const sessionScript = '<script type="module" src="session.mjs"></script>';
assert.match(source, nav);
assert.ok(source.includes(sessionScript));
const fixture = source.replace(nav, '<p>Local synthetic fixture — no sign-in or session</p>').replace(sessionScript, '').replace('<main inert>', '<main>');
const assets = new Map([['/fixture/', ['text/html; charset=utf-8', fixture]]]);
for (const name of ['style.css', 'app.mjs', 'fixture.mjs', 'model.mjs', 'workspace.mjs', 'workspace-model.mjs']) {
  assets.set(`/fixture/${name}`, [name.endsWith('.css') ? 'text/css' : 'text/javascript', await readFile(new URL(name, runtime))]);
}
const server = createServer((req, res) => {
  const asset = req.method === 'GET' && assets.get(req.url);
  if (!asset) { res.writeHead(404).end(); return; }
  res.writeHead(200, {'Content-Type': asset[0], 'Cache-Control': 'no-store'}).end(asset[1]);
});
let browser;
const failures = [];
let passed = 0;
async function check(label, fn) {
  try { await fn(); passed++; console.log(`PASS ${label}`); }
  catch (error) { failures.push(label); console.error(`FAIL ${label}: ${error.message}`); }
}
try {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = `http://127.0.0.1:${server.address().port}`;
  browser = await chromium.launch({headless: true});
  const context = await browser.newContext({serviceWorkers: 'block', acceptDownloads: true});
  const blocked = [];
  await context.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin === origin && route.request().method() === 'GET' && assets.has(url.pathname)) return route.continue();
    blocked.push(url.pathname);
    return route.abort();
  });
  const page = await context.newPage();
  page.setDefaultTimeout(5000);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  for (const width of [320, 390, 768, 1280, 2560, 3440, 4400]) {
    await check(`render / HOLD / overflow / resize controls at ${width}px`, async () => {
      await page.setViewportSize({width, height: 1000});
      await page.goto(`${origin}/fixture/`);
      await page.getByRole('heading', {name: 'Local fixture plan', exact: true}).waitFor();
      assert.match(await page.locator('#decision-card').textContent(), /HOLD/);
      const overview = page.locator('#crew-overview');
      assert.ok(await overview.isVisible());
      assert.match(await overview.innerText(), /Backlog status.*Synthetic/s);
      assert.match(await overview.innerText(), /Observed execution.*Unknown/s);
      assert.match(await overview.innerText(), /Decision state.*HOLD/s);
      assert.match(await overview.innerText(), /Verified owner actions.*0/s);
      assert.equal(await page.locator('#decision-card').isVisible(), false);
      const disclosure = page.locator('#decision-details > summary');
      if (width < 768) await disclosure.click();
      else { await disclosure.focus(); await page.keyboard.press('Enter'); }
      assert.ok(await page.locator('#decision-card').isVisible());
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `expanded page overflow at ${width}`);
      await disclosure.click();
      assert.equal(await page.locator('#decision-card').isVisible(), false);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `page overflow at ${width}`);
      for (const id of ['canvas', 'pane']) assert.equal(await page.locator(`#${id}-width`).isDisabled(), width < 768);
    });
  }
  await check('keyboard switches workflow and retains HOLD', async () => {
    await page.locator('#upgrade-mode').focus();
    await page.keyboard.press('Tab');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'install-mode');
    await page.keyboard.press('Enter');
    assert.equal(await page.locator('#install-mode').getAttribute('aria-pressed'), 'true');
    assert.match(await page.locator('#decision-card').textContent(), /Context: install/);
    assert.match(await page.locator('#decision-card').textContent(), /HOLD/);
  });
  await check('pane reorder', async () => {
    const order = () => page.locator('#janus-panes > section').evaluateAll(nodes => nodes.map(n => n.dataset.pane));
    const before = await order();
    await page.getByRole('button', {name: 'Move Local fixture plan later', exact: true}).click();
    assert.deepEqual(await order(), [before[1], before[0], ...before.slice(2)]);
    assert.ok(await page.getByRole("button", {name: "Move Local fixture plan later", exact: true}).evaluate(e => e === document.activeElement));
  });
  await check('task selectors have names and retain keyboard focus', async () => {
    const owner = page.getByRole('combobox', {name: 'Task 1 owner', exact: true});
    await owner.focus();
    await owner.selectOption('Independent verifier');
    assert.ok(await owner.evaluate(e => e === document.activeElement));
    const status = page.getByRole('combobox', {name: 'Task 1 status', exact: true});
    await status.focus();
    await status.selectOption('Review requested');
    assert.ok(await status.evaluate(e => e === document.activeElement));
  });
  const syntheticTitle = 'SYNTHETIC MEMORY ONLY';
  await check('synthetic text remains in memory', async () => {
    const field = page.getByRole('textbox', {name: 'Synthetic-only plan title', exact: true});
    await field.fill(syntheticTitle);
    await field.press('Tab');
    assert.equal(await field.inputValue(), syntheticTitle);
    assert.ok(!await page.evaluate(text => JSON.stringify(localStorage).includes(text), syntheticTitle));
  });
  await check('fixture export filename and contents', async () => {
    const pending = page.waitForEvent('download');
    await page.getByRole('button', {name: 'Export fixture plan', exact: true}).click();
    const download = await pending;
    assert.equal(download.suggestedFilename(), 'janus-demo-plan.json');
    const text = await readFile(await download.path(), 'utf8');
    const data = JSON.parse(text);
    assert.equal(data.realm, 'fixture');
    assert.equal(data.simulated, true);
    assert.deepEqual(Object.keys(data).sort(), ['order', 'realm', 'schema', 'simulated', 'workflow']);
    assert.ok(!text.includes(syntheticTitle));
    await download.delete();
  });
  await check('no page or console errors and no blocked requests', async () => {
    assert.deepEqual(errors, []);
    assert.deepEqual(blocked, []);
  });
  console.log(`Janus presentation fixture: ${passed}/${passed + failures.length} checks passed.`);
  assert.deepEqual(failures, []);
} finally {
  try { await browser?.close(); }
  finally { if (server.listening) await new Promise(resolve => server.close(resolve)); }
}