import assert from 'node:assert/strict';
import test from 'node:test';
import { launch } from '../src/crumb.js';
import { createFakeWorld } from './fake-browser.js';

const STORAGE_CALLS = ['load', 'save', 'forget'];

const interrupt = (browser, position, action) => {
  let count = 0;
  for (const name of STORAGE_CALLS) {
    const original = browser[name];
    browser[name] = (...args) => {
      count += 1;
      if (count === position) action();
      return original(...args);
    };
  }
  return () => count;
};

const openTabs = async () => {
  const world = createFakeWorld(launch);
  const tabs = [world.open(1), world.open(2)];
  for (const tab of tabs) await tab.runScript();
  world.takeEvents();
  return { world, tabs };
};

const identifiedAfter = (world, tabs) => {
  for (const tab of tabs) tab.call('reachGoal', 'later');
  return world.takeEvents().filter((event) => event.n === 'later' && event.i).length;
};

test('CONSENT.WITHDRAW: a withdrawal at any moment inside a grant in another tab wins', async (t) => {
  const outcomes = [];
  for (let position = 1; ; position += 1) {
    const { world, tabs } = await openTabs();
    const calls = interrupt(tabs[0].browser, position, () => tabs[1].call('consent', false));
    tabs[0].call('consent', true);
    if (calls() < position) break;
    outcomes.push(identifiedAfter(world, tabs));
    if (position > 1) assert.equal(tabs[0].browser.load('crumb_id'), '', 'no ID stays on the device');
  }
  t.diagnostic(`identified tabs by moment of withdrawal: ${outcomes.join(' ')}`);
  assert.ok(outcomes.length >= 4);
  assert.deepEqual(outcomes, [2, ...Array(outcomes.length - 1).fill(0)]);
});

test('CONSENT.GRANT: a grant at any moment inside a withdrawal in another tab leaves both tabs in agreement', async () => {
  for (let position = 1; ; position += 1) {
    const { world, tabs } = await openTabs();
    tabs[0].call('consent', true);
    const calls = interrupt(tabs[1].browser, position, () => tabs[0].call('consent', true));
    tabs[1].call('consent', false);
    if (calls() < position) break;
    assert.equal(identifiedAfter(world, tabs), 0, `moment ${position}`);
  }
});
