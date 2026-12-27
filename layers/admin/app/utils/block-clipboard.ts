import type { SerializedBlock } from '#kestrel-admin/types/kestrel'
import { boundaryCast } from '#kestrel/cast'
import type { BlockRow } from './block-tree'

export const CLIPBOARD_MARKER = 'blocks'
export const CLIPBOARD_VERSION = 1
export const CLIPBOARD_STORAGE_KEY = 'kestrel.blockClipboard'

export interface ClipboardBlockNode {
  id?: string
  type: string
  alias?: string
  hidden?: true
  props?: Record<string, unknown>
  slots?: Record<string, unknown>
}

export interface ClipboardPayload {
  kestrel: typeof CLIPBOARD_MARKER
  version: typeof CLIPBOARD_VERSION
  blocks: ClipboardBlockNode[]
}

export function serializeClipboardPayload(blocks: BlockRow[]): string {
  const payload: ClipboardPayload = { kestrel: CLIPBOARD_MARKER, version: CLIPBOARD_VERSION, blocks: blocks }
  return JSON.stringify(payload)
}

export function parseClipboardPayload(text: string | null | undefined): ClipboardBlockNode[] | null {
  if (!text) return null
  let data: unknown
  try {
    data = JSON.parse(text)
  } catch {
    return null
  }
  if (!data || typeof data !== 'object') return null
  const obj = boundaryCast<Record<string, unknown>>(data, 'json')
  if (obj.kestrel !== CLIPBOARD_MARKER || obj.version !== CLIPBOARD_VERSION || !Array.isArray(obj.blocks)) return null
  return boundaryCast<ClipboardBlockNode[]>(obj.blocks, 'json')
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

interface CountableNode {
  slots?: Record<string, unknown>
}

export function countBlocks(nodes: CountableNode[]): number {
  let n = 0
  for (const node of nodes) {
    n += 1
    if (!node.slots) continue
    for (const sub of Object.values(node.slots)) {
      if (Array.isArray(sub)) n += countBlocks(boundaryCast<CountableNode[]>(sub, 'json'))
    }
  }
  return n
}

export interface NormalizedClipboard {
  blocks: BlockRow[]
  skippedTypes: string[]
  /** Aliases of the pasted blocks that a block of the target (or an earlier pasted block) already carries; they are not pasted. */
  droppedAliases: string[]
}

/** The blocks of the clipboard under new ids. What a block holds and its type does not know comes along, so that the form names it before a save takes it out; a block of an unknown type stays behind and is reported. */
export function normalizeClipboardBlocks(
  nodes: ClipboardBlockNode[],
  schemas: Record<string, SerializedBlock>,
  genId: () => string,
  takenAliases: ReadonlySet<string> = new Set(),
  onClone?: (oldId: string, newId: string) => void,
): NormalizedClipboard {
  const skippedTypes = new Set<string>()
  const droppedAliases: string[] = []
  const taken = new Set(takenAliases)

  function normalizeList(list: unknown): BlockRow[] {
    if (!Array.isArray(list)) return []
    const out: BlockRow[] = []
    for (const raw of list) {
      if (!raw || typeof raw !== 'object') continue
      const node = boundaryCast<ClipboardBlockNode>(raw, 'json')
      const def = typeof node.type === 'string' ? schemas[node.type] : undefined
      if (!def) {
        if (typeof node.type === 'string') skippedTypes.add(node.type)
        continue
      }
      const { alias: named, hidden, slots: held, ...own } = node
      const row: BlockRow = { ...own, id: genId(), type: node.type, props: isRecord(node.props) ? node.props : {} }
      if (typeof node.id === 'string') onClone?.(node.id, row.id)
      if (hidden === true) row.hidden = true
      const alias = typeof named === 'string' ? named : ''
      if (alias && taken.has(alias)) droppedAliases.push(alias)
      else if (alias) {
        row.alias = alias
        taken.add(alias)
      }
      if (held && typeof held === 'object') {
        const slots: Record<string, BlockRow[]> = {}
        for (const [name, children] of Object.entries(held)) {
          const pasted = normalizeList(children)
          if (def.slots?.includes(name) || pasted.length) slots[name] = pasted
        }
        if (Object.keys(slots).length) row.slots = slots
      }
      out.push(row)
    }
    return out
  }

  return { blocks: normalizeList(nodes), skippedTypes: [...skippedTypes], droppedAliases }
}
