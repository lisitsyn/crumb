import assert from 'node:assert/strict';
import { check, readConfig, requireJava } from './tlc.js';
import { TRANSLATORS } from './translator.js';

export const readTraces = (output) =>
  output
    .split(/^(?=<<\s*"TRACE")/m)
    .slice(1)
    .map((block) => block.slice(0, block.search(/^(?!<<|\s)|$(?![\s\S])/m)))
    .map((block) => block.replaceAll('<<', '[').replaceAll('>>', ']').replace(/\b(TRUE|FALSE)\b/g, (word) => word.toLowerCase()))
    .map((block) => JSON.parse(block)[1]);

export const generateTraces = async (models = Object.keys(TRANSLATORS)) => {
  await requireJava();
  const entries = models.map(async (model) => {
    const { code, output } = await check(`${model}Replay`, await readConfig(`${model}Replay`), '1');
    assert.equal(code, 0, output.slice(-3000));
    return [model, { traces: readTraces(output), printed: output.split('"TRACE"').length - 1 }];
  });
  return Object.fromEntries(await Promise.all(entries));
};

export const coverNeighbours = (traces) => {
  const covered = new Set();
  return traces.filter((trace) => {
    const before = covered.size;
    trace.forEach(([step, argument], index) => covered.add(JSON.stringify([trace[index - 1]?.slice(0, 2), step, argument])));
    return covered.size > before;
  });
};
