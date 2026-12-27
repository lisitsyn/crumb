import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

export const SOURCE = await readFile('src/crumb.js', 'utf8');

export const MISTAKES = [
  ['Linking', 'keeps the view ID after a withdrawal', 'if (linkedVisitorId && visitorId !== linkedVisitorId)', 'if (false)'],
  ['Linking', 'keeps the visitor ID in memory', 'const visitorId = loadVisitorId();', 'const visitorId = linkedVisitorId || loadVisitorId();'],
  ['Linking', 'reuses the view ID for a new view', 'viewId = browser.randomId();\n    lastViewUrl', 'viewId ??= browser.randomId();\n    lastViewUrl'],
  ['Navigation', 'does not compare addresses', 'if (browser.address() !== lastViewAddress)', 'if (true)'],
  ['Navigation', 'forgets the address of a manual view', 'lastViewAddress = browser.address();', 'lastViewAddress ??= browser.address();'],
  ['Navigation', 'ignores address changes', 'if (options.spa !== false) trackNavigation();', ''],
  ['Navigation', 'repeats the outside referrer', 'lastViewUrl ?? browser.referrer()', 'browser.referrer()'],
  ['Navigation', 'names itself after a restore', ', { referrer: browser.referrer() }', ''],
  ['Startup', 'starts twice', 'if (stub.ready) return;', ''],
  ['Startup', 'sends while prerendering', 'if (browser.isPrerendering())', 'if (false)'],
  ['Startup', 'drops queued calls', 'for (const call of stub.q ?? []) crumb(...call);', ''],
];

export const breakSource = (correct, broken) => {
  assert.equal(SOURCE.split(correct).length, 2, 'the code to break must appear once');
  return SOURCE.replace(correct, broken);
};
