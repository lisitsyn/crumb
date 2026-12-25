import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const JAVA = process.env.JAVA ?? 'java';
const JAR = resolve('.tools/tla2tools.jar');
const MODELS = resolve('spec/model');

const run = (directory, ...input) =>
  new Promise((done) => {
    execFile(JAVA, input, { cwd: directory, maxBuffer: 2 ** 28 }, (error, stdout, stderr) =>
      done({ code: error ? error.code : 0, output: stdout + stderr }),
    );
  });

export const requireJava = async () => {
  const { code, output } = await run(MODELS, '-version');
  assert.equal(code, 0, `The model check needs Java. Install it or set JAVA to its path.\n${output}`);
};

export const readConfig = (name) => readFile(join(MODELS, `${name}.cfg`), 'utf8');

export const readModel = (name) => readFile(join(MODELS, `${name}.tla`), 'utf8');

export const check = async (model, config, workers, source) => {
  const directory = await mkdtemp(join(tmpdir(), 'crumb-tlc-'));
  try {
    const file = join(directory, 'model.cfg');
    await writeFile(file, config);
    if (source) await writeFile(join(directory, `${model}.tla`), source);
    const java = [`-DTLA-Library=${MODELS}`, `-Djava.io.tmpdir=${directory}`, '-XX:+UseParallelGC', '-cp', JAR];
    const tlc = ['-deadlock', '-workers', workers, '-metadir', directory, '-config', file, `${model}.tla`];
    return await run(source ? directory : MODELS, ...java, 'tlc2.TLC', ...tlc);
  } finally {
    await rm(directory, { recursive: true });
  }
};
