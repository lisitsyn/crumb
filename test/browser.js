import { EventEmitter, once } from 'node:events';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { chromium } from 'playwright-core';
import { createCollector } from '../collector/collector.js';

const SCRIPT = await readFile(`${process.env.CRUMB_DIR}/crumb.js`, 'utf8');
const IMAGE_SCRIPT = await readFile(`${process.env.CRUMB_DIR}/crumb.image.js`, 'utf8');
const JAVASCRIPT = { 'Content-Type': 'text/javascript', 'Access-Control-Allow-Origin': '*' };
const scriptAt = (path) => (path === '/crumb.js' ? SCRIPT : IMAGE_SCRIPT);
export const TAG = '3f2b8c1e-9d47-4a6b-8e21-5c0f7a9b1d34';
export const STUB = 'window.crumb=window.crumb||function(){(crumb.q=crumb.q||[]).push(arguments)};';

const listen = async (handler) => {
  const server = createServer(handler);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return { server, origin: `http://127.0.0.1:${server.address().port}` };
};

const uncovered = (runs, path, start, end) => {
  const SOURCE = scriptAt(path);
  const hit = new Uint8Array(SOURCE.length);
  for (const entry of runs.filter((run) => new URL(run.url).pathname === path)) {
    const counts = new Int32Array(SOURCE.length);
    const ranges = entry.functions.flatMap((fn) => fn.ranges);
    ranges.sort((a, b) => a.startOffset - b.startOffset || b.endOffset - a.endOffset);
    for (const range of ranges) counts.fill(range.count, range.startOffset, range.endOffset);
    counts.forEach((count, index) => (hit[index] |= count > 0));
  }
  const missed = new Set();
  let line = 1;
  for (let index = 0; index < SOURCE.length; index += 1) {
    if (SOURCE[index] === '\n') line += 1;
    else if (index >= start && index < end && !hit[index] && /\S/.test(SOURCE[index])) missed.add(line);
  }
  return [...missed].map((number) => `${path}:${number}`);
};

export const createHarness = async () => {
  const browser = await chromium.launch({ channel: 'chrome' });
  const collected = [];
  const arrivals = new EventEmitter();
  const collect = createCollector({
    findTag: (id) => (id === TAG ? { hosts: ['127.0.0.1'] } : null),
    store: (hit) => {
      collected.push(hit);
      arrivals.emit('hit');
    },
  });
  const collector = await listen((request, response) => {
    const path = request.url.split('?')[0];
    if (path.endsWith('.js')) return response.writeHead(200, JAVASCRIPT).end(scriptAt(path));
    if (path.startsWith('/no-cors/')) response.setHeader = () => response;
    return collect(request, response);
  });
  let html = '';
  const site = await listen((request, response) => {
    const isScript = request.url === '/crumb.js';
    response.writeHead(200, { 'Content-Type': isScript ? 'text/javascript' : 'text/html; charset=utf-8' });
    response.end(isScript ? SCRIPT : html);
  });
  const runs = [];

  const open = async (t, { calls, options = '', body = '', before, path = '/start', clock = false, head, javaScriptEnabled = true, prepare, referrer } = {}) => {
    const init = `crumb('init','${TAG}',{endpoint:'${collector.origin}/pixel.gif'${options}});`;
    const snippet = `<script>${STUB}${calls ?? init}</script><script src="/crumb.js"></script>`;
    html = `<!doctype html><title>Home</title>${head ?? snippet}${body}`;
    collected.length = 0;
    const context = await browser.newContext({ viewport: { width: 800, height: 600 }, locale: 'en-GB', javaScriptEnabled });
    const page = await context.newPage();
    const sent = [];
    const warnings = [];
    page.on('request', (request) => {
      const url = new URL(request.url());
      if (url.pathname === '/pixel.gif') sent.push(Object.fromEntries(url.searchParams));
    });
    page.on('console', (message) => message.type() === 'warning' && warnings.push(message.text()));
    if (clock) await page.clock.install();
    if (before) await page.addInitScript(before);
    if (prepare) await prepare(page);
    if (javaScriptEnabled) await page.coverage.startJSCoverage({ resetOnNavigation: false });
    t.after(async () => {
      const entries = javaScriptEnabled ? await page.coverage.stopJSCoverage() : [];
      runs.push(...entries.filter((entry) => /\.js(\?|$)/.test(entry.url)));
      await context.close();
    });
    await page.goto(site.origin + path, { referer: referrer });
    const settle = async () => {
      await page.evaluate(() => new Promise((resolve) => setTimeout(resolve)));
      const marker = page.waitForRequest(/marker/);
      await page.evaluate(() => fetch('/marker'));
      await marker;
      return sent;
    };
    return { page, sent, warnings, settle, context };
  };

  const received = async (predicate) => {
    while (!collected.some(predicate)) await once(arrivals, 'hit');
    return collected.find(predicate);
  };

  const close = async () => {
    await browser.close();
    site.server.close();
    collector.server.close();
  };

  return {
    open,
    received,
    close,
    collected,
    origin: site.origin,
    collector: collector.origin,
    uncovered: (path, from, to) => {
      const source = scriptAt(path);
      return uncovered(runs, path, source.indexOf(from), to ? source.lastIndexOf(to) : source.length);
    },
  };
};
