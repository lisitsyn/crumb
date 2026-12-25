import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { embed } from '../collector/embed.js';
import { createHarness, STUB, TAG } from './browser.js';

const scriptTag = () => embed(harness.collector, TAG).script;
const imageTag = () => embed(harness.collector, TAG).image;

let harness;
before(async () => {
  harness = await createHarness();
});
after(async () => {
  const missed = [
    ...harness.uncovered('/crumb.js', '// src/script.js', '})();'),
    ...harness.uncovered(`/${TAG}.js`, '// src/image.js'),
  ];
  await harness.close();
  if (process.env.CRUMB_DIR.endsWith('debug')) assert.deepEqual(missed, [], 'uncovered install lines');
});

const isEvent = (name) => (hit) => hit.event === name;
const events = (hits) => hits.map((hit) => hit.e);
const goal = `<script>${STUB}crumb('reachGoal','early')</script>`;

test('INSTALL.ATTRIBUTE: the script tag starts tracking beside its own address', async (t) => {
  const { page, sent, settle } = await harness.open(t, { head: scriptTag() });
  const view = await harness.received(isEvent('view'));
  assert.deepEqual([view.tag, view.url, view.source], [TAG, `${harness.origin}/start`, undefined]);
  await page.evaluate(() => history.pushState({}, '', '/next'));
  await settle();
  assert.deepEqual(events(sent), ['view', 'view']);
});

test('INSTALL.ATTRIBUTE: a version query in the script address does not change the endpoint', async (t) => {
  await harness.open(t, { head: scriptTag().replace('/crumb.js', '/crumb.js?v=a/b') });
  assert.equal((await harness.received(isEvent('view'))).tag, TAG);
});

test('INSTALL.ATTRIBUTE: attributes set the endpoint and turn off trackers', async (t) => {
  const attributes = `data-endpoint="${harness.collector}/pixel.gif" data-spa="false" data-links="false" data-engagement="false"`;
  const { page, sent, settle } = await harness.open(t, {
    head: `<script src="/crumb.js" data-tag="${TAG}" ${attributes}></script>`,
    body: '<a href="https://out.test/">x</a>',
    clock: true,
  });
  await harness.received(isEvent('view'));
  await page.evaluate(() => {
    addEventListener('click', (event) => event.preventDefault());
    document.querySelector('a').click();
    history.pushState({}, '', '/next');
  });
  await page.clock.runFor(60_000);
  await page.clock.resume();
  await settle();
  assert.deepEqual(events(sent), ['view']);
});

test('INSTALL.ATTRIBUTE: an empty tag warns and sends nothing', async (t) => {
  const { warnings, settle } = await harness.open(t, { head: '<script src="/crumb.js" data-tag></script>' });
  assert.deepEqual(await settle(), []);
  assert.equal(warnings.length, 1);
});

test('INSTALL.QUEUE: calls queued before the script tag loads follow the first view', async (t) => {
  const { settle } = await harness.open(t, { head: goal + scriptTag() });
  await harness.received(isEvent('goal'));
  assert.deepEqual(events(await settle()), ['view', 'goal']);
});

test('INSTALL.IMAGE: the image sends one image event and one view', async (t) => {
  const { page, sent, settle } = await harness.open(t, { body: imageTag(), head: '' });
  const view = await harness.received(isEvent('view'));
  const image = await harness.received(isEvent('image'));
  assert.deepEqual([image.tag, image.url], [TAG, `${harness.origin}/start`]);
  assert.deepEqual([view.tag, view.title, view.source], [TAG, 'Home', 'image']);
  await page.evaluate(() => crumb('hit', '/next'));
  await settle();
  assert.deepEqual(events(sent), ['view', 'view']);
  assert.equal(sent[1].o, undefined);
  assert.equal(harness.collected.filter(isEvent('image')).length, 1);
});

test('INSTALL.IMAGE: the image counts a visitor without JavaScript', async (t) => {
  await harness.open(t, { body: imageTag(), head: '', javaScriptEnabled: false });
  await harness.received(isEvent('image'));
  assert.deepEqual(harness.collected.map((hit) => hit.event), ['image']);
});

test('INSTALL.IMAGE: a blocked library causes no page error', async (t) => {
  const errors = [];
  let failed;
  const { page } = await harness.open(t, {
    body: imageTag(),
    head: '',
    prepare: async (target) => {
      target.on('pageerror', (error) => errors.push(error));
      failed = target.waitForEvent('requestfailed');
      await target.route(`**/${TAG}.js`, (route) => route.abort());
    },
  });
  await failed;
  await page.evaluate(() => new Promise((resolve) => setTimeout(resolve)));
  assert.deepEqual(errors, []);
});

test('INSTALL.QUEUE: calls queued before the image library loads follow the first view', async (t) => {
  const { settle } = await harness.open(t, { head: goal, body: imageTag() });
  await harness.received(isEvent('goal'));
  assert.deepEqual(events(await settle()), ['view', 'goal']);
});
