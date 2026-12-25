import { besideFile } from './address.js';
import { browser } from './browser.js';
import { launch } from './crumb.js';

const { src = '', dataset: settings = {} } = browser.ownTag();

const autoInit = settings.tag !== undefined && [
  settings.tag,
  {
    endpoint: settings.endpoint ?? besideFile(src, 'pixel.gif'),
    spa: settings.spa !== 'false',
    links: settings.links !== 'false',
    engagement: settings.engagement !== 'false',
  },
];

launch(browser, autoInit);
