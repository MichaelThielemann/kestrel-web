const BLOCKS = new Set([
  'ADDRESS', 'ARTICLE', 'ASIDE', 'BLOCKQUOTE', 'BODY', 'BR', 'CAPTION', 'DD', 'DIV', 'DL', 'DT', 'FIGCAPTION', 'FIGURE', 'FOOTER',
  'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'HEADER', 'HR', 'LI', 'MAIN', 'NAV', 'OL', 'P', 'PRE', 'SECTION', 'TABLE', 'TBODY', 'TD',
  'TFOOT', 'TH', 'THEAD', 'TR', 'UL',
])

function textRuns(node: Node, runs: Text[][]): Text[][] {
  for (const child of node.childNodes) {
    if (child instanceof Text) {
      runs.at(-1)?.push(child)
      continue
    }
    if (!(child instanceof Element)) continue
    const block = BLOCKS.has(child.tagName)
    if (block) runs.push([])
    if (child.tagName !== 'PRE') textRuns(child, runs)
    if (block) runs.push([])
  }
  return runs
}

function collapse(nodes: Text[]): void {
  const text = nodes.map((node) => node.data).join('')
  const breaks = [...text.matchAll(/[ \t\f\r\n]+/g)].filter((match) => /[\r\n]/.test(match[0]))
  let end = text.length
  for (const node of [...nodes].reverse()) {
    const start = end - node.data.length
    let data = node.data
    for (const { 0: run, index } of [...breaks].reverse()) {
      if (index >= end || index + run.length <= start) continue
      const space = index >= start && index > 0 && index + run.length < text.length ? ' ' : ''
      data = data.slice(0, Math.max(index - start, 0)) + space + data.slice(index + run.length - start)
    }
    node.data = data
    end = start
  }
}

/**
 * The HTML without the line breaks of its source: outside `<pre>` a run of white space holding one counts as one
 * space, and as nothing at the start or end of a block or beside a `<br>`. Every other space stays as it is.
 */
export function withoutSourceBreaks(html: string): string {
  if (!/[\r\n]/.test(html) || typeof DOMParser === 'undefined') return html
  const body = new DOMParser().parseFromString(html, 'text/html').body
  for (const run of textRuns(body, [[]])) collapse(run)
  for (const pre of body.querySelectorAll('pre')) {
    if (pre.firstChild instanceof Text && pre.firstChild.data.startsWith('\n')) pre.prepend('\n')
  }
  return body.innerHTML
}
