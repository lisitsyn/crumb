import assert from 'node:assert/strict';
import { OUTSIDE } from './fake-browser.js';

const createNames = () => {
  const real = new Map();
  const model = new Map();
  return (expected, actual) => {
    if (!real.has(expected) && !model.has(actual)) {
      real.set(expected, actual);
      model.set(actual, expected);
    }
    assert.equal(actual, real.get(expected), `model ID ${expected}`);
    assert.equal(model.get(actual), expected, `real ID ${actual}`);
  };
};

const translateLinking = (viewsReload) => (world) => {
  const pages = new Map();
  const sameView = createNames();
  const sameVisitor = createNames();
  const load = async (tab) => {
    pages.set(tab, await world.open(tab));
    await pages.get(tab).runScript();
  };
  const kinds = { SendView: ['view'], SendGoal: ['goal'], Grant: ['consent'], Withdraw: [] };
  return {
    perform: {
      SendView: (tab) => (viewsReload || !pages.has(tab) ? load(tab) : pages.get(tab).call('hit')),
      SendGoal: (tab) => pages.get(tab).call('reachGoal', 'goal'),
      Grant: (tab) => pages.get(tab).call('consent', true),
      Withdraw: () => [...pages.values()][0].call('consent', false),
    },
    compare: ([step, , [view, visitor] = []], events) => {
      assert.deepEqual(events.map((event) => event.e), kinds[step]);
      for (const event of events) {
        sameView(view, event.k);
        assert.equal(Boolean(event.i), visitor !== 0, 'has a visitor ID');
        if (event.i) sameVisitor(visitor, event.i);
      }
    },
  };
};

const translateNavigation = (world) => {
  let page;
  const sent = [];
  return {
    perform: {
      Open: async (path) => {
        page = await world.open(1, { path });
        await page.runScript();
      },
      Move: (path) => page.move(path),
      TimerFires: () => page.runTask(),
      OtherView: (why) => (why === 'hit' ? page.call('hit') : page.restore()),
    },
    compare: async ([, , count, path, timers, from], events) => {
      sent.push(...events);
      assert.equal(sent.length, count, 'views sent');
      assert.equal(new URL(sent.at(-1).u).pathname, path, 'last address');
      assert.equal(sent.at(-1).r, from === 'outside' ? OUTSIDE : new URL(from, sent.at(-1).u).href, 'referrer');
      assert.equal(await page.pendingTasks(), timers, 'timers');
      assert.equal(new Set(sent.map((event) => event.k)).size, count, 'view IDs');
    },
  };
};

const translateStartup = (world) => {
  let page;
  const sent = [];
  return {
    perform: {
      Load: async (visible) => {
        page = await world.open(1, { prerendering: !visible });
      },
      ScriptRuns: () => page.runScript(),
      VisitorOpensPage: () => page.activate(),
      PageCalls: (command) =>
        command === 'goal' ? page.call('reachGoal', 'goal') : page.call('hit', '/', { title: 'manual' }),
    },
    compare: ([, , expected], events) => {
      sent.push(...events.map((event) => (event.t === 'manual' ? 'hit' : event.e === 'view' ? 'first view' : event.e)));
      assert.deepEqual(sent, expected);
    },
  };
};

export const TRANSLATORS = {
  Linking: [translateLinking(false), translateLinking(true)],
  Navigation: [translateNavigation],
  Startup: [translateStartup],
};

export const play = async (translate, world, trace) => {
  const { perform, compare } = translate(world);
  try {
    for (const entry of trace) {
      await perform[entry[0]](entry[1]);
      await compare(entry, await world.takeEvents());
    }
    assert.deepEqual(world.warnings, []);
  } catch (error) {
    error.message = `The model disagrees with src/crumb.js on ${JSON.stringify(trace)}\n${error.message}`;
    throw error;
  }
};
