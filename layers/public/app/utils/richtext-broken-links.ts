const ANCHOR_START = /<a\b/g
const MARKER = /\sdata-kestrel-broken="[^"]*"/
const ANCHOR_END = '</a>'

/** `html` with each link to a page that is not published replaced by its text. */
export function stripBrokenPageLinks(html: string): string {
  let stripped = ''
  let copied = 0
  ANCHOR_START.lastIndex = 0
  while (ANCHOR_START.exec(html) !== null) {
    const start = ANCHOR_START.lastIndex - 2
    const content = html.indexOf('>', start) + 1
    if (content === 0) break
    ANCHOR_START.lastIndex = content
    if (!MARKER.test(html.slice(start, content))) continue
    const end = html.indexOf(ANCHOR_END, content)
    if (end === -1) break
    stripped += html.slice(copied, start) + html.slice(content, end)
    copied = end + ANCHOR_END.length
    ANCHOR_START.lastIndex = copied
  }
  return stripped + html.slice(copied)
}
