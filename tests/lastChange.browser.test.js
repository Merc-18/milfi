import assert from 'node:assert/strict';
import test from 'node:test';
import { Buffer } from 'node:buffer';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import process from 'node:process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'vite';
import { chromiumPath, openBrowser } from './helpers/chromium.js';
import { APPROVED_ACCESS } from '../src/domain/access.js';
import { limaStamp } from '../src/presentation/lastChange.js';

// Header "Última modificación" in a real browser, with invented data and a fake
// audit answer (tests/harness): who and when, distinct from the build stamp.
const at = '2026-11-30T14:27:00.000Z';
const change = (actor, module, occurredAt = at) => ({ ok: true, change: { occurredAt, actor, module } });
const base = { householdId: 'last-change-household', fiorella: { ok: true, records: [], goals: [] }, control: { ok: true, records: [] } };
const WIDTHS = [320, 390, 768, 834, 1280, 1440, 1920];

test('header: last change of Milton or Fiorella, states, updates after saving and from another device', { timeout: 120000 }, async context => {
  const profile = await mkdtemp(join(tmpdir(), 'milfi-last-change-'));
  const server = await createServer({ envDir: new URL('./fixtures/no-env/', import.meta.url).pathname, logLevel: 'error',
    server: { host: '127.0.0.1', port: 0, hmr: false } });
  let browser;
  try {
    await server.listen();
    browser = await openBrowser(await chromiumPath(), profile);
    await browser.page('Page.navigate', { url: `http://127.0.0.1:${server.httpServer.address().port}/tests/harness/persisted.html` });
    await browser.waitFor('typeof window.mountMilfi === "function"');
    const size = width => browser.page('Emulation.setDeviceMetricsOverride', { width, height: 800, deviceScaleFactor: 1, mobile: width < 768 });
    const mount = async (identity, lastChange, path = '/') => {
      const options = { fixture: { ...base, lastChange }, identity, access: APPROVED_ACCESS[identity], path, period: '2026-11' };
      await browser.evaluate(`window.mountMilfi(${JSON.stringify(options)})`);
      await browser.waitFor('!!document.querySelector("h1") && !document.body.textContent.includes("Cargando")');
      await browser.waitFor('document.querySelector("[data-testid=last-change]")?.dataset.state !== "loading"');
    };
    const value = () => browser.evaluate('document.querySelector("[data-testid=last-change-value]")?.textContent ?? null');
    const header = () => browser.evaluate('document.querySelector("header").textContent');
    const capture = async name => {
      if (!process.env.MILFI_CAPTURE_DIR) return;
      await mkdir(process.env.MILFI_CAPTURE_DIR, { recursive: true });
      const width = await browser.evaluate('innerWidth');
      const height = await browser.evaluate('Math.ceil(document.querySelector("header").getBoundingClientRect().bottom) + 16');
      const { data } = await browser.page('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width, height, scale: 1 } });
      await writeFile(join(process.env.MILFI_CAPTURE_DIR, name), Buffer.from(data, 'base64'));
    };

    await context.test('Milton and Fiorella by name, in Peru time, apart from the build stamp', async () => {
      await mount('milton', change('milton', 'control-mf'));
      assert.equal(await value(), `Milton · ${limaStamp(at)}`);
      assert.equal(await value(), 'Milton · 30/11/2026 · 09:27');
      const label = await browser.evaluate('document.querySelector("[data-testid=last-change]").title');
      assert.equal(label, 'Última modificación: Milton, 30/11/2026 · 09:27 (hora de Perú), en Control M&F');
      const build = await browser.evaluate('document.querySelector("[data-testid=build-stamp]").textContent');
      assert.match(build, /Compilación/); assert.doesNotMatch(build, /09:27|Milton/);
      for (const width of [390, 1280]) { await size(width); await capture(`cabecera-milton-${width}.png`); }
      await mount('fiorella', change('fiorella', 'fiorella'));
      assert.equal(await value(), 'Fiorella · 30/11/2026 · 09:27');
      await capture('cabecera-fiorella-1280.png');
    });

    await context.test('no events, unknown actor and a failed read never invent a name or a date', async () => {
      await mount('milton', { ok: true, change: null });
      assert.equal(await value(), 'Sin cambios');
      await capture('cabecera-sin-cambios.png');
      await mount('milton', change(null, 'control-mf'));
      assert.equal(await value(), '30/11/2026 · 09:27');
      await mount('milton', { ok: false, errors: ['NETWORK'] });
      assert.equal(await value(), 'No disponible');
      await capture('cabecera-error.png');
      assert.doesNotMatch(await header(), /[0-9a-f]{8}-[0-9a-f]{4}-|@/i);
    });

    await context.test('a saved Control movement updates it; a change from another device appears on return', async () => {
      await size(1280);
      await mount('milton', change('fiorella', 'fiorella'), '/control');
      const click = text => browser.evaluate(`Array.from(document.querySelectorAll('button'))
        .find(button => button.textContent === ${JSON.stringify(text)}).click()`);
      const fill = (id, text) => browser.evaluate(`(() => { const el = document.getElementById(${JSON.stringify(id)});
        Object.getOwnPropertyDescriptor(el.constructor.prototype, 'value').set.call(el, ${JSON.stringify(text)});
        el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); })()`);
      await click('Registrar movimiento'); await browser.waitFor('!!document.getElementById("control-amount")');
      await browser.evaluate('document.getElementById("control-purpose-expenses").click()');
      await fill('control-contribution-type', 'habitual'); await fill('control-amount', '10'); await fill('control-date', '2026-11-30');
      const before = await value();
      await browser.evaluate('document.querySelector(\'form[aria-label="Movimiento de Control"]\').requestSubmit()');
      await browser.waitFor('!document.querySelector("dialog[open]")');
      await browser.waitFor(`document.querySelector("[data-testid=last-change-value]")?.textContent.startsWith("Milton · ")`);
      assert.notEqual(await value(), before);
      // Another device saved later: returning to the window reloads the modules.
      await browser.evaluate(`window.setLastChange(${JSON.stringify(change('fiorella', 'fiorella', '2026-12-01T15:05:00.000Z'))})`);
      await browser.evaluate('window.refreshModules()');
      await browser.waitFor('document.querySelector("[data-testid=last-change-value]")?.textContent === "Fiorella · 01/12/2026 · 10:05"');
    });

    await context.test('the header fits from 320 to 1920 px: short lines, logo and navigation intact', async () => {
      await mount('fiorella', change('fiorella', 'fiorella'));
      for (const width of WIDTHS) {
        await size(width);
        const layout = await browser.evaluate(`(() => { const bar = document.querySelector('header > div');
          const stamps = document.querySelector('[data-testid=build-stamp]').parentElement; const logo = document.querySelector('header img');
          const lines = Array.from(stamps.children).reduce((sum, el) => sum + Math.round(el.getBoundingClientRect().height
            / parseFloat(getComputedStyle(el).lineHeight)), 0);
          return { fits: bar.scrollWidth <= bar.clientWidth && document.documentElement.scrollWidth <= innerWidth, lines,
            logo: [logo.getBoundingClientRect().width, logo.getBoundingClientRect().height],
            nav: !!document.querySelector('nav[aria-label="Módulos de MilFi"]').offsetParent,
            access: document.querySelector('a[href="/acceso"]').getBoundingClientRect().height }; })()`);
        // Two lines; on the smallest phones "Versión" may take a third, never a broken label.
        assert.deepEqual([layout.fits, layout.lines <= (width < 390 ? 3 : 2), layout.logo], [true, true, [32, 32]], `${width}: ${JSON.stringify(layout)}`);
        assert.equal(layout.nav, width >= 768, `${width}: desktop navigation`);
        assert.ok(layout.access >= 44, `${width}: Acceso is a 44 px target`);
        await capture(`cabecera-${width}.png`);
      }
      assert.deepEqual(browser.exceptions, []);
    });
  } finally {
    if (browser) await browser.close();
    await server.close();
    await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
});
