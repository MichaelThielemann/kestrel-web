const TOKEN = /"[^"\\]*(?:\\.[^"\\]*)*"|[{}:]/g

/** The first key that stands more than once in one object of the valid JSON text `json`, of which only the last value would stay. */
export function repeatedJsonKey(json: string): string | undefined {
  const open: Array<Set<string>> = []
  let text = ''
  for (const [token] of json.matchAll(TOKEN)) {
    if (token === '{') open.push(new Set())
    else if (token === '}') open.pop()
    else if (token !== ':') text = token
    else {
      const key = String(JSON.parse(text))
      const keys = open.at(-1)
      if (keys?.has(key)) return key
      keys?.add(key)
    }
  }
  return undefined
}
