/** The search text as the admin lists compare it: trimmed and lower-cased; an empty string means no search. */
export function normalizeSearch(text: string): string {
  return text.trim().toLowerCase()
}

/** Whether any candidate contains the normalized search `query`, ignoring case; a non-string candidate never matches. */
export function searchMatches(query: string, candidates: readonly unknown[]): boolean {
  return candidates.some((candidate) => typeof candidate === 'string' && candidate.toLowerCase().includes(query))
}
