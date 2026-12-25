import { randomUUID } from 'node:crypto';
import { readFile, rename, writeFile } from 'node:fs/promises';

const readTags = async (file) => {
  try {
    return JSON.parse(await readFile(file, 'utf8'));
  } catch (error) {
    if (error.code === 'ENOENT') return {};
    throw error;
  }
};

const normalizeHost = (host) => {
  const url = URL.parse(`https://${host}`);
  if (url?.href !== `https://${url?.hostname}/`) throw new Error(`Not a host name: ${host}`);
  return url.hostname;
};

export const findTag = async (file, id) => {
  const tags = await readTags(file);
  return Object.hasOwn(tags, id) ? tags[id] : null;
};

export const addTag = async (file, name, hosts) => {
  if (!name || !hosts.length) throw new Error('A tag needs a name and at least one host');
  const id = randomUUID();
  const tags = { ...(await readTags(file)), [id]: { name, hosts: hosts.map(normalizeHost) } };
  const draft = `${file}.${id}`;
  await writeFile(draft, `${JSON.stringify(tags, null, 2)}\n`);
  await rename(draft, file);
  return id;
};
