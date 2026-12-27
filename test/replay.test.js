import assert from 'node:assert/strict';
import { before, describe, test } from 'node:test';
import { browser } from '../src/browser.js';
import { createFakeWorld } from './fake-browser.js';
import { breakSource, MISTAKES, SOURCE } from './mistakes.js';
import { check, readConfig, readModel } from './tlc.js';
import { coverNeighbours, generateTraces } from './traces.js';
import { play, TRANSLATORS } from './translator.js';
import { spoilAll, WRONG_ANSWERS } from './wrong-answers.js';

const MODELS = Object.keys(TRANSLATORS);

const loadLibrary = async (source) =>
  (await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`)).launch;

const playAll = async (model, launch, traces) => {
  for (const translate of TRANSLATORS[model])
    for (const trace of traces) await play(translate, createFakeWorld(launch), trace);
};

let generated;
before(async () => {
  generated = await generateTraces();
});

describe('src/crumb.js follows every model sequence', () => {
  for (const model of MODELS) {
    test(model, async (t) => {
      await playAll(model, await loadLibrary(SOURCE), generated[model].traces);
      t.diagnostic(`${generated[model].traces.length} sequences`);
    });
  }
});

const countGraph = async (model, config, source) => {
  const { code, output } = await check(model, config, '1', source);
  assert.equal(code, 0, output.slice(-2000));
  const [, moves, states] = output.match(/^(\d+) states generated, (\d+) distinct states found, 0 states left/m);
  return { moves: Number(moves), states: Number(states) };
};

const countReplay = async (model, source) => {
  const config = (await readConfig(`${model}Replay`)).split('INVARIANTS')[0];
  return countGraph(`${model}Replay`, `${config}VIEW vars\n`, source);
};

const countModel = async (model) => {
  const config = (await readConfig(`${model}Replay`)).split('INVARIANTS')[0];
  return countGraph(model, config.replace('ReplaySpec', 'Spec'));
};

const STEPS = {
  Linking: [
    'Withdraw /\\ Log("Withdraw", 0, <<>>)',
    'SendView(t) /\\ LogEvent("SendView", t)',
    'SendGoal(t) /\\ LogEvent("SendGoal", t)',
    'Grant(t) /\\ LogEvent("Grant", t)',
  ],
  Navigation: [
    '\\E target \\in Addresses : Move(target) /\\ Log("Move", target)',
    'TimerFires /\\ Log("TimerFires", "")',
    '\\E why \\in {"hit", "restore"} : OtherView(why) /\\ Log("OtherView", why)',
  ],
  Startup: [
    '\\E c \\in Copies : ScriptRuns(c) /\\ Log("ScriptRuns", c)',
    'VisitorOpensPage /\\ Log("VisitorOpensPage", 0)',
    '\\E command \\in {"goal", "hit"} : PageCalls(command) /\\ Log("PageCalls", command)',
  ],
};

const replaceOnce = (source, from, to) => {
  assert.equal(source.split(from).length, 2, from);
  return source.replace(from, () => to);
};

describe('link 1: the replay model has the same steps as its model', { concurrency: 4 }, () => {
  for (const model of MODELS) {
    test(`${model} has the same states and moves`, async () => {
      assert.deepEqual(await countReplay(model), await countModel(model));
    });
    for (const step of STEPS[model]) {
      test(`${model} notices a missing step: ${step}`, async () => {
        const source = replaceOnce(await readModel(`${model}Replay`), step, 'FALSE /\\ UNCHANGED <<vars, trace>>');
        assert.notDeepEqual(await countReplay(model, source), await countModel(model));
      });
    }
  }
  test('FollowsModel notices a forbidden step', async () => {
    const source = replaceOnce(
      await readModel('StartupReplay'),
      'VisitorOpensPage /\\ Log("VisitorOpensPage", 0)',
      "~visible /\\ visible' = TRUE /\\ ready' = TRUE /\\ UNCHANGED <<copies, queue, made, sent, trace>>",
    );
    const { output } = await check('StartupReplay', await readConfig('StartupReplay'), '1', source);
    assert.match(output, /Action property .* is violated/);
  });
});

describe('link 2: no sequence is lost', () => {
  for (const model of MODELS) {
    test(model, () => {
      const { traces, printed } = generated[model];
      assert.equal(traces.length, printed);
      assert.equal(new Set(traces.map((trace) => JSON.stringify(trace))).size, printed);
      for (const translate of TRANSLATORS[model]) {
        const steps = Object.keys(translate(createFakeWorld()).perform).sort();
        assert.deepEqual([...new Set(traces.flat().map(([step]) => step))].sort(), steps);
      }
    });
  }
});

describe('link 3: the comparison rejects wrong answers', () => {
  for (const model of MODELS) {
    for (const [name, spoil] of Object.entries(WRONG_ANSWERS[model])) {
      test(`${model}: ${name}`, async (t) => {
        const launch = await loadLibrary(SOURCE);
        const spoiled = spoilAll(coverNeighbours(generated[model].traces), spoil);
        assert.ok(spoiled.length > 0);
        for (const trace of spoiled)
          for (const translate of TRANSLATORS[model])
            await assert.rejects(play(translate, createFakeWorld(launch), trace), /disagrees/, JSON.stringify(trace));
        t.diagnostic(`${spoiled.length} wrong answers rejected`);
      });
    }
  }
});

describe('link 3: the comparison rejects wrong code', () => {
  for (const [model, mistake, correct, broken] of MISTAKES) {
    test(mistake, async () => {
      const launch = await loadLibrary(breakSource(correct, broken));
      await assert.rejects(playAll(model, launch, generated[model].traces), /disagrees/);
    });
  }
});

test('link 4: the fake browser has the same accessors as the real one', () => {
  assert.deepEqual(Object.keys(createFakeWorld().open(1).browser).sort(), Object.keys(browser).sort());
});
