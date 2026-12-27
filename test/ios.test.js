import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { createCollector } from '../collector/collector.js';
import { addTag, findTag } from '../collector/registry.js';

const EXPECTED = 4;
const COMMANDS = {
  mac: ['swift', 'test', '--enable-code-coverage'],
  simulator: ['xcodebuild', 'test', '-quiet', '-scheme', 'Crumb', '-destination', process.env.IOS_DESTINATION ?? ''],
};
const [command, ...input] = COMMANDS[process.env.IOS_TARGET ?? 'mac'];

const hits = [];
let run;
before(async () => {
  const directory = await mkdtemp(join(tmpdir(), 'crumb-ios-'));
  const tags = join(directory, 'tags.json');
  const done = join(directory, 'done');
  const tag = await addTag(tags, 'App', ['com.example.app']);
  const store = async (hit) => {
    hits.push(hit);
    if (hits.length === EXPECTED) await writeFile(done, '');
  };
  const server = createServer(createCollector({ store, findTag: (id) => findTag(tags, id) }));
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const settings = { CRUMB_ENDPOINT: `http://127.0.0.1:${server.address().port}/pixel.gif`, CRUMB_TAG: tag, CRUMB_DONE: done };
  const forwarded = Object.fromEntries(Object.entries(settings).map(([name, value]) => [`TEST_RUNNER_${name}`, value]));
  const child = spawn(command, input, { env: { ...process.env, ...settings, ...forwarded } });
  let output = '';
  for (const stream of [child.stdout, child.stderr]) stream.on('data', (data) => (output += data));
  const [code] = await once(child, 'close');
  server.close();
  await rm(directory, { recursive: true });
  run = { code, output, tag };
});
after(() => hits.splice(0));

test('the Swift tests pass', () => {
  assert.equal(run.code, 0, run.output);
});

test('IOS.LIVE: the collector records what the Swift package sends', () => {
  assert.equal(hits.length, EXPECTED, JSON.stringify(hits));
  const [view, consent, signup, last] = ['view', 'consent', 'signup', 'last'].map((name) =>
    hits.find((hit) => (hit.goal ?? hit.event) === name),
  );
  assert.deepEqual([view.tag, view.url, view.title], [run.tag, 'app://com.example.app/home', 'Дом + 1']);
  assert.equal(view.referrer, 'https://blog.test/post?a=1&b=2');
  assert.ok(view.language);
  assert.equal(view.visitorId, undefined);
  assert.ok(consent.visitorId);
  assert.equal(consent.viewId, view.viewId);
  assert.deepEqual(signup.params, { plan: 'a+b' });
  assert.equal(signup.visitorId, consent.visitorId);
  assert.equal(last.visitorId, undefined);
  assert.notEqual(last.viewId, view.viewId);
});
