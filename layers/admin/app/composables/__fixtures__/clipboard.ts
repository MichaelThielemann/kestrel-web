import { vi } from 'vitest'
import { boundaryCast } from '#kestrel/cast'

/** Gives the page a clipboard that hands every text to `writeText`, until `vi.unstubAllGlobals()`. */
export function stubClipboard(writeText: (text: string) => Promise<void>): void {
  vi.stubGlobal('navigator', new Proxy(navigator, { get: (own, key) => (key === 'clipboard' ? { writeText } : boundaryCast<Record<PropertyKey, unknown>>(own, 'dom')[key]) }))
}
