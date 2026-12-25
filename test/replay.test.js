import assert from 'node:assert/strict';
import { before, describe, test } from 'node:test';
import { browser } from '../src/browser.js';
import { createFakeWorld } from './fake-browser.js';
import { breakSource, MISTAKES, SOURCE } from './mistakes.js';
import { check, readConfig, readModel } from './tlc.js';
import { coverNeighbours, generateTraces } from './traces.js';
import { play, TRANSLATORS } from './translator.js';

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

const UNUSED = 99;
const withEntry = (trace, index, entry) => trace.with(index, entry);

const otherName = (trace, index, position) => {
  const names = trace.map((entry) => entry[2][position]);
  if (names.filter((name) => name === names[index]).length > 1) return UNUSED;
  return names.find((name) => name && name !== names[index]);
};

const WRONG_ANSWERS = {
  Linking: {
    'view ID': (trace, index) => {
      const [step, tab, [view, visitor]] = trace[index];
      const other = view && otherName(trace, index, 0);
      return other && withEntry(trace, index, [step, tab, [other, visitor]]);
    },
    'visitor ID': (trace, index) => {
      const [step, tab, [view, visitor]] = trace[index];
      const other = visitor && otherName(trace, index, 1);
      return other && withEntry(trace, index, [step, tab, [view, other]]);
    },
    'missing visitor ID': (trace, index) => {
      const [step, tab, [view, visitor]] = trace[index];
      return visitor && withEntry(trace, index, [step, tab, [view, 0]]);
    },
    'unexpected visitor ID': (trace, index) => {
      const [step, tab, [view, visitor]] = trace[index];
      return visitor === 0 && withEntry(trace, index, [step, tab, [view, UNUSED]]);
    },
  },
  Navigation: {
    'view count': (trace, index) => withEntry(trace, index, trace[index].with(2, trace[index][2] + 1)),
    address: (trace, index) => withEntry(trace, index, trace[index].with(3, trace[index][3] === '/a' ? '/b' : '/a')),
    'timer count': (trace, index) => withEntry(trace, index, trace[index].with(4, trace[index][4] + 1)),
  },
  Startup: {
    'extra event': (trace, index) => withEntry(trace, index, trace[index].with(2, [...trace[index][2], 'goal'])),
    'missing event': (trace, index) =>
      trace[index][2].length > 0 && withEntry(trace, index, trace[index].with(2, trace[index][2].slice(1))),
    'event kind': (trace, index) =>
      trace[index][2].length > 0 && withEntry(trace, index, trace[index].with(2, trace[index][2].with(-1, 'other'))),
  },
};

describe('link 3: the comparison rejects wrong answers', () => {
  for (const model of MODELS) {
    for (const [name, spoil] of Object.entries(WRONG_ANSWERS[model])) {
      test(`${model}: ${name}`, async (t) => {
        const launch = await loadLibrary(SOURCE);
        const spoiled = coverNeighbours(generated[model].traces)
          .flatMap((trace) => trace.map((_, index) => spoil(trace, index)))
          .filter(Boolean);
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
