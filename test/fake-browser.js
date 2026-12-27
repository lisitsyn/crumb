const ORIGIN = 'https://page.test';
export const OUTSIDE = 'https://outside.test/';

const INIT = ['tag', { endpoint: 'https://stats.test/pixel.gif' }];

const createDevice = () => ({ storage: new Map(), sent: [], warnings: [], nextId: 1 });

const createPage = (device, launch, { path = '/', prerendering = false } = {}) => {
  let address = ORIGIN + path;
  let isPrerendering = prerendering;
  let api = { q: [] };
  const tasks = [];
  const handlers = { activation: [], move: [], restore: [] };
  const fire = (name) => handlers[name].forEach((handler) => handler());

  const browser = {
    address: () => address,
    resolve: (target) => new URL(target, address).href,
    title: () => 'Page',
    referrer: () => OUTSIDE,
    language: () => 'en',
    screenSize: () => '1x1',
    isVisible: () => true,
    isPrerendering: () => isPrerendering,
    randomId: () => `random-${device.nextId++}`,
    load: (key) => device.storage.get(key) ?? '',
    save: (key, value) => device.storage.set(key, String(value)),
    forget: (key) => device.storage.delete(key),
    request: (endpoint, values) => device.sent.push(values),
    warn: (error) => device.warnings.push(error),
    afterTask: (action) => tasks.push(action),
    everySecond: () => {},
    onActivation: (action) => handlers.activation.push(action),
    onRestore: (action) => handlers.restore.push(action),
    onMove: (action) => handlers.move.push(action),
    onLinkClick: () => {},
    api: () => api,
    setApi: (next) => {
      api = Object.assign(next, { ready: true });
    },
    ownTag: () => ({}),
  };

  return {
    browser,
    runScript: () => launch(browser, INIT),
    call: (...command) => (api.ready ? api(...command) : api.q.push(command)),
    move: (target) => {
      address = ORIGIN + target;
      fire('move');
    },
    restore: () => fire('restore'),
    activate: () => {
      isPrerendering = false;
      fire('activation');
    },
    runTask: () => tasks.shift()(),
    pendingTasks: () => tasks.length,
  };
};

export const createFakeWorld = (launch) => {
  const device = createDevice();
  return {
    warnings: device.warnings,
    open: (tab, options) => createPage(device, launch, options),
    takeEvents: () => device.sent.splice(0),
  };
};
