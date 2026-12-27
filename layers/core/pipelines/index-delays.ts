/**
 * How long, in milliseconds, the preset holds back each index export after the first request of a window: the
 * queue's `delayMs` for `refreshIndexes` (sitemap.xml, robots.txt, llms.txt), `refreshData` (the data files),
 * `refreshRedirects` (redirects.json after moved pages), `refreshLlms` (llms-full.txt) and `refreshSearch` (the search
 * index files), where the last two read the HTML and so trail the re-renders a save marks, and delivery-static's `dependencies.indexesDelayMs` for the background loop.
 */
export const INDEX_EXPORT_DELAYS = {
  refreshIndexes: 1000,
  refreshData: 1000,
  refreshRedirects: 1000,
  refreshLlms: 3000,
  refreshSearch: 3000,
  background: 1000,
} as const
