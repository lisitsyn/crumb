import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { createCollector } from '../collector/collector.js';
import { embed } from '../collector/embed.js';
import { addTag, findTag } from '../collector/registry.js';

const TAG = '3f2b8c1e-9d47-4a6b-8e21-5c0f7a9b1d34';
const findKnownTag = (id) => (id === TAG ? { hosts: ['a.test'] } : null);
const NOW = new Date('2026-01-02T03:04:05Z');

const serve = async (t, options) => {
  const server = createServer(createCollector(options));
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  return `http://127.0.0.1:${server.address().port}/pixel.gif`;
};

const serveToMemory = async (t) => {
  const hits = [];
  const url = await serve(t, { store: (hit) => hits.push(hit), findTag: findKnownTag, now: () => NOW });
  return { hits, url };
};

test('COLLECT.RECORD: stores a hit without the IP address and answers with a GIF', async (t) => {
  const { hits, url } = await serveToMemory(t);
  const query = new URLSearchParams({ v: 1, tag: TAG, e: 'goal', n: 'buy', p: '{"sum":5}', u: 'https://a.test/' });
  const response = await fetch(`${url}?${query}`, { headers: { 'User-Agent': 'agent' } });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('content-type'), 'image/gif');
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.equal(response.headers.get('access-control-allow-origin'), '*');
  assert.equal(Buffer.from(await response.arrayBuffer()).subarray(0, 6).toString(), 'GIF89a');
  assert.deepEqual(hits, [
    {
      time: NOW.toISOString(),
      tag: TAG,
      event: 'goal',
      url: 'https://a.test/',
      goal: 'buy',
      userAgent: 'agent',
      params: { sum: 5 },
    },
  ]);
});

test('COLLECT.QUERY: keeps values that contain an unescaped question mark', async (t) => {
  const { hits, url } = await serveToMemory(t);
  const query = `v=1&e=view&r=https://blog.test/post?a=1&t=Ready?&tag=${TAG}&u=https://a.test/?b=2`;
  assert.equal((await fetch(`${url}?${query}`)).status, 200);
  assert.deepEqual([hits[0].referrer, hits[0].title, hits[0].url], ['https://blog.test/post?a=1', 'Ready?', 'https://a.test/?b=2']);
});

test('COLLECT.NOSCRIPT: takes the page URL from the Referer header', async (t) => {
  const { hits, url } = await serveToMemory(t);
  await fetch(`${url}?v=1&tag=${TAG}&e=view`, { headers: { Referer: 'https://a.test/page' }, referrerPolicy: 'unsafe-url' });
  assert.equal(hits[0].url, 'https://a.test/page');
});

test('COLLECT.IMAGE: a tag image records an image event', async (t) => {
  const { hits, url } = await serveToMemory(t);
  const response = await fetch(url.replace('pixel.gif', `${TAG}.gif`), { headers: { 'User-Agent': 'agent' } });
  assert.equal(response.headers.get('content-type'), 'image/gif');
  assert.deepEqual(hits, [{ time: NOW.toISOString(), tag: TAG, event: 'image', userAgent: 'agent' }]);
});

test('COLLECT.VALIDATE: rejects bad hits and stores nothing', async (t) => {
  const { hits, url } = await serveToMemory(t);
  const bad = ['', '?v=2&tag=a&e=view', '?v=1&e=view', '?v=1&tag=a&e=nope', '?v=1&tag=a&e=goal&p=%7B'];
  for (const query of bad) assert.equal((await fetch(url + query)).status, 400, query);
  assert.equal((await fetch(`${url}?v=1&tag=${TAG}&e=view`, { method: 'POST' })).status, 405);
  assert.deepEqual(hits, []);
});

test('COLLECT.STORE-FAILURE: answers 500 when the store fails', async (t) => {
  t.mock.method(console, 'error', () => {});
  const url = await serve(t, { store: () => Promise.reject(new Error('disk full')), findTag: findKnownTag });
  assert.equal((await fetch(`${url}?v=1&tag=${TAG}&e=view`)).status, 500);
  assert.equal(console.error.mock.callCount(), 1);
});

test('TAG.UNKNOWN: an unregistered or malformed tag gets 404 and stores nothing', async (t) => {
  const { hits, url } = await serveToMemory(t);
  const other = 'aaaaaaaa-9d47-4a6b-8e21-5c0f7a9b1d34';
  assert.equal((await fetch(`${url}?v=1&tag=${other}&e=view`)).status, 404);
  for (const name of [other, 'blog', TAG.toUpperCase(), TAG.replace('-4', '-7')])
    assert.equal((await fetch(url.replace('pixel.gif', `${name}.gif`))).status, 404, name);
  assert.deepEqual(hits, []);
});

test('TAG.HOSTS: a page on another host gets 403', async (t) => {
  const { hits, url } = await serveToMemory(t);
  const status = async (page) => (await fetch(`${url}?${new URLSearchParams({ v: 1, tag: TAG, e: 'view', u: page })}`)).status;
  assert.equal(await status('https://a.test:8443/x'), 200);
  for (const page of ['https://b.test/', 'https://sub.a.test/', 'https://a.test.evil.test/', 'nonsense'])
    assert.equal(await status(page), 403, page);
  assert.equal(await status(''), 200);
  assert.equal(hits.length, 2);
});

const temporaryFile = async (t, name) => {
  const directory = await mkdtemp(join(tmpdir(), 'crumb-'));
  t.after(() => rm(directory, { recursive: true }));
  return join(directory, name);
};

test('TAG.APPS: an iOS app is allowed by its bundle ID', async (t) => {
  const hits = [];
  const url = await serve(t, { store: (hit) => hits.push(hit), findTag: () => ({ hosts: ['com.example.app'] }) });
  const status = async (page) => (await fetch(`${url}?${new URLSearchParams({ v: 1, tag: TAG, e: 'view', u: page })}`)).status;
  assert.equal(await status('app://com.example.app/settings'), 200);
  assert.equal(await status('app://com.other.app/settings'), 403);
  assert.equal(hits[0].url, 'app://com.example.app/settings');
});

test('TAG.CREATE: a new tag gets a version 4 UUID and keeps the existing tags', async (t) => {
  const file = await temporaryFile(t, 'tags.json');
  assert.equal(await findTag(file, 'missing'), null);
  const blog = await addTag(file, 'Blog', ['Blog.Example.com', 'www.example.com']);
  const shop = await addTag(file, 'Shop', ['shop.example.com']);
  assert.match(blog, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  assert.deepEqual(await findTag(file, blog), { name: 'Blog', hosts: ['blog.example.com', 'www.example.com'] });
  assert.equal((await findTag(file, shop)).name, 'Shop');
  assert.equal(await findTag(file, 'constructor'), null);
});

test('TAG.CREATE: bad input changes nothing', async (t) => {
  const file = await temporaryFile(t, 'tags.json');
  await assert.rejects(addTag(file, '', ['a.test']));
  await assert.rejects(addTag(file, 'Blog', []));
  for (const host of ['https://a.test', 'a.test/path', 'a.test:8080', 'a b'])
    await assert.rejects(addTag(file, 'Blog', [host]), /Not a host name/, host);
  await assert.rejects(readFile(file), { code: 'ENOENT' });
  await writeFile(file, 'broken');
  await assert.rejects(addTag(file, 'Blog', ['a.test']), SyntaxError);
  assert.equal(await readFile(file, 'utf8'), 'broken');
});

const runTagCommand = async (file, ...input) => {
  const child = spawn(process.execPath, ['collector/tag.js', ...input], {
    env: { ...process.env, TAGS_FILE: file, STATS_ORIGIN: 'https://s.test' },
  });
  let output = '';
  child.stdout.on('data', (data) => (output += data));
  child.stderr.on('data', (data) => (output += data));
  const [code] = await once(child, 'close');
  return { code, output };
};

test('TAG.COMMAND: the command prints both embed codes for the new tag', async (t) => {
  const file = await temporaryFile(t, 'tags.json');
  const { code, output } = await runTagCommand(file, 'Blog', 'blog.example.com');
  const [id] = Object.keys(JSON.parse(await readFile(file, 'utf8')));
  const codes = Object.values(embed('https://s.test', id));
  assert.equal(code, 0);
  for (const code of codes) assert.ok(output.includes(code), code);
  const failure = await runTagCommand(file, 'Blog');
  assert.equal(failure.code, 1);
  assert.match(failure.output, /Usage/);
});

test('INSTALL: the README shows the same embed codes as the command', async () => {
  const readme = await readFile('README.md', 'utf8');
  for (const code of Object.values(embed('https://stats.example.com', TAG))) assert.ok(readme.includes(code), code);
});

test('COLLECT.LOG: the server appends one JSON line per hit and serves tag libraries', async (t) => {
  const logFile = await temporaryFile(t, 'events.jsonl');
  const [demo] = Object.keys(JSON.parse(await readFile('tags.json', 'utf8')));
  const child = spawn(process.execPath, ['collector/start.js'], {
    env: { ...process.env, PORT: '0', LOG_FILE: logFile, TAGS_FILE: 'tags.json' },
  });
  t.after(() => child.kill());
  const [banner] = await once(child.stdout, 'data');
  const root = String(banner).match(/http:\S+/)[0];
  assert.ok((await (await fetch(root)).text()).includes(demo));
  assert.ok((await (await fetch(`${root}image`)).text()).includes(demo));
  assert.match(await (await fetch(`${root}crumb.js`)).text(), /currentScript/);
  const library = await fetch(`${root}${demo}.js`);
  assert.equal(library.headers.get('access-control-allow-origin'), '*');
  assert.match(await library.text(), /import\.meta/);
  for (const path of ['missing', `${TAG}.js`]) assert.equal((await fetch(root + path)).status, 404, path);
  await fetch(`${root}pixel.gif?v=1&tag=${demo}&e=view`);
  await fetch(`${root}${demo}.gif`);
  const lines = (await readFile(logFile, 'utf8')).trim().split('\n').map(JSON.parse);
  assert.deepEqual(lines.map((line) => line.event), ['view', 'image']);
});
