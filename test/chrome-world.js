import { build } from 'esbuild';
import { chromium } from 'playwright-core';
import { OUTSIDE } from './fake-browser.js';

const ORIGIN = 'https://page.test';
const HTML = `<!doctype html><title>Page</title>
<script>window.crumb = function () { (crumb.q = crumb.q || []).push(arguments); };</script>`;

export const bundle = async (source) => {
  const replaceCore = {
    name: 'replace-core',
    setup: ({ onLoad }) => onLoad({ filter: /src\/crumb\.js$/ }, () => ({ contents: source, loader: 'js' })),
  };
  const result = await build({ entryPoints: ['src/script.js'], bundle: true, format: 'iife', write: false, plugins: [replaceCore] });
  return result.outputFiles[0].text;
};

const holdTimers = () => {
  window.heldTasks = [];
  window.setTimeout = (action) => window.heldTasks.push(action);
};

const pretendPrerendering = () => {
  window.pretendsPrerendering = true;
  Object.defineProperty(document, 'prerendering', { get: () => window.pretendsPrerendering });
};

const control = (page) => ({
  runScript: () =>
    page.evaluate(
      () =>
        new Promise((resolve, reject) => {
          const script = document.createElement('script');
          Object.assign(script, { src: '/crumb.js', onload: () => resolve(), onerror: reject });
          Object.assign(script.dataset, { tag: 'tag', endpoint: 'https://stats.test/pixel.gif' });
          document.head.append(script);
        }),
    ),
  call: (...command) => page.evaluate((input) => void crumb(...input), command),
  move: (path) => page.evaluate((target) => history.pushState({}, '', target), path),
  restore: () => page.evaluate(() => void dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }))),
  activate: () =>
    page.evaluate(() => {
      window.pretendsPrerendering = false;
      document.dispatchEvent(new Event('prerenderingchange'));
    }),
  runTask: () => page.evaluate(() => void window.heldTasks.shift()()),
  pendingTasks: () => page.evaluate(() => window.heldTasks.length),
});

export const launchChrome = async () => {
  const browser = await chromium.launch({ channel: 'chrome' });

  const createWorld = async (script) => {
    const context = await browser.newContext();
    const tabs = new Map();
    const sent = [];
    const warnings = [];
    await context.addInitScript(holdTimers);
    await context.route('**/*', (route) => {
      const { hostname, pathname } = new URL(route.request().url());
      if (hostname === 'stats.test') return route.fulfill({ headers: { 'Access-Control-Allow-Origin': '*' }, body: '' });
      if (pathname === '/crumb.js') return route.fulfill({ contentType: 'text/javascript', body: script });
      return route.fulfill({ contentType: 'text/html', body: HTML });
    });
    context.on('request', (request) => {
      const url = new URL(request.url());
      if (url.hostname === 'stats.test') sent.push(Object.fromEntries(url.searchParams));
    });
    context.on('console', (message) => message.type() === 'warning' && warnings.push(message.text()));

    return {
      warnings,
      open: async (tab, { path = '/', prerendering = false } = {}) => {
        if (!tabs.has(tab)) tabs.set(tab, await context.newPage());
        const page = tabs.get(tab);
        if (prerendering) await page.addInitScript(pretendPrerendering);
        await page.goto(ORIGIN + path, { referer: OUTSIDE });
        return control(page);
      },
      takeEvents: async () => {
        for (const page of tabs.values()) await page.evaluate(() => fetch('/marker').then((response) => response.text()));
        return sent.splice(0);
      },
      close: () => context.close(),
    };
  };

  return { createWorld, close: () => browser.close() };
};
