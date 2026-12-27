import assert from 'node:assert/strict';
import { before, describe, test } from 'node:test';
import { check, readConfig, requireJava } from './tlc.js';

const edit = (config, changes) =>
  Object.entries(changes).reduce((text, [name, value]) => {
    const line = new RegExp(`^  ${name} = .*$`, 'm');
    assert.match(text, line);
    return text.replace(line, `  ${name} = ${value}`);
  }, config);

const only = (config, invariant) => `${config.split('INVARIANTS')[0]}INVARIANTS\n  ${invariant}\n`;

before(requireJava);

describe('the models hold', { concurrency: 4 }, () => {
  for (const config of ['Startup', 'Navigation', 'Image', 'ImageFaults', 'Consent', 'ConsentTurns', 'Identity', 'Linking']) {
    const model = config.replace(/Faults|Turns/, '');
    test(`${config} has no error`, async (t) => {
      const { code, output } = await check(model, await readConfig(config), '2');
      assert.equal(code, 0, output);
      assert.match(output, /No error has been found/);
      t.diagnostic(output.match(/[\d,]+ distinct states found, 0 states left/g).at(-1));
    });
  }
});

const VIOLATIONS = [
  ['Startup', { Bug: '"no-ready-guard"' }, 'OneFirstView'],
  ['Startup', { Bug: '"queue-first"' }, 'FirstViewLeads'],
  ['Startup', { Bug: '"prerender-starts"' }, 'PrerenderIsSilent'],
  ['Startup', {}, 'NeverStartsWithQueuedCalls'],
  ['Navigation', { Bug: '"no-address-check"' }, 'MovesCountOnce'],
  ['Navigation', { Bug: '"hit-not-seen"' }, 'MovesCountOnce'],
  ['Navigation', { Bug: '"outside-repeats"' }, 'ViewsNameThePreviousView'],
  ['Navigation', { Bug: '"restore-names-itself"' }, 'LoadsNameTheOutsidePage'],
  ['Navigation', {}, 'NeverMergesMoves'],
  ['Image', { Bug: '"image-is-view"' }, 'EachLoadCountsOnce'],
  ['Image', { Bug: '"library-does-not-wait"' }, 'ViewsFollowTheirImage'],
  ['Image', { Bug: '"library-does-not-wait"' }, 'EstimateIsNeverNegative'],
  ['Image', { Faulty: 'TRUE' }, 'NeverMissesAView'],
  ['Consent', { Bug: '"id-in-memory"' }, 'NoIdWithoutConsent'],
  ['Consent', { Bug: '"no-withdrawal-check"' }, 'NoIdWithoutConsent'],
  ['Consent', {}, 'OneIdPerConsent'],
  ['Consent', {}, 'NeverUsesTwoIds'],
  ['Identity', { Bug: '"same-id-for-everyone"' }, 'VisitorsNeverShareAnId'],
  ['Identity', { Bug: '"same-id-for-everyone"' }, 'NewConsentGetsANewId'],
  ['Identity', { Bug: '"id-per-page"' }, 'ReturningVisitorIsRecognized'],
  ['Identity', { Bug: '"id-before-consent"' }, 'NoIdWithoutConsent'],
  ['Identity', {}, 'NeverConsentsAgain'],
  ['Linking', { Bug: '"view-survives-withdrawal"' }, 'WithdrawalBreaksTheLink'],
  ['Linking', { Bug: '"view-survives-withdrawal"' }, 'ViewsNameOneVisitor'],
  ['Linking', {}, 'NeverLinksAViewFromBeforeConsent'],
  ['Linking', {}, 'NeverIdentifiesTwoTabs'],
];

describe('the models can fail', { concurrency: 4 }, () => {
  for (const [model, changes, invariant] of VIOLATIONS) {
    test(`${model} ${JSON.stringify(changes)} violates ${invariant}`, async () => {
      const config = edit(await readConfig(model), changes);
      const { output } = await check(model, only(config, invariant), '1');
      assert.ok(output.includes(`Invariant ${invariant} is violated`), output);
    });
  }
});
