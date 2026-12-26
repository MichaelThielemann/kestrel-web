/** `html` with each tag replaced by `instead`; a `<` that no `>` follows stays as text. */
export function withoutTags(html: string, instead = ''): string {
  const end = html.lastIndexOf('>') + 1
  return html.slice(0, end).replace(/<[^>]*>?/g, instead) + html.slice(end)
}
