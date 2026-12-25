import { besideFile, scriptName } from './address.js';
import { browser } from './browser.js';
import { launch } from './crumb.js';

const address = import.meta.url;

launch(browser, [scriptName(address), { endpoint: besideFile(address, 'pixel.gif'), source: 'image' }]);
