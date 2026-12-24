/** Splits a file, folder or user name after `-`, `_`, `.`, `/` and `@` so a view can offer a line break there (`<wbr>`) without altering the text. The extension stays attached to the part before its dot. */
export function nameParts(name: string): string[] {
  const parts = name.split(/(?<=[-_./@])/)
  if (parts.length > 1 && parts[parts.length - 2]!.endsWith('.')) {
    const extension = parts.pop()!
    parts[parts.length - 1] += extension
  }
  return parts
}
