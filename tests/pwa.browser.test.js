import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { preview } from 'vite';
import { chromiumPath, openBrowser } from './helpers/chromium.js';

// Installable app and offline shell, on the built app in demo mode (no Supabase,
// invented data only). Offline is Chromium's network emulation; installation is a
// synthetic beforeinstallprompt. Neither is a real phone: see docs for limits.
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';

test('pwa: manifest, icons, service worker, offline shell and installation states', { timeout: 120000 }, async () => {
  const profile = await mkdtemp(join(tmpdir(), 'milfi-pwa-test-'));
  let app;
  let browser;
  try {
    app = await preview({ preview: { host: '127.0.0.1', port: 0 }, logLevel: 'error' });
    const origin = `http://127.0.0.1:${app.httpServer.address().port}`;
    browser = await openBrowser(await chromiumPath(), profile);
    const network = offline => browser.page('Network.emulateNetworkConditions', { offline, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
    const go = async path => { await browser.page('Page.navigate', { url: origin + path }); await browser.waitFor('!!document.querySelector("header nav")'); };
    const text = () => browser.evaluate('document.body.innerText');

    // Manifest and icons: valid JSON, every icon exists with its declared size and type.
    await go('/');
    const manifest = await browser.evaluate(`(async () => {
      const href = document.querySelector('link[rel=manifest]').href;
      const json = await (await fetch(href)).json();
      const icons = await Promise.all(json.icons.map(async icon => { const response = await fetch(new URL(icon.src, href));
        const bitmap = await createImageBitmap(await response.blob());
        return { ...icon, status: response.status, type: response.headers.get('content-type'), actual: bitmap.width + 'x' + bitmap.height }; }));
      const apple = document.querySelector('link[rel=apple-touch-icon]');
      const appleResponse = await fetch(apple.href);
      const appleBitmap = await createImageBitmap(await appleResponse.blob());
      const favicon = await fetch(document.querySelector('link[rel=icon]').href);
      return { json, icons, apple: { status: appleResponse.status, size: appleBitmap.width + 'x' + appleBitmap.height }, favicon: favicon.status };
    })()`);
    assert.deepEqual([manifest.json.id, manifest.json.start_url, manifest.json.scope, manifest.json.display, manifest.json.lang],
      ['/', '/', '/', 'standalone', 'es-PE']);
    assert.equal(manifest.json.name, 'MilFi — Finanzas M&F');
    assert.equal(manifest.json.short_name, 'MilFi');
    assert.match(manifest.json.description, /Milton y Fiorella/);
    assert.equal(manifest.json.theme_color, '#FDFAF7');
    for (const icon of manifest.icons) {
      assert.equal(icon.status, 200, icon.src);
      assert.match(icon.type, /image\/png/, icon.src);
      assert.equal(icon.actual, icon.sizes, `${icon.src} declares ${icon.sizes}`);
    }
    assert.ok(manifest.icons.some(icon => icon.purpose === 'maskable'));
    assert.ok(manifest.icons.some(icon => icon.purpose === 'any' && icon.sizes === '512x512'));
    assert.deepEqual(manifest.apple, { status: 200, size: '180x180' });
    assert.equal(manifest.favicon, 200);

    // One service worker, controlling the page; its caches hold only this origin's static files.
    await browser.waitFor('navigator.serviceWorker.controller !== null');
    const caches = await browser.evaluate(`(async () => {
      const registrations = await navigator.serviceWorker.getRegistrations();
      const urls = [];
      for (const name of await caches.keys()) for (const request of await (await caches.open(name)).keys()) urls.push(request.url);
      return { registrations: registrations.length, urls };
    })()`);
    assert.equal(caches.registrations, 1);
    assert.ok(caches.urls.some(url => new URL(url).pathname === '/index.html'), JSON.stringify(caches.urls));
    for (const url of caches.urls) {
      assert.ok(url.startsWith(origin), `only same-origin files are cached: ${url}`);
      assert.match(new URL(url).pathname, /^\/(index\.html|assets\/.+\.(js|css)|manifest\.webmanifest|pwa-.+\.png|apple-touch-icon\.png)$/, url);
    }

    // Offline: the shell loads from the service worker, financial data are hidden.
    await network(true);
    await browser.waitFor('document.querySelector("[data-testid=connection-notice]")?.dataset.status === "offline"');
    assert.equal(await browser.evaluate('document.querySelector("[data-testid=financial-content]").hidden'), true);
    // Headless Chromium reports navigator.onLine = true on a document loaded under its
    // offline emulation (a real offline device reports false), so the reload pins it.
    const pinned = await browser.page('Page.addScriptToEvaluateOnNewDocument', { source: 'Object.defineProperty(Navigator.prototype, "onLine", { get: () => false })' });
    await browser.page('Page.reload');
    await browser.waitFor('!!document.querySelector("header nav") && !!document.querySelector("[data-testid=connection-notice]")');
    assert.match(await text(), /Sin conexión a Internet/);
    assert.match(await text(), /necesitas conexión a Internet para consultar tus finanzas y guardar cambios/);
    assert.doesNotMatch(await text(), /Te queda por gastar|Tareas pendientes/, 'no financial figure is shown offline');
    assert.equal(await browser.evaluate('document.documentElement.scrollWidth <= innerWidth'), true);
    await browser.page('Page.removeScriptToEvaluateOnNewDocument', { identifier: pinned.identifier });
    await network(false);
    await go('/fiorella/gastos');
    await browser.waitFor('document.querySelector("[data-testid=financial-content]").hidden === false');
    await network(true);
    await browser.waitFor('document.querySelector("[data-testid=financial-content]").hidden === true');
    await network(false);
    await browser.waitFor('!document.querySelector("[data-testid=connection-notice]")');
    assert.equal(await browser.evaluate('document.querySelector("[data-testid=financial-content]").hidden'), false);

    // A form being typed in survives a connection loss, hidden and unsendable, and returns with its text.
    await go('/fiorella/metas');
    await browser.waitFor('!!Array.from(document.querySelectorAll("button")).find(button => button.textContent.includes("Nueva meta"))');
    await browser.evaluate('Array.from(document.querySelectorAll("button")).find(button => button.textContent.includes("Nueva meta")).click()');
    await browser.waitFor('!!document.querySelector("dialog[open] #goal-title")');
    await browser.evaluate(`(() => { const input = document.getElementById('goal-title');
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, 'Meta inventada');
      input.dispatchEvent(new Event('input', { bubbles: true })); })()`);
    await network(true);
    await browser.waitFor('!document.querySelector("dialog[open]") && document.querySelector("[data-testid=financial-content]").hidden');
    assert.equal(await browser.evaluate('document.getElementById("goal-title").value'), 'Meta inventada');
    await network(false);
    await browser.waitFor('!!document.querySelector("dialog[open] #goal-title")');
    assert.equal(await browser.evaluate('document.getElementById("goal-title").value'), 'Meta inventada');
    await browser.evaluate('document.querySelector("dialog[open] button[aria-label=Cerrar]").click()');

    // Acceso stays visible offline; installation follows the browser's own event.
    await go('/acceso');
    await browser.waitFor('!!document.querySelector("[data-testid=install-panel]")');
    // Chromium itself finds MilFi installable: no installability errors, and its own event already offers the button.
    assert.deepEqual((await browser.page('Page.getInstallabilityErrors')).installabilityErrors, []);
    await browser.waitFor('!!Array.from(document.querySelectorAll("[data-testid=install-panel] button")).find(button => button.textContent === "Instalar MilFi")');
    await browser.evaluate(`(() => { window.prompted = 0; const event = new Event('beforeinstallprompt', { cancelable: true });
      event.prompt = async () => { window.prompted += 1; }; event.userChoice = Promise.resolve({ outcome: 'dismissed' });
      window.dispatchEvent(event); window.offerPrevented = event.defaultPrevented; })()`);
    await browser.waitFor('!!Array.from(document.querySelectorAll("[data-testid=install-panel] button")).find(button => button.textContent === "Instalar MilFi")');
    assert.deepEqual(await browser.evaluate('[window.prompted, window.offerPrevented]'), [0, true], 'the dialog waits for a click');
    await browser.evaluate('Array.from(document.querySelectorAll("[data-testid=install-panel] button")).find(button => button.textContent === "Instalar MilFi").click()');
    await browser.waitFor('document.querySelector("[data-testid=install-panel]").textContent.includes("No se instaló")');
    assert.equal(await browser.evaluate('window.prompted'), 1);
    await browser.evaluate('window.dispatchEvent(new Event("appinstalled"))');
    await browser.waitFor('document.querySelector("[data-testid=install-panel]").textContent.includes("MilFi quedó instalada")');

    // Installed app (standalone): no invitation anywhere.
    const { identifier } = await browser.page('Page.addScriptToEvaluateOnNewDocument', { source: `{ const original = window.matchMedia.bind(window);
      window.matchMedia = query => query.includes('display-mode: standalone') ? { matches: true, media: query, addEventListener() {}, removeEventListener() {} } : original(query); }` });
    await go('/acceso');
    await browser.waitFor('document.querySelector("[data-testid=install-panel]")?.textContent.includes("Estás usando MilFi instalada")');
    await go('/');
    assert.equal(await browser.evaluate('!!document.querySelector("[data-testid=install-hint]")'), false);
    await browser.page('Page.removeScriptToEvaluateOnNewDocument', { identifier });

    // iPhone Safari: steps for "Añadir a pantalla de inicio", never an automatic install button.
    // Safari never fires beforeinstallprompt; Chromium would, so it is silenced here.
    await browser.page('Page.addScriptToEvaluateOnNewDocument', { source: 'addEventListener("beforeinstallprompt", event => event.stopImmediatePropagation(), true)' });
    await browser.page('Emulation.setUserAgentOverride', { userAgent: IPHONE, platform: 'iPhone' });
    await browser.page('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
    await go('/acceso');
    await browser.waitFor('document.querySelector("[data-testid=install-panel]")?.textContent.includes("Instalar MilFi en iPhone")');
    const panel = await browser.evaluate('document.querySelector("[data-testid=install-panel]").innerText');
    assert.match(panel, /Compartir[\s\S]*Añadir a pantalla de inicio[\s\S]*Añadir/);
    assert.equal(await browser.evaluate('document.querySelectorAll("[data-testid=install-panel] button").length'), 0);
    await go('/');
    await browser.waitFor('!!document.querySelector("[data-testid=install-hint] a[href=\'/acceso#instalar\']")');
    for (const width of [320, 390]) {
      await browser.page('Emulation.setDeviceMetricsOverride', { width, height: 800, deviceScaleFactor: 1, mobile: true });
      assert.equal(await browser.evaluate('document.documentElement.scrollWidth <= innerWidth'), true, `no sideways scroll at ${width}`);
    }
    assert.deepEqual(browser.exceptions, []);
  } finally {
    await browser?.close();
    app?.httpServer.close();
    await rm(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }
});
