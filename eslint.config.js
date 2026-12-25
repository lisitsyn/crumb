const BROWSER_APIS = [
  'URL',
  'addEventListener',
  'clearInterval',
  'console',
  'crypto',
  'document',
  'fetch',
  'history',
  'localStorage',
  'location',
  'navigator',
  'screen',
  'setInterval',
  'setTimeout',
  'window',
];

export default [
  {
    files: ['src/**/*.js'],
    linterOptions: { noInlineConfig: true },
    rules: {
      'no-undef': ['error', { typeof: true }],
      'no-unused-vars': 'error',
      'no-restricted-globals': ['error', 'globalThis'],
      'no-new-func': 'error',
      'no-eval': 'error',
    },
  },
  {
    files: ['src/browser.js'],
    languageOptions: { globals: Object.fromEntries(BROWSER_APIS.map((name) => [name, 'readonly'])) },
  },
];
