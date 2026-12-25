import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { gzipSync } from 'node:zlib';

for (const file of ['dist/crumb.js', 'dist/crumb.image.js']) {
  test(`LIB.SIZE: ${file} stays within 1,900 bytes gzipped`, async () => {
    const size = gzipSync(await readFile(file)).length;
    console.log(`${file}: ${size} bytes gzipped`);
    assert.ok(size <= 1900, `${size} bytes`);
  });
}
