import type { SerializedBlock } from '#kestrel-admin/types/kestrel'
import { reorder } from '#kestrel-admin/utils/reorder'
import { toRaw } from 'vue'
import { boundaryCast } from '#kestrel/cast'
import { initialValues, withPropDefaults } from './edit-form'
import { humanizeFieldName } from './humanize'
import { resolveLocalized } from './localized'
import type { KeptReason } from './block-merge'
import { withoutTags } from './without-tags'

export interface BlockRow {
  id: string
  type: string
  alias?: string
  /** Set when the block is hidden from visitors; a shown block has no such key. */
  hidden?: true
  props: Record<string, unknown>
  slots?: Record<string, unknown>
}

export interface AliasedBlockEntry {
  id: string
  alias: string
  type: string
}

type GenId = () => string

export interface BlockTreeCtx {
  byName: Record<string, SerializedBlock>
  allowedTypes: SerializedBlock[]
  aliasedBlocks: AliasedBlockEntry[]
  /** Whether an editor may hide and show the blocks of this content. */
  hideable?: boolean
  /** The blocks a save conflict kept although one version deleted them, by id, with the reason each stays. */
  keptBlocks?: ReadonlyMap<string, KeptReason>
  ops: {
    select: (id: string | null) => void
    add: (parentId: string | null, slotName: string | null, type: string) => void
    remove: (id: string) => void
    move: (id: string, dir: -1 | 1) => void
    reorder: (id: string, toIndex: number) => void
    duplicate: (id: string) => void
    copy: (id: string) => void
    pasteAfter: (id: string) => void
    jumpTo: (id: string) => void
    setHidden?: (id: string, hidden: boolean) => void
  }
  clipboard: {
    count: number
    refresh: () => void
    pasteInto: (parentId: string | null, slotName: string | null) => void
  }
  announce: (message: string) => void
}

export function blankBlock(type: string, schemas: Record<string, SerializedBlock>, genId: GenId): BlockRow {
  return { id: genId(), type, props: initialValues(schemas[type]?.fields ?? {}) }
}

/** Whether a block row is hidden from visitors. */
export const isHiddenRow = (b: { hidden?: unknown }): boolean => b.hidden === true

function withoutAlias(from: BlockRow): BlockRow {
  const next = { ...from }
  delete next.alias
  if (!isHiddenRow(from)) delete next.hidden
  return next
}

/** A copy of `b` and its children with new ids and without aliases: an alias names one block. A hidden block stays hidden. */
export function cloneBlockTree(b: BlockRow, genId: GenId, onClone?: (oldId: string, newId: string) => void): BlockRow {
  const copy: BlockRow = {
    ...boundaryCast<BlockRow>(
      JSON.parse(JSON.stringify({ ...withoutAlias(b), props: b.props ?? {}, slots: undefined })),
      'json',
    ),
    id: genId(),
  }
  onClone?.(b.id, copy.id)
  if (b.slots) {
    copy.slots = Object.fromEntries(
      Object.entries(b.slots).map(([name, arr]) => [
        name,
        Array.isArray(arr) ? boundaryCast<BlockRow[]>(arr, 'json').map((c) => cloneBlockTree(c, genId, onClone)) : arr,
      ]),
    )
  }
  return copy
}

export interface Found {
  block: BlockRow

  siblings: BlockRow[]
  index: number

  parentId: string | null

  slotName: string | null
}

export function findInTree(blocks: BlockRow[], id: string): Found | null {
  function walk(arr: BlockRow[], parentId: string | null, slotName: string | null): Found | null {
    for (let i = 0; i < arr.length; i++) {
      const b = arr[i]!
      if (b.id === id) return { block: b, siblings: arr, index: i, parentId, slotName }
      if (b.slots) {
        for (const [name, sub] of Object.entries(b.slots)) {
          if (Array.isArray(sub)) {
            const hit = walk(boundaryCast<BlockRow[]>(sub, 'json'), b.id, name)
            if (hit) return hit
          }
        }
      }
    }
    return null
  }
  return walk(blocks, null, null)
}

function updateBlock(blocks: BlockRow[], id: string, fn: (b: BlockRow) => BlockRow): BlockRow[] {
  let changed = false
  const out = blocks.map((b) => {
    if (b.id === id) {
      changed = true
      return fn(b)
    }
    if (!b.slots) return b
    const mapped = withMappedSlots(b)
    if (mapped !== b) changed = true
    return mapped
  })
  return changed ? out : blocks
  function withMappedSlots(b: BlockRow): BlockRow {
    let changed = false
    const slots: Record<string, unknown> = {}
    for (const [name, sub] of Object.entries(b.slots!)) {
      if (Array.isArray(sub)) {
        const next = updateBlock(boundaryCast<BlockRow[]>(sub, 'json'), id, fn)
        if (next !== sub) changed = true
        slots[name] = next
      } else slots[name] = sub
    }
    return changed ? { ...b, slots } : b
  }
}

function updateContaining(
  blocks: BlockRow[],
  id: string,
  fn: (arr: BlockRow[], index: number) => BlockRow[],
): BlockRow[] {
  const idx = blocks.findIndex((b) => b.id === id)
  if (idx !== -1) return fn(blocks, idx)
  let changed = false
  const out = blocks.map((b) => {
    if (!b.slots) return b
    let slotChanged = false
    const slots: Record<string, unknown> = {}
    for (const [name, sub] of Object.entries(b.slots)) {
      if (Array.isArray(sub)) {
        const next = updateContaining(boundaryCast<BlockRow[]>(sub, 'json'), id, fn)
        if (next !== sub) slotChanged = true
        slots[name] = next
      } else slots[name] = sub
    }
    if (!slotChanged) return b
    changed = true
    return { ...b, slots }
  })
  return changed ? out : blocks
}

export function updatePropById(blocks: BlockRow[], id: string, key: string, value: unknown): BlockRow[] {
  return updateBlock(blocks, id, (b) => ({ ...b, props: { ...b.props, [key]: value } }))
}

export function updateAliasById(blocks: BlockRow[], id: string, alias: string): BlockRow[] {
  return updateBlock(blocks, id, (b) => {
    const next = withoutAlias(b)
    if (alias !== '') next.alias = alias
    return next
  })
}

/**
 * The blocks without their aliases. With `known`, a block that was stripped before comes back as the same object, so
 * that an unchanged block keeps its identity from one call to the next; it relies on blocks being replaced on change.
 */
export function stripAliases(blocks: BlockRow[], known?: WeakMap<BlockRow, BlockRow>): BlockRow[] {
  return blocks.map((b) => {
    const raw = toRaw(b)
    const seen = known?.get(raw)
    if (seen) return seen
    const next = withoutAlias(b)
    if (b.slots) {
      next.slots = Object.fromEntries(
        Object.entries(b.slots).map(([name, arr]) => [
          name,
          Array.isArray(arr) ? stripAliases(boundaryCast<BlockRow[]>(arr, 'json'), known) : arr,
        ]),
      )
    }
    known?.set(raw, next)
    return next
  })
}

/** The blocks with the block `id` hidden, or shown again: a shown block loses the key instead of storing `false`. */
export function setHiddenById(blocks: BlockRow[], id: string, hidden: boolean): BlockRow[] {
  const found = findInTree(blocks, id)
  if (!found || isHiddenRow(found.block) === hidden) return blocks
  return updateBlock(blocks, id, (b) => {
    const next: BlockRow = { ...b }
    if (hidden) next.hidden = true
    else delete next.hidden
    return next
  })
}

export function aliasMapOf(blocks: BlockRow[]): Record<string, string> {
  return Object.fromEntries(collectAliasedBlocks(blocks).map((b) => [b.id, b.alias]))
}

export function withAliasMap(blocks: BlockRow[], aliases: Record<string, string>): BlockRow[] {
  let out = blocks
  for (const [id, alias] of Object.entries(aliases)) out = updateAliasById(out, id, alias)
  return out
}

/** Whether two alias maps name the same blocks with the same aliases; a missing map equals an empty one. */
export function sameAliasMap(a: Record<string, string> | undefined, b: Record<string, string> | undefined): boolean {
  const left = Object.entries(a ?? {})
  if (left.length !== Object.keys(b ?? {}).length) return false
  return left.every(([id, alias]) => b?.[id] === alias)
}

/** A collection's `blockAliases` field, one alias map per locale: block ids differ per locale body. */
export type LocaleAliasMaps = Record<string, Record<string, string>>

/** Replaces `locale`'s map in `current`, leaving every other locale's aliases untouched. */
export function withLocaleAliasMap(
  current: LocaleAliasMaps | undefined,
  locale: string,
  map: Record<string, string>,
): LocaleAliasMaps {
  return { ...current, [locale]: map }
}

export function collectAliasedBlocks(blocks: BlockRow[]): AliasedBlockEntry[] {
  const out: AliasedBlockEntry[] = []
  function walk(arr: BlockRow[]): void {
    for (const b of arr) {
      if (b.alias) out.push({ id: b.id, alias: b.alias, type: b.type })
      if (b.slots) {
        for (const sub of Object.values(b.slots)) {
          if (Array.isArray(sub)) walk(boundaryCast<BlockRow[]>(sub, 'json'))
        }
      }
    }
  }
  walk(blocks)
  return out
}

export function removeById(blocks: BlockRow[], id: string): BlockRow[] {
  return updateContaining(blocks, id, (arr, i) => arr.filter((_, j) => j !== i))
}

export function removalRetarget(blocks: BlockRow[], id: string): string | null {
  const f = findInTree(blocks, id)
  if (!f) return null
  if (f.index > 0) return f.siblings[f.index - 1]!.id
  if (f.index < f.siblings.length - 1) return f.siblings[f.index + 1]!.id
  return f.parentId
}

export function moveById(blocks: BlockRow[], id: string, dir: -1 | 1): BlockRow[] {
  return updateContaining(blocks, id, (arr, i) => {
    const to = i + dir
    if (to < 0 || to >= arr.length) return arr
    return reorder(arr, i, to)
  })
}

export function moveToIndex(blocks: BlockRow[], id: string, toIndex: number): BlockRow[] {
  return updateContaining(blocks, id, (arr, i) => {
    const to = Math.min(Math.max(toIndex, 0), arr.length - 1)
    return reorder(arr, i, to)
  })
}

export function duplicateById(
  blocks: BlockRow[],
  id: string,
  genId: GenId,
  onClone?: (oldId: string, newId: string) => void,
): { tree: BlockRow[]; newId: string; droppedAliases: string[] } {
  let newId = ''
  let droppedAliases: string[] = []
  const tree = updateContaining(blocks, id, (arr, i) => {
    droppedAliases = collectAliasedBlocks([arr[i]!]).map((entry) => entry.alias)
    const copy = cloneBlockTree(arr[i]!, genId, onClone)
    newId = copy.id
    const next = [...arr]
    next.splice(i + 1, 0, copy)
    return next
  })
  return { tree, newId, droppedAliases }
}

export function addBlock(
  blocks: BlockRow[],
  parentId: string | null,
  slotName: string | null,
  type: string,
  schemas: Record<string, SerializedBlock>,
  genId: GenId,
): { tree: BlockRow[]; newId: string } {
  const block = blankBlock(type, schemas, genId)
  if (parentId === null || slotName === null) return { tree: [...blocks, block], newId: block.id }
  const tree = updateBlock(blocks, parentId, (parent) => {
    const cur = Array.isArray(parent.slots?.[slotName]) ? boundaryCast<BlockRow[]>(parent.slots[slotName], 'json') : []
    return { ...parent, slots: { ...(parent.slots ?? {}), [slotName]: [...cur, block] } }
  })
  return { tree, newId: block.id }
}

export function pasteBlocks(
  blocks: BlockRow[],
  parentId: string | null,
  slotName: string | null,
  afterId: string | null,
  nodes: BlockRow[],
): BlockRow[] {
  if (!nodes.length) return blocks
  const spliceAfter = (arr: BlockRow[]): BlockRow[] => {
    if (afterId === null) return [...arr, ...nodes]
    const idx = arr.findIndex((b) => b.id === afterId)
    if (idx === -1) return [...arr, ...nodes]
    return [...arr.slice(0, idx + 1), ...nodes, ...arr.slice(idx + 1)]
  }
  if (parentId === null || slotName === null) return spliceAfter(blocks)
  return updateBlock(blocks, parentId, (parent) => {
    const cur = Array.isArray(parent.slots?.[slotName]) ? boundaryCast<BlockRow[]>(parent.slots[slotName], 'json') : []
    return { ...parent, slots: { ...(parent.slots ?? {}), [slotName]: spliceAfter(cur) } }
  })
}

export function errorBearingIds(blocks: BlockRow[], directIds: Set<string>): Set<string> {
  const out = new Set<string>()
  function walk(arr: BlockRow[]): boolean {
    let any = false
    for (const b of arr) {
      let descendantHasError = false
      if (b.slots) {
        for (const sub of Object.values(b.slots)) {
          if (Array.isArray(sub) && walk(boundaryCast<BlockRow[]>(sub, 'json'))) descendantHasError = true
        }
      }
      if (directIds.has(b.id) || descendantHasError) {
        out.add(b.id)
        any = true
      }
    }
    return any
  }
  walk(blocks)
  return out
}

/** Whether a block holds at least one block in any of its slots. */
export function hasChildBlocks(block: BlockRow): boolean {
  return Object.values(block.slots ?? {}).some((sub) => Array.isArray(sub) && sub.length > 0)
}

/** The ids of the blocks that hold block `id`, outermost first; empty for a top-level block and for an id that is not in the tree. */
export function ancestorIds(blocks: BlockRow[], id: string): string[] {
  function walk(level: BlockRow[], trail: string[]): string[] | null {
    for (const block of level) {
      if (block.id === id) return trail
      for (const sub of Object.values(block.slots ?? {})) {
        if (!Array.isArray(sub)) continue
        const hit = walk(boundaryCast<BlockRow[]>(sub, 'json'), [...trail, block.id])
        if (hit) return hit
      }
    }
    return null
  }
  return walk(blocks, []) ?? []
}

export function firstMatchingId(blocks: BlockRow[], ids: Set<string>): string | null {
  for (const b of blocks) {
    if (ids.has(b.id)) return b.id
    if (b.slots) {
      for (const sub of Object.values(b.slots)) {
        if (Array.isArray(sub)) {
          const hit = firstMatchingId(boundaryCast<BlockRow[]>(sub, 'json'), ids)
          if (hit) return hit
        }
      }
    }
  }
  return null
}

const EXCERPT_LENGTH = 40
const ENTITIES: Record<string, string> = {
  '&amp;': '&',
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&#39;': "'",
  '&nbsp;': ' ',
}

const CODE = /<(script|style)(?:\s[^<>]*)?>[^]*?(?:<\/\1\s*>|$)/gi
const INSIDE_WORDS = /<\/?(?:a|b|code|em|i|mark|s|span|strong|sub|sup|u)(?:\s[^<>]*)?>/gi

/** The words of rich text on one line. */
export function richtextWords(html: string): string {
  return withoutTags(html.replace(CODE, ' ').replace(INSIDE_WORDS, ''), ' ')
    .replace(/&(?:amp|lt|gt|quot|#39|nbsp);/g, (entity) => ENTITIES[entity] ?? entity)
    .replace(/\s+/g, ' ')
    .trim()
}

/** `text` cut after the last word that fits an excerpt. */
export function excerptOf(text: string): string {
  if (text.length <= EXCERPT_LENGTH) return text
  const cut = text.slice(0, EXCERPT_LENGTH)
  const boundary = cut.lastIndexOf(' ')
  return `${(boundary > 0 ? cut.slice(0, boundary) : cut).trimEnd()}…`
}

/**
 * The line that tells apart blocks of one type in the block tree: the alias if the block has one, else the start of its
 * first non-empty `text` or `richtext` prop in the order the definition declares its fields, shortened unless `full`.
 * Empty when there is none.
 */
export function blockExcerpt(block: BlockRow, def: SerializedBlock | undefined, full = false): string {
  const alias = block.alias?.trim()
  if (alias) return alias
  const fields = def?.fields ?? {}
  const props = withPropDefaults(block.props, fields)
  for (const [name, field] of Object.entries(fields)) {
    if (field.type !== 'text' && field.type !== 'richtext') continue
    const value = props[name]
    if (typeof value !== 'string') continue
    const text = richtextWords(value)
    if (text) return full ? text : excerptOf(text)
  }
  return ''
}

/** The name of a block's type in the admin language: its label, or its humanized type name. */
export function blockTypeLabel(block: BlockRow, def: SerializedBlock | undefined, lang: string): string {
  return resolveLocalized(def?.label, lang) ?? humanizeFieldName(block.type)
}

/** How the block tree names a block: its type label, followed by its alias or excerpt when it has one; `full` keeps the excerpt unshortened. */
export function blockDisplayName(
  block: BlockRow,
  def: SerializedBlock | undefined,
  lang: string,
  full = false,
): string {
  const label = blockTypeLabel(block, def, lang)
  const excerpt = blockExcerpt(block, def, full)
  return excerpt ? `${label} – ${excerpt}` : label
}
