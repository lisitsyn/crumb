import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { launch } from '../src/crumb.js';
import { createFakeWorld } from './fake-browser.js';

const CONTRACT = JSON.parse(await readFile('spec/contract.json', 'utf8'));
const DAY = 24 * 60 * 60 * 1000;

const openPage = () => {
  const world = createFakeWorld(launch);
  const page = world.open(1);
  page.runScript();
  return { page, world };
};

test('CONTRACT.FIELDS: the web library sends the agreed fields', () => {
  const { page, world } = openPage();
  page.call('consent', true);
  const [, consent] = world.takeEvents();
  page.call('hit', '/next', { params: { a: 1 } });
  page.call('reachGoal', 'goal', { a: 1 });
  const [view, goal] = world.takeEvents();
  for (const event of [view, goal, consent]) {
    const { both, webOnly } = CONTRACT.fields[event.e];
    const sent = Object.keys(event).filter((key) => event[key]);
    assert.deepEqual(sent.sort(), [...both, ...webOnly].sort(), event.e);
    assert.equal(String(event.v), CONTRACT.protocolVersion);
  }
});

test('CONTRACT.LIMITS: the web library uses the agreed limits', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.UTC(2026, 0, 1) });
  const { page, world } = openPage();
  page.call('hit', `/${'a'.repeat(5000)}`, { title: 'b'.repeat(5000), referrer: `https://ref.test/${'c'.repeat(5000)}` });
  const long = world.takeEvents().at(-1);
  assert.equal(long.u.length, CONTRACT.maxUrlLength);
  assert.equal(long.r.length, CONTRACT.maxUrlLength);
  assert.equal(long.t.length, CONTRACT.maxTitleLength);
  page.call('consent', true);
  const isIdentified = () => {
    world.takeEvents();
    page.call('reachGoal', 'goal');
    return Boolean(world.takeEvents()[0].i);
  };
  t.mock.timers.tick(CONTRACT.idLifetimeDays * DAY - 1);
  assert.equal(isIdentified(), true);
  t.mock.timers.tick(1);
  assert.equal(isIdentified(), false);
});
