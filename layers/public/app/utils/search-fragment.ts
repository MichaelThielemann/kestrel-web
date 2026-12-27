const MAX_LINK_CHARACTERS = 200

const prefixOf = (key: string): string => `${encodeURIComponent(key)}=`

function decoded(value: string): string {
  try {
    return decodeURIComponent(value)
  } catch {
    return value
  }
}

/** The term the `key=…` part of an address fragment holds, at most 200 characters of it; `null` without such a part. */
export function readFragmentTerm(hash: string, key: string): string | null {
  const prefix = prefixOf(key)
  const part = hash
    .replace(/^#/, '')
    .split('&')
    .find((candidate) => candidate.startsWith(prefix))
  return part === undefined
    ? null
    : Array.from(decoded(part.slice(prefix.length)))
        .slice(0, MAX_LINK_CHARACTERS)
        .join('')
}

/** `hash` with the `key=…` part set to `term`, or without it for an empty one; every other part stays as it is. */
export function writeFragmentTerm(hash: string, key: string, term: string): string {
  const prefix = prefixOf(key)
  const parts = hash === '' || hash === '#' ? [] : hash.replace(/^#/, '').split('&')
  const at = parts.findIndex((candidate) => candidate.startsWith(prefix))
  if (at < 0 && term === '') return hash
  const own = term === '' ? [] : [prefix + encodeURIComponent(term.replace(/\p{Surrogate}/gu, '\uFFFD'))]
  if (at < 0) parts.push(...own)
  else parts.splice(at, 1, ...own)
  return parts.length === 0 ? '' : `#${parts.join('&')}`
}
