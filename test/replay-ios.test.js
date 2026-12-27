import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { after, before, describe, test } from 'node:test';
import { coverNeighbours, generateTraces } from './traces.js';
import { spoilAll, WRONG_ANSWERS } from './wrong-answers.js';

const TRACKER = 'ios/Sources/Crumb/Tracker.swift';
const MISTAKES = [
  ['keeps the view ID after a withdrawal', 'visitor != linkedVisitorID, event', 'false, event'],
  ['keeps the visitor ID in memory', 'let visitor = visitorID()', 'let visitor = linkedVisitorID ?? visitorID()'],
  ['reuses the view ID for a new view', '        viewID = device.randomID()\n        send("view"', '        viewID = viewID ?? device.randomID()\n        send("view"'],
];

let directory;
let traces;
let wrong;
before(async () => {
  traces = (await generateTraces(['Linking'])).Linking.traces;
  wrong = Object.values(WRONG_ANSWERS.Linking).flatMap((spoil) => spoilAll(coverNeighbours(traces), spoil));
  directory = await mkdtemp(join(tmpdir(), 'crumb-replay-'));
  await writeFile(join(directory, 'sequences.json'), JSON.stringify(traces));
  await writeFile(join(directory, 'wrong.json'), JSON.stringify(wrong));
});
after(() => directory && rm(directory, { recursive: true }));

const runSwift = async (cwd) => {
  const child = spawn('swift', ['test', '--filter', 'ReplayTests'], {
    cwd,
    env: {
      ...process.env,
      CRUMB_SEQUENCES: join(directory, 'sequences.json'),
      CRUMB_WRONG_SEQUENCES: join(directory, 'wrong.json'),
    },
  });
  let output = '';
  for (const stream of [child.stdout, child.stderr]) stream.on('data', (data) => (output += data));
  const [code] = await once(child, 'close');
  return { code, output };
};

const count = (output, text) => output.split(`${text}\n`).length - 1;

test('Tracker.swift follows every Linking sequence, like src/crumb.js', async (t) => {
  const { code, output } = await runSwift(resolve('.'));
  assert.equal(code, 0, output.slice(-3000));
  assert.equal(count(output, `REPLAYED ${traces.length}`), 2);
  assert.equal(count(output, `REJECTED ${wrong.length}`), 2);
  t.diagnostic(`${traces.length} sequences played twice, ${wrong.length} wrong answers rejected twice`);
});

describe('the replay notices when Tracker.swift', { concurrency: 3 }, () => {
  for (const [index, [mistake, correct, broken]] of MISTAKES.entries()) {
    test(mistake, async () => {
      const copy = join(directory, `copy-${index}`);
      for (const path of ['Package.swift', 'ios', 'spec/contract.json']) await cp(path, join(copy, path), { recursive: true });
      const source = await readFile(TRACKER, 'utf8');
      assert.equal(source.split(correct).length, 2, 'the code to break must appear once');
      await writeFile(join(copy, TRACKER), source.replace(correct, broken));
      const { code, output } = await runSwift(copy);
      assert.notEqual(code, 0);
      assert.match(output, /The model disagrees with Tracker\.swift/);
    });
  }
});
