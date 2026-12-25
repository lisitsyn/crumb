const safely =
  (action) =>
  (...args) => {
    try {
      return action(...args.map((arg) => (typeof arg === 'function' ? safely(arg) : arg))) ?? '';
    } catch {
      return '';
    }
  };

const text = (value) => (typeof value === 'string' ? value : '');

const accessors = {
  address: () => location.href,
  resolve: (address) => new URL(address, location.href).href,
  title: () => text(document.title),
  referrer: () => text(document.referrer),
  language: () => navigator.language,
  screenSize: () => `${screen.width}x${screen.height}`,
  isVisible: () => document.visibilityState === 'visible',
  isPrerendering: () => document.prerendering === true,
  randomId: () =>
    Array.from(crypto.getRandomValues(new Uint32Array(4)), (part) => part.toString(36)).join(''),

  load: (key) => localStorage.getItem(key),
  save: (key, value) => localStorage.setItem(key, value),
  forget: (key) => localStorage.removeItem(key),

  request: (endpoint, values) => {
    const url = new URL(endpoint);
    for (const key in values) if (values[key]) url.searchParams.set(key, values[key]);
    fetch(url, { keepalive: true, credentials: 'omit' })
      .then((response) => response.blob())
      .catch(() => {});
  },
  warn: (error) => console.warn('crumb:', error),

  afterTask: (action) => setTimeout(action),
  everySecond: (action) => {
    const timer = setInterval(() => action(() => clearInterval(timer)), 1000);
  },

  onActivation: (action) => document.addEventListener('prerenderingchange', action, { once: true }),
  onRestore: (action) => addEventListener('pageshow', (event) => event.persisted && action()),
  onMove: (action) => {
    addEventListener('popstate', action);
    addEventListener('hashchange', action);
    for (const method of ['pushState', 'replaceState']) {
      const original = history[method];
      history[method] = function (...args) {
        original.apply(this, args);
        action();
      };
    }
  },
  onLinkClick: (action) => {
    const onClick = safely((event) => {
      const link = event.composedPath().find((node) => node.tagName === 'A');
      if (event.button < 2 && /^https?:$/.test(link.protocol))
        action(link.href, link.pathname, link.hasAttribute('download'), link.host !== location.host);
    });
    addEventListener('click', onClick, true);
    addEventListener('auxclick', onClick, true);
  },

  api: () => window.crumb,
  setApi: (api) => {
    window.crumb = api;
    api.ready = true;
  },
  ownTag: () => document.currentScript,
};

export const browser = Object.fromEntries(
  Object.entries(accessors).map(([name, accessor]) => [name, safely(accessor)]),
);
