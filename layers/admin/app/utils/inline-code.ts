/** One run of a text that marks code with backticks: `code` is true for the runs that stood between a pair of them. */
export interface InlineRun { text: string; code: boolean }

/** Splits a text at backtick pairs into plain and code runs; an unpaired backtick stays as written. */
export function inlineCodeRuns(text: string): InlineRun[] {
  const runs: InlineRun[] = []
  const pattern = /`([^`]+)`/g
  let last = 0
  for (const match of text.matchAll(pattern)) {
    const at = match.index
    if (at > last) runs.push({ text: text.slice(last, at), code: false })
    runs.push({ text: match[1] ?? '', code: true })
    last = at + match[0].length
  }
  if (last < text.length) runs.push({ text: text.slice(last), code: false })
  return runs
}
