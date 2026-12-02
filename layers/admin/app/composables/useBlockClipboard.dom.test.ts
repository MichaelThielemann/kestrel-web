import { describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'
import type { BlockRow } from '../utils/block-tree'
import { CLIPBOARD_STORAGE_KEY } from '../utils/block-clipboard'
import { useBlockClipboard } from './useBlockClipboard'
import type { PasteResult } from './useBlockTree'

async function pasteWith(result: PasteResult) {
  const payload = JSON.stringify({ kestrel: 'blocks', version: 1, blocks: [{ id: 'a', type: 'hero', alias: 'Intro Teaser', props: {} }] })
  window.localStorage.setItem(CLIPBOARD_STORAGE_KEY, payload)
  const toast = { success: vi.fn(), error: vi.fn(), info: vi.fn() }
  const clipboard = useBlockClipboard({ blocks: ref<BlockRow[]>([]), paste: () => result }, { t: (key, params) => `${key}${params ? JSON.stringify(params) : ''}`, toast })
  await clipboard.pasteAfter(null)
  window.localStorage.removeItem(CLIPBOARD_STORAGE_KEY)
  return toast
}

describe('useBlockClipboard', () => {
  it('puts the aliases a paste left out into the one pasted message', async () => {
    const toast = await pasteWith({ insertedCount: 1, skippedTypes: [], droppedAliases: ['Intro Teaser'], aliasesOff: false })

    expect(toast.info).toHaveBeenCalledTimes(1)
    expect(toast.info).toHaveBeenCalledWith('blocks.pasted{"n":1}. blocks.aliasNotPastedTaken{"aliases":"blocks.aliasQuote{\\"alias\\":\\"Intro Teaser\\"}"}')
    expect(toast.success).not.toHaveBeenCalled()
    expect(toast.error).not.toHaveBeenCalled()
  })

  it('names the missing alias support when the target has no aliases', async () => {
    const toast = await pasteWith({ insertedCount: 1, skippedTypes: [], droppedAliases: ['Intro Teaser'], aliasesOff: true })

    expect(toast.info).toHaveBeenCalledTimes(1)
    expect(toast.info.mock.calls[0]?.[0]).toContain('blocks.aliasNotPastedOff')
    expect(toast.success).not.toHaveBeenCalled()
  })

  it('adds no alias note when every alias was pasted', async () => {
    const toast = await pasteWith({ insertedCount: 1, skippedTypes: [], droppedAliases: [], aliasesOff: false })

    expect(toast.success).toHaveBeenCalledTimes(1)
    expect(toast.success).toHaveBeenCalledWith('blocks.pasted{"n":1}')
    expect(toast.info).not.toHaveBeenCalled()
  })
})
