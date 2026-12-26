import type { SerializedBlock, SerializedField } from '#kestrel-admin/types/kestrel'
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

interface CountableNode { slots?: Record<string, unknown> }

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

function reconcileProps(props: unknown, fields: Record<string, SerializedField>): Record<string, unknown> {
  if (!props || typeof props !== 'object') return {}
  return Object.fromEntries(Object.entries(boundaryCast<Record<string, unknown>>(props, 'json')).filter(([key]) => key in fields))
}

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
      const row: BlockRow = { id: genId(), type: node.type, props: reconcileProps(node.props, def.fields) }
      if (typeof node.id === 'string') onClone?.(node.id, row.id)
      if (node.hidden === true) row.hidden = true
      const alias = typeof node.alias === 'string' ? node.alias.trim() : ''
      if (alias && taken.has(alias)) droppedAliases.push(alias)
      else if (alias) {
        row.alias = alias
        taken.add(alias)
      }
      if (node.slots && typeof node.slots === 'object') {
        const slots: Record<string, BlockRow[]> = {}
        for (const [name, children] of Object.entries(node.slots)) {
          if (def.slots?.includes(name)) slots[name] = normalizeList(children)
        }
        if (Object.keys(slots).length) row.slots = slots
      }
      out.push(row)
    }
    return out
  }

  return { blocks: normalizeList(nodes), skippedTypes: [...skippedTypes], droppedAliases }
}
