import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';

const VERSION = '1.7.4';
const SHA256 = '936a262061c914694dfd669a543be24573c45d5aa0ff20a8b96b23d01e050e88';
const ADDRESS = `https://github.com/tlaplus/tlaplus/releases/download/v${VERSION}/tla2tools.jar`;
const FILE = '.tools/tla2tools.jar';

const isExpected = (bytes) => createHash('sha256').update(bytes).digest('hex') === SHA256;
const existing = await readFile(FILE).catch(() => Buffer.alloc(0));

if (!isExpected(existing)) {
  const response = await fetch(ADDRESS);
  const bytes = Buffer.from(await response.arrayBuffer());
  if (!isExpected(bytes)) throw new Error(`Unexpected checksum or status ${response.status} for ${ADDRESS}`);
  await mkdir('.tools', { recursive: true });
  await writeFile(FILE, bytes);
}
