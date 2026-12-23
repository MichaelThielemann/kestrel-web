/** The MiniSearch class. */
export type SearchEngine = typeof import('minisearch').default

/** Loads MiniSearch in the browser, with the first search only. */
export async function loadSearchEngine(): Promise<SearchEngine> {
  if (!import.meta.client) throw new Error('the search index is built in the browser only')
  return (await import('minisearch')).default
}
