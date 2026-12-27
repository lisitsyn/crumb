const GIF = Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7', 'base64');
const EVENTS = new Set(['view', 'goal', 'link', 'file', 'engage', 'consent', 'image']);
const FIELDS = {
  viewId: 'k',
  visitorId: 'i',
  url: 'u',
  referrer: 'r',
  title: 't',
  screen: 'w',
  language: 'l',
  goal: 'n',
  target: 'h',
  source: 'o',
};

const UUID_IMAGE = /\/([0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})\.gif$/;

const readQuery = (address) => {
  const [path] = address.split('?');
  const search = address.slice(path.length);
  if (path.endsWith('/pixel.gif')) return new URLSearchParams(search);
  const image = path.match(UUID_IMAGE);
  return image && new URLSearchParams({ v: 1, tag: image[1], e: 'image' });
};

const isAllowedPage = (url, hosts) => !url || hosts.includes(URL.parse(url)?.hostname);

const parseParams = (text) => {
  try {
    return { params: JSON.parse(text) };
  } catch {
    return null;
  }
};

export const parseHit = (query, headers, now) => {
  const tag = query.get('tag');
  const event = query.get('e');
  if (query.get('v') !== '1' || !tag || !EVENTS.has(event)) return null;
  const hit = { time: now.toISOString(), tag, event };
  for (const [name, key] of Object.entries(FIELDS)) if (query.get(key)) hit[name] = query.get(key);
  if (!hit.url && headers.referer) hit.url = headers.referer;
  if (headers['user-agent']) hit.userAgent = headers['user-agent'];
  if (!query.has('p')) return hit;
  const parsed = parseParams(query.get('p'));
  return parsed && { ...hit, ...parsed };
};

export const createCollector =
  ({ store, findTag, now = () => new Date() }) =>
  async (request, response) => {
    const refuse = (status, headers) => response.writeHead(status, headers).end();
    response.setHeader('Access-Control-Allow-Origin', '*');
    if (request.method !== 'GET') return refuse(405, { Allow: 'GET' });
    const query = readQuery(request.url);
    if (!query) return refuse(404);
    const hit = parseHit(query, request.headers, now());
    if (!hit) return refuse(400);
    try {
      const tag = await findTag(hit.tag);
      if (!tag) return refuse(404);
      if (!isAllowedPage(hit.url, tag.hosts)) return refuse(403);
      await store(hit);
    } catch (error) {
      console.error('collector:', error);
      return refuse(500);
    }
    response.writeHead(200, {
      'Content-Type': 'image/gif',
      'Content-Length': GIF.length,
      'Cache-Control': 'no-store',
      'Cross-Origin-Resource-Policy': 'cross-origin',
    });
    response.end(GIF);
  };
