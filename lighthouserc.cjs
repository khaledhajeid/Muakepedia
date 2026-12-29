/**
 * Performance budgets (P5-02), checked by Lighthouse CI on every pull request (`pnpm perf`;
 * docs/OPERATIONS.md). Lighthouse loads each page as a mid-range phone on slow 4G. The
 * times are Core Web Vitals' "good" thresholds; page weight is held near what the pages weigh today, so
 * a heavy addition is a decision rather than an accident.
 *
 * INP needs a real reader's taps, so no lab run has it: total blocking time stands in for it
 * here, and the field figures come with analytics (P5-07).
 */
// eslint-disable-next-line @typescript-eslint/no-require-imports -- Lighthouse CI reads CommonJS
const perf = require('./tests/perf/pages.json')

const port = process.env.PORT ?? '3000'
const page = (path) => new URL(encodeURI(path), `http://localhost:${port}`).href
const KB = 1024
const max = (maxNumericValue) => ['error', { maxNumericValue, aggregationMethod: 'median' }]

module.exports = {
  ci: {
    collect: {
      url: ['/', `/مقالة/${perf.slug}`, '/التصنيف', `/التصنيف/${perf.field}`, '/بحث'].map(page),
      // The first load of a page always waits for its image to be made; with five, that one and
      // an unlucky one can't decide the median.
      numberOfRuns: 5,
      startServerCommand: `pnpm start --port ${port}`,
      startServerReadyPattern: 'Ready in',
      startServerReadyTimeout: 60_000,
      settings: { onlyCategories: ['performance'], chromeFlags: '--headless=new' },
    },
    assert: {
      assertions: {
        'largest-contentful-paint': max(2500),
        'cumulative-layout-shift': max(0.1),
        'total-blocking-time': max(200),
        'first-contentful-paint': max(1800),
        // Bytes on the wire, about a tenth above the heaviest page (the article) today.
        'resource-summary:script:size': max(195 * KB),
        'resource-summary:font:size': max(290 * KB),
        'resource-summary:stylesheet:size': max(25 * KB),
      },
    },
    upload: { target: 'filesystem', outputDir: '.lighthouseci/reports' },
  },
}
