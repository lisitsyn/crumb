import { appendFile, readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { createCollector } from './collector.js';
import { findTag } from './registry.js';

const port = Number(process.env.PORT ?? 8080);
const logFile = process.env.LOG_FILE ?? 'events.jsonl';
const tagsFile = process.env.TAGS_FILE ?? 'tags.json';
const root = new URL('../', import.meta.url);
const files = {
  '/': ['demo/index.html', 'text/html; charset=utf-8'],
  '/image': ['demo/image.html', 'text/html; charset=utf-8'],
  '/crumb.js': ['dist/crumb.js', 'text/javascript; charset=utf-8'],
};

const imageLibrary = ['dist/crumb.image.js', 'text/javascript; charset=utf-8'];

const collect = createCollector({
  findTag: (id) => findTag(tagsFile, id),
  store: (hit) => appendFile(logFile, `${JSON.stringify(hit)}\n`),
});

const server = createServer(async (request, response) => {
  const path = request.url.split('?')[0];
  if (path.endsWith('.gif')) return collect(request, response);
  const isTagLibrary = path.endsWith('.js') && (await findTag(tagsFile, path.slice(1, -3)));
  const entry = files[path] ?? (isTagLibrary && imageLibrary);
  if (!entry) return response.writeHead(404).end();
  const [file, type] = entry;
  const body = await readFile(new URL(file, root));
  response.writeHead(200, { 'Content-Type': type, 'Access-Control-Allow-Origin': '*' }).end(body);
});

server.listen(port, '127.0.0.1', () => {
  console.log(`Demo: http://127.0.0.1:${server.address().port}/ Events: ${logFile}`);
});
