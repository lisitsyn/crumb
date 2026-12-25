import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { bundle, launchChrome } from './chrome-world.js';
import { breakSource, MISTAKES, SOURCE } from './mistakes.js';
import { coverNeighbours, generateTraces } from './traces.js';
import { play, TRANSLATORS } from './translator.js';

const PARALLEL_WORLDS = 4;

let chrome;
let generated;
before(async () => {
  generated = await generateTraces();
  chrome = await launchChrome();
});
after(() => chrome?.close());

const playInChrome = async (model, script, traces) => {
  const jobs = TRANSLATORS[model].flatMap((translate) => traces.map((trace) => [translate, trace]));
  const work = async () => {
    while (jobs.length) {
      const [translate, trace] = jobs.shift();
      const world = await chrome.createWorld(script);
      try {
        await play(translate, world, trace);
      } catch (error) {
        jobs.length = 0;
        throw error;
      } finally {
        await world.close();
      }
    }
  };
  const results = await Promise.allSettled(Array.from({ length: PARALLEL_WORLDS }, work));
  const failure = results.find((result) => result.status === 'rejected');
  if (failure) throw failure.reason;
};

describe('link 4: Chrome behaves like the fake browser', () => {
  for (const model of Object.keys(TRANSLATORS)) {
    test(model, async (t) => {
      const traces = coverNeighbours(generated[model].traces);
      await playInChrome(model, await bundle(SOURCE), traces);
      t.diagnostic(`${traces.length} sequences cover every pair of neighbouring steps`);
    });
  }
});

describe('link 4: the replay in Chrome notices when src/crumb.js', () => {
  for (const [model, mistake, correct, broken] of MISTAKES) {
    test(mistake, async () => {
      const traces = coverNeighbours(generated[model].traces);
      await assert.rejects(playInChrome(model, await bundle(breakSource(correct, broken)), traces), /disagrees/);
    });
  }
});
