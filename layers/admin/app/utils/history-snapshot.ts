import { toRaw } from 'vue'
import type { ValueVersions } from '../composables/useValueVersions'

type PackedValue = string | readonly string[]

/** The form values at one moment, kept as JSON text with the versions they had. */
export interface HistorySnapshot {
  readonly values: Readonly<Record<string, PackedValue>>
  readonly versions: ValueVersions
  /** Characters of JSON text this snapshot holds that `previous` did not hold when it was taken. */
  readonly ownSize: number
  /** Characters of JSON text this snapshot holds in all. */
  readonly fullSize: number
}

function sizeOf(packed: PackedValue): number {
  return typeof packed === 'string' ? packed.length : packed.reduce((n, item) => n + item.length, 0)
}

function packArray(items: readonly unknown[], previous: PackedValue | undefined): { packed: string[]; own: number } {
  const known = new Map<string, string>()
  if (previous !== undefined && typeof previous !== 'string') for (const item of previous) known.set(item, item)
  let own = 0
  const packed = items.map((item) => {
    const text = JSON.stringify(item) ?? 'null'
    const shared = known.get(text)
    if (shared !== undefined) return shared
    own += text.length
    return text
  })
  return { packed, own }
}

/**
 * Takes the values as JSON text. A key whose version is unchanged since `previous` keeps the text of `previous`, and
 * an array keeps each item text that `previous` holds already, so consecutive snapshots share what did not change.
 */
export function takeSnapshot(
  values: Record<string, unknown>,
  versions: ValueVersions,
  previous?: HistorySnapshot,
): HistorySnapshot {
  const raw = toRaw(values)
  const out: Record<string, PackedValue> = {}
  let ownSize = 0
  let fullSize = 0
  for (const key of Object.keys(raw)) {
    const before = previous?.values[key]
    const version = versions[key]
    if (before !== undefined && version !== undefined && previous?.versions[key] === version) {
      out[key] = before
      fullSize += sizeOf(before)
      continue
    }
    const value = raw[key]
    if (Array.isArray(value)) {
      const { packed, own } = packArray(value, before)
      out[key] = packed
      ownSize += own
      fullSize += sizeOf(packed)
      continue
    }
    const text = JSON.stringify(value)
    if (text === undefined) continue
    out[key] = text
    ownSize += text.length
    fullSize += text.length
  }
  return { values: out, versions, ownSize, fullSize }
}

/** Fresh values parsed from a snapshot. */
export function readSnapshot(snapshot: HistorySnapshot): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  for (const [key, packed] of Object.entries(snapshot.values)) {
    out[key] = JSON.parse(typeof packed === 'string' ? packed : `[${packed.join(',')}]`)
  }
  return out
}

/** Characters of JSON text a run of consecutive snapshots holds at most, counting shared text once. */
export function historySize(run: readonly HistorySnapshot[]): number {
  return run.reduce((n, snapshot, i) => n + (i === 0 ? snapshot.fullSize : snapshot.ownSize), 0)
}
