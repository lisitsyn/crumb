import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { createHarness, STUB, TAG } from './browser.js';

let harness;
before(async () => {
  harness = await createHarness();
});
after(async () => {
  const missed = harness.uncovered('/crumb.js', '// src/browser.js', '// src/script.js');
  await harness.close();
  if (process.env.CRUMB_DIR.endsWith('debug')) assert.deepEqual(missed, [], 'uncovered lines in src/crumb.js');
});

const events = (hits) => hits.map((hit) => hit.e);
const paths = (hits) => hits.filter((hit) => hit.e === 'view').map((hit) => hit.u.replace(harness.origin, ''));

test('VIEW.LOAD: init sends one view with page details and no visitor ID', async (t) => {
  const { settle } = await harness.open(t);
  const [hit, ...rest] = await settle();
  assert.deepEqual(rest, []);
  const { k, w, ...stable } = hit;
  assert.match(k, /^[0-9a-z]{16,28}$/);
  assert.match(w, /^\d+x\d+$/);
  assert.deepEqual(stable, { v: '1', tag: TAG, e: 'view', u: `${harness.origin}/start`, t: 'Home', l: 'en-GB' });
  assert.equal((await harness.received((entry) => entry.event === 'view')).title, 'Home');
});

test('VIEW.REFERRER: the first view names the outside page, and later views name the previous page', async (t) => {
  const { page, settle } = await harness.open(t, { referrer: 'https://blog.test/' });
  await page.evaluate(() => history.pushState({}, '', '/next'));
  const sent = await settle();
  assert.deepEqual(sent.map((hit) => hit.r), ['https://blog.test/', `${harness.origin}/start`]);
  assert.equal((await harness.received((hit) => hit.url.endsWith('/start'))).referrer, 'https://blog.test/');
});

test('VIEW.LIMITS: long titles and URLs are cut', async (t) => {
  const { sent, settle, page } = await harness.open(t, { path: `/${'a'.repeat(2000)}` });
  await page.evaluate(() => crumb('hit', '/x', { title: 'b'.repeat(500) }));
  await settle();
  assert.equal(sent[0].u.length, 1000);
  assert.equal(sent[1].t.length, 200);
});

test('VIEW.MANUAL: hit sends a virtual view and links the previous one as referrer', async (t) => {
  const { page, settle } = await harness.open(t);
  await page.evaluate(() => {
    crumb('hit');
    crumb('hit', '/virtual', { title: 'V', params: { a: 1 } });
    crumb('hit', '/other', { referrer: 'https://ref.test/' });
  });
  const sent = await settle();
  assert.deepEqual(paths(sent), ['/start', '/start', '/virtual', '/other']);
  assert.deepEqual([sent[2].t, sent[2].p, sent[2].r], ['V', '{"a":1}', `${harness.origin}/start`]);
  assert.equal(sent[3].r, 'https://ref.test/');
  assert.equal(new Set(sent.map((hit) => hit.k)).size, 4);
});

test('VIEW.BFCACHE: a page restored from the back/forward cache sends a view', async (t) => {
  const { page, settle } = await harness.open(t);
  await page.evaluate(() => {
    dispatchEvent(new PageTransitionEvent('pageshow', { persisted: false }));
    dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
  });
  assert.deepEqual(paths(await settle()), ['/start', '/start']);
});

test('VIEW.PRERENDER: a prerendered page sends nothing until the visitor opens it', async (t) => {
  const { page, sent, settle } = await harness.open(t, {
    before: () => Object.defineProperty(document, 'prerendering', { value: true }),
  });
  assert.deepEqual(events(await settle()), []);
  await page.evaluate(() => document.dispatchEvent(new Event('prerenderingchange')));
  await settle();
  assert.deepEqual(events(sent), ['view']);
});

test('SPA.NAVIGATE: every address change sends one view', async (t) => {
  const { page, settle } = await harness.open(t);
  await page.evaluate(() => history.pushState({}, '', '/a'));
  await settle();
  await page.evaluate(() => history.replaceState({}, '', '/b'));
  await settle();
  await page.evaluate(
    () =>
      new Promise((resolve) => {
        addEventListener('hashchange', resolve, { once: true });
        location.hash = 'c';
      }),
  );
  await settle();
  await page.evaluate(
    () =>
      new Promise((resolve) => {
        addEventListener('hashchange', resolve, { once: true });
        history.back();
      }),
  );
  const sent = await settle();
  assert.deepEqual(paths(sent), ['/start', '/a', '/b', '/b#c', '/b']);
  assert.equal(sent[1].r, `${harness.origin}/start`);
});

test('SPA.DEDUPE: unchanged addresses and manual hits do not send a second view', async (t) => {
  const { page, settle } = await harness.open(t);
  await page.evaluate(() => {
    history.replaceState({ scroll: 5 }, '');
    history.pushState({}, '', '/redirect');
    history.replaceState({}, '', '/final');
  });
  await settle();
  await page.evaluate(() => {
    history.pushState({}, '', '/manual');
    crumb('hit');
  });
  assert.deepEqual(paths(await settle()), ['/start', '/final', '/manual']);
});

test('GOAL.REACH: a goal carries its name, params and the current view ID', async (t) => {
  const { page, settle } = await harness.open(t);
  await page.evaluate(() => {
    crumb('reachGoal', 'signup', { plan: 'про' });
    crumb('reachGoal', 'plain');
  });
  const [view, goal, plain] = await settle();
  assert.deepEqual([goal.e, goal.n, goal.p, goal.k], ['goal', 'signup', '{"plan":"про"}', view.k]);
  assert.equal(plain.p, undefined);
  assert.deepEqual((await harness.received((hit) => hit.goal === 'signup')).params, { plan: 'про' });
});

const clickAll = (page) =>
  page.evaluate(() => {
    addEventListener('click', (event) => event.preventDefault());
    document.querySelectorAll('[data-click]').forEach((element) => element.click());
  });

test('LINK.CLASSIFY: outbound links and files are sent, other clicks are not', async (t) => {
  const { page, settle } = await harness.open(t, {
    body: `<a data-click href="https://out.test/page">x</a>
      <a href="https://nested.test/"><b data-click>x</b></a>
      <a data-click href="/report.PDF?x=1">x</a>
      <a data-click download href="/export">x</a>
      <a data-click href="/internal">x</a>
      <a data-click href="mailto:a@b.test">x</a>
      <a data-click>x</a>
      <button data-click>x</button>`,
  });
  await clickAll(page);
  const sent = (await settle()).slice(1).map((hit) => [hit.e, hit.h.replace(harness.origin, '')]);
  assert.deepEqual(sent, [
    ['link', 'https://out.test/page'],
    ['link', 'https://nested.test/'],
    ['file', '/report.PDF?x=1'],
    ['file', '/export'],
  ]);
});

test('LINK.BUTTONS: a middle click counts and a right click does not', async (t) => {
  const { page, settle } = await harness.open(t, { body: '<a href="https://out.test/">x</a>' });
  await page.evaluate(() => {
    const link = document.querySelector('a');
    for (const button of [1, 2]) link.dispatchEvent(new MouseEvent('auxclick', { button, bubbles: true, composed: true }));
  });
  assert.deepEqual(events(await settle()), ['view', 'link']);
});

test('LINK.UNLOAD: a click that leaves the page still reaches the collector', async (t) => {
  const target = harness.collector.replace('127.0.0.1', 'localhost');
  const { page } = await harness.open(t, { body: `<a href="${target}/next">x</a>` });
  await page.click('a');
  assert.equal((await harness.received((hit) => hit.event === 'link')).target, `${target}/next`);
});

test('ENGAGE.VISIBLE: 15 visible seconds send one engage event', async (t) => {
  const { page, sent } = await harness.open(t, { clock: true });
  const visibility = (value) =>
    page.evaluate((state) => Object.defineProperty(document, 'visibilityState', { value: state, configurable: true }), value);
  await visibility('visible');
  await page.clock.runFor(10_000);
  await visibility('hidden');
  await page.clock.runFor(60_000);
  await visibility('visible');
  await page.clock.runFor(4_000);
  assert.deepEqual(events(sent), ['view']);
  await page.clock.runFor(1_000);
  await harness.received((hit) => hit.event === 'engage');
  await page.clock.runFor(60_000);
  assert.deepEqual(events(sent), ['view', 'engage']);
});

test('CONSENT.GRANT: the visitor ID appears only after consent and survives a reload', async (t) => {
  const { page, sent, settle } = await harness.open(t);
  assert.equal(await page.evaluate(() => localStorage.length), 0);
  await page.evaluate(() => {
    crumb('consent', true);
    crumb('consent', true);
    crumb('reachGoal', 'g');
  });
  await settle();
  assert.deepEqual(events(sent), ['view', 'consent', 'goal']);
  assert.equal(sent[0].i, undefined);
  assert.equal(sent[1].k, sent[0].k);
  assert.match(sent[1].i, /^[0-9a-z]{16,28}$/);
  await page.reload();
  await settle();
  assert.deepEqual([sent[2].i, sent[3].i], [sent[1].i, sent[1].i]);
});

test('CONSENT.WITHDRAW: withdrawal deletes the visitor ID', async (t) => {
  const { page, sent, settle } = await harness.open(t);
  await page.evaluate(() => {
    crumb('consent', true);
    crumb('consent', false);
    crumb('reachGoal', 'g');
  });
  await settle();
  assert.equal(sent[2].i, undefined);
  assert.equal(await page.evaluate(() => localStorage.getItem('crumb_id')), null);
});

test('CONSENT.WITHDRAW: withdrawal in one tab applies to every open tab', async (t) => {
  const { page, sent, settle, context } = await harness.open(t);
  await page.evaluate(() => crumb('consent', true));
  const other = await context.newPage();
  await other.goto(`${harness.origin}/other`);
  await other.evaluate(() => crumb('consent', false));
  await page.evaluate(() => crumb('reachGoal', 'g'));
  await settle();
  assert.ok(sent[1].i);
  assert.equal(sent[2].i, undefined);
});

test('CONSENT.GRANT: a repeated grant keeps the visitor ID, also after a withdrawal', async (t) => {
  const { page, sent, settle } = await harness.open(t);
  await page.evaluate(() => {
    for (const granted of [true, true, false, true, true]) crumb('consent', granted);
    crumb('reachGoal', 'g');
  });
  await settle();
  assert.deepEqual(events(sent), ['view', 'consent', 'consent', 'goal']);
  assert.notEqual(sent[2].i, sent[1].i);
  assert.equal(sent[3].i, sent[2].i);
  assert.match(sent[3].i, /^[0-9a-z]{16,28}$/);
});

test('CONSENT.LIFETIME: a visitor ID ends 390 days after consent, however often the visitor returns', async (t) => {
  const DAY = 24 * 60 * 60 * 1000;
  const { page } = await harness.open(t, { clock: true });
  const goalAfter = async (days, name) => {
    await page.clock.fastForward(days * DAY);
    await page.evaluate((goal) => crumb('reachGoal', goal), name);
    return harness.received((hit) => hit.goal === name);
  };
  const storedId = () => page.evaluate(() => localStorage.getItem('crumb_id'));
  await page.evaluate(() => crumb('consent', true));
  const first = await goalAfter(0, 'first day');
  assert.ok(first.visitorId);
  assert.equal((await goalAfter(200, 'day 200')).visitorId, first.visitorId);
  assert.equal((await goalAfter(189, 'day 389')).visitorId, first.visitorId);
  const expired = await goalAfter(1, 'day 390');
  assert.equal(expired.visitorId, undefined);
  assert.notEqual(expired.viewId, first.viewId);
  assert.equal(await storedId(), null);
  await page.evaluate(() => crumb('consent', true));
  const renewed = await goalAfter(0, 'renewed');
  assert.ok(renewed.visitorId);
  assert.notEqual(renewed.visitorId, first.visitorId);
});

test('CONSENT.LIFETIME: a stored ID without a creation time is deleted', async (t) => {
  const { page, sent, settle } = await harness.open(t);
  await page.evaluate(() => {
    localStorage.setItem('crumb_id', 'old ');
    crumb('reachGoal', 'g');
  });
  await settle();
  assert.equal(sent[1].i, undefined);
  assert.equal(await page.evaluate(() => localStorage.getItem('crumb_id')), null);
});

test('CONSENT.UNLINK: events after a withdrawal share no ID with the events before it', async (t) => {
  const { page, sent, settle } = await harness.open(t);
  await page.evaluate(() => {
    crumb('consent', true);
    crumb('consent', false);
    crumb('reachGoal', 'anonymous');
    crumb('reachGoal', 'anonymous');
    crumb('consent', true);
  });
  await settle();
  const [view, first, goal, nextGoal, second] = sent;
  assert.equal(first.k, view.k);
  assert.notEqual(goal.k, first.k);
  assert.equal(nextGoal.k, goal.k);
  assert.equal(second.k, goal.k);
  assert.ok(second.i);
  assert.notEqual(second.i, first.i);
});

test('CONSENT.UNLINK: a withdrawal in one tab unlinks the other open tabs', async (t) => {
  const { page, sent, settle, context } = await harness.open(t);
  await page.evaluate(() => crumb('consent', true));
  const other = await context.newPage();
  await other.goto(`${harness.origin}/other`);
  await other.evaluate(() => {
    crumb('consent', false);
    crumb('consent', true);
  });
  await page.evaluate(() => crumb('reachGoal', 'g'));
  await settle();
  assert.notEqual(sent[2].i, sent[1].i);
  assert.notEqual(sent[2].k, sent[1].k);
});

test('CONSENT.BLOCKED-STORAGE: tracking works when the browser blocks storage', async (t) => {
  const { page, settle } = await harness.open(t, {
    before: () =>
      Object.defineProperty(window, 'localStorage', {
        get() {
          throw new DOMException('blocked', 'SecurityError');
        },
      }),
  });
  await page.evaluate(() => {
    crumb('consent', true);
    crumb('reachGoal', 'g');
  });
  const sent = await settle();
  assert.deepEqual(events(sent), ['view', 'goal']);
  assert.equal(sent[1].i, undefined);
});

test('LIB.ENDPOINT: a relative endpoint stays fixed when the address changes', async (t) => {
  const { page, settle, sent } = await harness.open(t, { calls: "crumb('init','shop',{endpoint:'pixel.gif'});" });
  const addresses = [];
  page.on('request', (request) => addresses.push(request.url().split('?')[0]));
  await page.evaluate(() => history.pushState({}, '', '/deep/page/'));
  await settle();
  assert.equal(sent.length, 2);
  assert.equal(addresses[0], `${harness.origin}/pixel.gif`);
});

test('LIB.BROWSER: failing browser APIs do not stop events or break the page', async (t) => {
  const { page, sent, warnings, settle } = await harness.open(t, {
    before: () => {
      const fail = {
        get() {
          throw new Error('unavailable');
        },
      };
      for (const name of ['title', 'referrer', 'visibilityState', 'prerendering']) Object.defineProperty(document, name, fail);
      Object.defineProperty(window, 'screen', fail);
      Object.defineProperty(window, 'localStorage', fail);
      Object.defineProperty(navigator, 'language', fail);
      Object.defineProperty(crypto, 'getRandomValues', fail);
      Object.freeze(history);
    },
  });
  await page.evaluate(() => {
    history.pushState({}, '', '/next');
    crumb('consent', true);
    crumb('reachGoal', 'g');
  });
  await settle();
  assert.deepEqual(sent, [
    { v: '1', tag: TAG, e: 'view', u: `${harness.origin}/start` },
    { v: '1', tag: TAG, e: 'goal', n: 'g', u: `${harness.origin}/next` },
  ]);
  assert.deepEqual(warnings, []);
});

test('LIB.BROWSER: a form named title does not lose the view', async (t) => {
  const { settle } = await harness.open(t, { body: '<form name="title"></form><script>crumb("hit")</script>' });
  const sent = await settle();
  assert.deepEqual(events(sent), ['view', 'view']);
  assert.equal(sent[1].t, undefined);
});

test('LIB.BROWSER: an address that the browser cannot parse warns and sends nothing', async (t) => {
  const { page, sent, warnings, settle } = await harness.open(t);
  await page.evaluate(() => crumb('hit', 'http://'));
  await settle();
  assert.deepEqual(events(sent), ['view']);
  assert.equal(warnings.length, 1);
});

test('LIB.BROWSER: an error from the page own pushState call still reaches the page', async (t) => {
  const { page, settle } = await harness.open(t);
  const name = await page.evaluate(() => {
    try {
      history.pushState({}, '', 'https://other.test/');
    } catch (error) {
      return error.name;
    }
  });
  assert.equal(name, 'SecurityError');
  assert.deepEqual(events(await settle()), ['view']);
});

test('LIB.OPTIONS: each automatic tracker can be turned off', async (t) => {
  const { page, sent, settle } = await harness.open(t, {
    options: ',spa:false,links:false,engagement:false',
    body: '<a data-click href="https://out.test/">x</a>',
    clock: true,
  });
  await page.clock.resume();
  await clickAll(page);
  await page.evaluate(() => history.pushState({}, '', '/a'));
  await page.clock.runFor(60_000);
  await settle();
  assert.deepEqual(events(sent), ['view']);
});

test('LIB.SAFE: bad calls warn and never throw into the page', async (t) => {
  const calls = `crumb('reachGoal','early');crumb('init');crumb('init','shop');crumb('nope');`;
  const { page, sent, warnings, settle } = await harness.open(t, { calls });
  await page.evaluate((endpoint) => {
    crumb('init', 'shop', { endpoint });
    crumb('init', 'other', { endpoint });
    crumb('reachGoal');
  }, `${harness.collector}/pixel.gif`);
  await settle();
  assert.equal(warnings.length, 5);
  assert.deepEqual(events(sent), ['view']);
});

test('LIB.SAFE: an unreachable collector causes no page error', async (t) => {
  const { page } = await harness.open(t);
  const errors = [];
  page.on('pageerror', (error) => errors.push(error));
  await page.route(/pixel\.gif/, (route) => route.abort());
  const failed = page.waitForEvent('requestfailed');
  await page.evaluate(() => crumb('reachGoal', 'lost'));
  await failed;
  await page.evaluate(() => new Promise((resolve) => setTimeout(resolve)));
  assert.deepEqual(errors, []);
});

for (const [name, options] of [
  ['another origin', {}],
  ['the same origin', { calls: "crumb('init','shop',{endpoint:'/pixel.gif'});" }],
]) {
  test(`LIB.TRANSPORT: a request to ${name} finishes, so the page becomes idle`, async (t) => {
    const { page } = await harness.open(t, options);
    const finished = page.waitForEvent('requestfinished', (request) => request.url().includes('n=done'));
    await page.evaluate(() => crumb('reachGoal', 'done'));
    assert.equal((await (await finished).response()).status(), 200);
  });
}

test('LIB.TRANSPORT: events arrive at a collector that sends no CORS header', async (t) => {
  const { page } = await harness.open(t, { calls: `crumb('init','${TAG}',{endpoint:'${harness.collector}/no-cors/pixel.gif'});` });
  assert.equal((await harness.received((hit) => hit.event === 'view')).tag, TAG);
  assert.equal(await page.evaluate(() => crumb.ready), true);
});

test('LIB.ONCE: loading the script twice does not count twice', async (t) => {
  const { settle } = await harness.open(t, { body: '<script src="/crumb.js"></script>' });
  assert.deepEqual(events(await settle()), ['view']);
});

test('LIB.ONCE: data-tag and a queued init together count once', async (t) => {
  const { settle } = await harness.open(t, {
    head: `<script>${STUB}crumb('init','queued',{endpoint:'/pixel.gif'})</script><script src="/crumb.js" data-tag="attribute"></script>`,
  });
  assert.deepEqual((await settle()).map((hit) => [hit.e, hit.tag]), [['view', 'attribute']]);
});

test('LIB.ONCE: the script loads on a page without the stub', async (t) => {
  const { page, settle } = await harness.open(t, { calls: 'delete window.crumb;' });
  assert.equal(await page.evaluate(() => crumb.ready), true);
  assert.deepEqual(await settle(), []);
});
