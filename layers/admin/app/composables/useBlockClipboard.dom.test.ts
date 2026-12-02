import { describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'
import type { BlockRow } from '../utils/block-tree'
import { CLIPBOARD_STORAGE_KEY } from '../utils/block-clipboard'
import { useBlockClipboard } from './useBlockClipboard'

describe('useBlockClipboard', () => {
  it('tells the editor which aliases a paste leaves out', async () => {
    const payload = JSON.stringify({ kestrel: 'blocks', version: 1, blocks: [{ id: 'a', type: 'hero', alias: 'Intro Teaser', props: {} }] })
    window.localStorage.setItem(CLIPBOARD_STORAGE_KEY, payload)
    const paste = vi.fn(() => ({ insertedCount: 1, skippedTypes: [], droppedAliases: ['Intro Teaser'] }))
    const toast = { success: vi.fn(), error: vi.fn(), info: vi.fn() }
    const clipboard = useBlockClipboard({ blocks: ref<BlockRow[]>([]), paste }, { t: (key, params) => `${key}:${JSON.stringify(params)}`, toast })

    await clipboard.pasteAfter(null)

    expect(toast.info).toHaveBeenCalledWith('blocks.aliasNotCopied:{"aliases":"Intro Teaser"}')
    window.localStorage.removeItem(CLIPBOARD_STORAGE_KEY)
  })
})
