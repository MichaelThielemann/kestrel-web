import { computed, ref } from 'vue'
import type { Ref } from 'vue'
import type { BlockRow } from '../utils/block-tree'
import { findInTree } from '../utils/block-tree'
import {
  CLIPBOARD_STORAGE_KEY,
  countBlocks,
  parseClipboardPayload,
  serializeClipboardPayload,
  type ClipboardBlockNode,
} from '../utils/block-clipboard'
import type { PasteResult } from './useBlockTree'

export interface BlockClipboardTree {
  blocks: Ref<BlockRow[]>
  paste: (parentId: string | null, slotName: string | null, afterId: string | null, nodes: ClipboardBlockNode[]) => PasteResult
}

export interface BlockClipboardDeps {
  t: (key: string, params?: Record<string, unknown>) => string
  toast: { success: (message: string) => void; error: (message: string) => void; info: (message: string) => void }
  hideable?: () => boolean
}

function readLocalStorage(): string | null {
  if (!import.meta.client) return null
  try {
    return window.localStorage.getItem(CLIPBOARD_STORAGE_KEY)
  } catch {
    return null
  }
}

const DROPPED_KEY = `${CLIPBOARD_STORAGE_KEY}.dropped`

function digest(text: string): string {
  let hash = 0x811c9dc5
  for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193)
  return `${String(text.length)}:${String(hash >>> 0)}`
}

/**
 * Empties the stored block clipboard, for every tab of the browser. The system clipboard cannot be emptied without
 * destroying what else it may hold, so the dropped content is remembered by its digest and no longer pasted from there.
 */
export function clearBlockClipboard(): void {
  if (!import.meta.client) return
  try {
    const text = window.localStorage.getItem(CLIPBOARD_STORAGE_KEY)
    if (text === null) return
    window.localStorage.setItem(DROPPED_KEY, digest(text))
    window.localStorage.removeItem(CLIPBOARD_STORAGE_KEY)
  } catch {
    return
  }
}

function withoutDropped(text: string | null): string | null {
  if (text === null || !import.meta.client) return text
  try {
    return window.localStorage.getItem(DROPPED_KEY) === digest(text) ? null : text
  } catch {
    return text
  }
}

function writeLocalStorage(text: string): void {
  if (!import.meta.client) return
  try {
    window.localStorage.removeItem(DROPPED_KEY)
    window.localStorage.setItem(CLIPBOARD_STORAGE_KEY, text)
  } catch {
    return
  }
}

async function readSystemClipboard(): Promise<string | null> {
  if (!import.meta.client) return null
  try {
    if (!navigator.clipboard?.readText) return null
    return await navigator.clipboard.readText()
  } catch {
    return null
  }
}

async function writeSystemClipboard(text: string): Promise<void> {
  if (!import.meta.client) return
  try {
    await navigator.clipboard?.writeText?.(text)
  } catch {
    return
  }
}

export function useBlockClipboard(tree: BlockClipboardTree, deps: BlockClipboardDeps) {
  const clipboardNodes = ref<ClipboardBlockNode[] | null>(null)
  const clipboardCount = computed(() => (clipboardNodes.value ? countBlocks(clipboardNodes.value) : 0))

  async function refresh(): Promise<void> {
    const systemText = withoutDropped(await readSystemClipboard())
    clipboardNodes.value = parseClipboardPayload(systemText) ?? parseClipboardPayload(readLocalStorage())
  }

  function refreshLocal(): void {
    clipboardNodes.value = parseClipboardPayload(readLocalStorage())
  }

  async function copy(id: string): Promise<void> {
    const found = findInTree(tree.blocks.value, id)
    if (!found) return
    const text = serializeClipboardPayload([found.block])
    writeLocalStorage(text)
    await writeSystemClipboard(text)
    const n = countBlocks([found.block])
    deps.toast.success(deps.t(n === 1 ? 'blocks.copied' : 'blocks.copiedPlural', { n }))
  }

  function announcePaste(result: PasteResult): void {
    if (result.insertedCount > 0) {
      const pasted = deps.t(result.insertedCount === 1 ? 'blocks.pasted' : 'blocks.pastedPlural', { n: result.insertedCount })
      const aliases = result.droppedAliases.map((alias) => deps.t('blocks.aliasQuote', { alias })).join(', ')
      const notes = [
        ...(result.droppedAliases.length === 0 ? [] : [deps.t(result.aliasesOff ? 'blocks.aliasNotPastedOff' : 'blocks.aliasNotPastedTaken', { aliases })]),
        ...(result.hiddenCount === 0 || deps.hideable?.() !== false ? [] : [deps.t(result.hiddenCount === 1 ? 'blocks.hiddenPastedOff' : 'blocks.hiddenPastedOffPlural', { n: result.hiddenCount })]),
      ]
      if (notes.length) deps.toast.info(`${pasted}. ${notes.join(' ')}`)
      else deps.toast.success(pasted)
    }
    if (result.skippedTypes.length > 0) {
      deps.toast.error(deps.t(result.skippedTypes.length === 1 ? 'blocks.pasteSkipped' : 'blocks.pasteSkippedPlural', {
        n: result.skippedTypes.length,
        types: result.skippedTypes.join(', '),
      }))
    }
    if (result.insertedCount === 0 && result.skippedTypes.length === 0) deps.toast.error(deps.t('blocks.pasteEmpty'))
  }

  async function pasteAfter(id: string | null): Promise<void> {
    await refresh()
    const nodes = clipboardNodes.value
    if (!nodes || !nodes.length) {
      deps.toast.error(deps.t('blocks.pasteEmpty'))
      return
    }
    const found = id ? findInTree(tree.blocks.value, id) : null
    const parentId = found ? found.parentId : null
    const slotName = found ? found.slotName : null
    const afterId = found ? found.block.id : null
    announcePaste(tree.paste(parentId, slotName, afterId, nodes))
  }

  async function pasteInto(parentId: string | null, slotName: string | null): Promise<void> {
    await refresh()
    const nodes = clipboardNodes.value
    if (!nodes || !nodes.length) {
      deps.toast.error(deps.t('blocks.pasteEmpty'))
      return
    }
    announcePaste(tree.paste(parentId, slotName, null, nodes))
  }

  return { clipboardCount, refresh, refreshLocal, copy, pasteAfter, pasteInto }
}
