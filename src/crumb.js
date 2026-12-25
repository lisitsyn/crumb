const PROTOCOL_VERSION = 1;
const ID_KEY = 'crumb_id';
const WITHDRAWAL_KEY = 'crumb_no';
const ID_LIFETIME = 390 * 24 * 60 * 60 * 1000;
const ENGAGED_SECONDS = 15;
const MAX_URL_LENGTH = 1000;
const MAX_TITLE_LENGTH = 200;
const FILE_PATH = /\.(7z|apk|csv|dmg|docx?|epub|exe|gz|mp3|mp4|msi|pdf|pkg|pptx?|rar|rtf|tar|txt|xlsx?|zip)$/i;

export const launch = (browser, autoInit) => {
  let endpoint;
  let tag;
  let viewId;
  let linkedVisitorId;
  let lastViewUrl;
  let lastViewAddress;

  const shorten = (address) => address.slice(0, MAX_URL_LENGTH);

  const loadVisitorId = () => {
    const [id, withdrawal, created] = browser.load(ID_KEY).split(' ');
    if (withdrawal === browser.load(WITHDRAWAL_KEY) && Date.now() - created < ID_LIFETIME) return id;
    if (id) browser.forget(ID_KEY);
    return '';
  };

  const send = (event, fields) => {
    if (!endpoint) throw new Error('call init first');
    const visitorId = loadVisitorId();
    if (linkedVisitorId && visitorId !== linkedVisitorId) viewId = browser.randomId();
    linkedVisitorId = visitorId;
    browser.request(endpoint, {
      v: PROTOCOL_VERSION,
      tag,
      e: event,
      k: viewId,
      i: visitorId,
      u: shorten(browser.address()),
      ...fields,
    });
  };

  const serialize = (params) => params && JSON.stringify(params);

  const view = (
    address,
    { title = browser.title(), referrer = lastViewUrl ?? browser.referrer(), params, source } = {},
  ) => {
    const viewUrl = shorten(browser.resolve(address));
    if (!viewUrl) throw new Error(`not an address: ${address}`);
    viewId = browser.randomId();
    lastViewUrl = viewUrl;
    lastViewAddress = browser.address();
    send('view', {
      u: viewUrl,
      r: shorten(referrer),
      t: title.slice(0, MAX_TITLE_LENGTH),
      w: browser.screenSize(),
      l: browser.language(),
      p: serialize(params),
      o: source,
    });
  };

  const trackNavigation = () =>
    browser.onMove(() =>
      browser.afterTask(() => {
        if (browser.address() !== lastViewAddress) view(browser.address());
      }),
    );

  const trackLinks = () =>
    browser.onLinkClick((address, path, isDownload, isOutbound) => {
      const isFile = isDownload || FILE_PATH.test(path);
      if (isFile || isOutbound) send(isFile ? 'file' : 'link', { h: shorten(address) });
    });

  const trackEngagement = () => {
    let visibleSeconds = 0;
    browser.everySecond((stop) => {
      if (browser.isVisible()) visibleSeconds += 1;
      if (visibleSeconds < ENGAGED_SECONDS) return;
      stop();
      send('engage');
    });
  };

  const commands = {
    init(tagId, options = {}) {
      if (endpoint) return;
      if (!tagId || !options.endpoint) throw new Error('init needs a tag ID and an endpoint');
      tag = tagId;
      endpoint = browser.resolve(options.endpoint);
      view(browser.address(), { source: options.source });
      browser.onRestore(() => view(browser.address(), { referrer: browser.referrer() }));
      if (options.spa !== false) trackNavigation();
      if (options.links !== false) trackLinks();
      if (options.engagement !== false) trackEngagement();
    },
    hit(address = browser.address(), options) {
      view(address, options);
    },
    reachGoal(name, params) {
      if (!name) throw new Error('reachGoal needs a name');
      send('goal', { n: name, p: serialize(params) });
    },
    consent(granted) {
      if (!granted) {
        browser.save(WITHDRAWAL_KEY, Date.now());
        browser.forget(ID_KEY);
        return;
      }
      const withdrawal = browser.load(WITHDRAWAL_KEY);
      if (loadVisitorId()) return;
      browser.save(ID_KEY, `${browser.randomId()} ${withdrawal} ${Date.now()}`);
      if (loadVisitorId()) send('consent');
    },
  };

  const start = () => {
    const stub = browser.api();
    if (stub.ready) return;
    const crumb = (command, ...args) => {
      try {
        commands[command](...args);
      } catch (error) {
        browser.warn(error);
      }
    };
    browser.setApi(crumb);
    if (autoInit) crumb('init', ...autoInit);
    for (const call of stub.q ?? []) crumb(...call);
  };

  if (browser.isPrerendering()) browser.onActivation(start);
  else start();
};
