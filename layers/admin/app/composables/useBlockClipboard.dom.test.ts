import { afterEach, describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'
import type { BlockRow } from '../utils/block-tree'
import { CLIPBOARD_STORAGE_KEY } from '../utils/block-clipboard'
import { useBlockClipboard, type BlockClipboardTree } from './useBlockClipboard'
import type { PasteResult } from './useBlockTree'

async function pasteWith(result: Omit<PasteResult, 'hiddenCount'> & { hiddenCount?: number }, hideable?: boolean) {
  const payload = JSON.stringify({
    kestrel: 'blocks',
    version: 1,
    blocks: [{ id: 'a', type: 'hero', alias: 'Intro Teaser', props: {} }],
  })
  window.localStorage.setItem(CLIPBOARD_STORAGE_KEY, payload)
  const toast = { success: vi.fn(), error: vi.fn(), info: vi.fn() }
  const clipboard = useBlockClipboard(
    { blocks: ref<BlockRow[]>([]), paste: () => ({ hiddenCount: 0, ...result }) },
    {
      t: (key, params) => `${key}${params ? JSON.stringify(params) : ''}`,
      toast,
      ...(hideable === undefined ? {} : { hideable: () => hideable }),
    },
  )
  await clipboard.pasteAfter(null)
  window.localStorage.removeItem(CLIPBOARD_STORAGE_KEY)
  return toast
}

describe('useBlockClipboard', () => {
  it('puts the aliases a paste left out into the one pasted message', async () => {
    const toast = await pasteWith({
      insertedCount: 1,
      skippedTypes: [],
      droppedAliases: ['Intro Teaser'],
      aliasesOff: false,
    })

    expect(toast.info).toHaveBeenCalledTimes(1)
    expect(toast.info).toHaveBeenCalledWith(
      'blocks.pasted{"n":1}. blocks.aliasNotPastedTaken{"aliases":"blocks.aliasQuote{\\"alias\\":\\"Intro Teaser\\"}"}',
    )
    expect(toast.success).not.toHaveBeenCalled()
    expect(toast.error).not.toHaveBeenCalled()
  })

  it('names the missing alias support when the target has no aliases', async () => {
    const toast = await pasteWith({
      insertedCount: 1,
      skippedTypes: [],
      droppedAliases: ['Intro Teaser'],
      aliasesOff: true,
    })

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

describe('useBlockClipboard hidden blocks', () => {
  it('says a pasted hidden block stays hidden and can be shown where blocks cannot be hidden', async () => {
    const toast = await pasteWith(
      { insertedCount: 1, skippedTypes: [], droppedAliases: [], aliasesOff: false, hiddenCount: 1 },
      false,
    )

    expect(toast.info).toHaveBeenCalledWith('blocks.pasted{"n":1}. blocks.hiddenPastedOff{"n":1}')
    expect(toast.success).not.toHaveBeenCalled()
  })

  it('puts the alias note and the hidden note into one message, in the plural for several hidden blocks', async () => {
    const toast = await pasteWith(
      { insertedCount: 3, skippedTypes: [], droppedAliases: ['Intro Teaser'], aliasesOff: true, hiddenCount: 2 },
      false,
    )

    expect(toast.info).toHaveBeenCalledTimes(1)
    expect(toast.info.mock.calls[0]?.[0]).toMatch(
      /^blocks\.pastedPlural\{"n":3\}\. blocks\.aliasNotPastedOff.* blocks\.hiddenPastedOffPlural\{"n":2\}$/,
    )
  })

  it('adds no hidden note where blocks can be hidden', async () => {
    const toast = await pasteWith(
      { insertedCount: 1, skippedTypes: [], droppedAliases: [], aliasesOff: false, hiddenCount: 1 },
      true,
    )

    expect(toast.success).toHaveBeenCalledWith('blocks.pasted{"n":1}')
    expect(toast.info).not.toHaveBeenCalled()
  })
})

describe('useBlockClipboard reading', () => {
  const stored = JSON.stringify({
    kestrel: 'blocks',
    version: 1,
    blocks: [
      { id: 's', type: 'hero', props: {} },
      { id: 't', type: 'hero', props: {} },
    ],
  })
  const fromSystem = JSON.stringify({ kestrel: 'blocks', version: 1, blocks: [{ id: 'x', type: 'quote', props: {} }] })

  function setup(readText: () => Promise<string>) {
    Object.defineProperty(navigator, 'clipboard', { value: { readText, writeText: vi.fn() }, configurable: true })
    const paste = vi.fn<BlockClipboardTree['paste']>(() => ({
      insertedCount: 1,
      skippedTypes: [],
      droppedAliases: [],
      aliasesOff: false,
      hiddenCount: 0,
    }))
    const toast = { success: vi.fn(), error: vi.fn(), info: vi.fn() }
    const clipboard = useBlockClipboard({ blocks: ref<BlockRow[]>([]), paste }, { t: (key) => key, toast })
    return { clipboard, paste, toast }
  }

  afterEach(() => {
    window.localStorage.removeItem(CLIPBOARD_STORAGE_KEY)
    Reflect.deleteProperty(navigator, 'clipboard')
  })

  it('counts what this browser copied without asking the system clipboard', () => {
    window.localStorage.setItem(CLIPBOARD_STORAGE_KEY, stored)
    const readText = vi.fn(() => Promise.resolve(fromSystem))
    const { clipboard } = setup(readText)

    clipboard.refreshLocal()

    expect(clipboard.clipboardCount.value).toBe(2)
    expect(readText).not.toHaveBeenCalled()
  })

  it('counts nothing when only the system clipboard holds blocks', () => {
    const readText = vi.fn(() => Promise.resolve(fromSystem))
    const { clipboard } = setup(readText)

    clipboard.refreshLocal()

    expect(clipboard.clipboardCount.value).toBe(0)
    expect(readText).not.toHaveBeenCalled()
  })

  it('reads the system clipboard when pasting from the picker, and pastes what it holds', async () => {
    window.localStorage.setItem(CLIPBOARD_STORAGE_KEY, stored)
    const { clipboard, paste } = setup(() => Promise.resolve(fromSystem))

    await clipboard.pasteInto('p', 'left')

    expect(paste).toHaveBeenCalledWith('p', 'left', null, [{ id: 'x', type: 'quote', props: {} }])
  })

  it("falls back to this browser's copy when the system clipboard holds something else", async () => {
    window.localStorage.setItem(CLIPBOARD_STORAGE_KEY, stored)
    const { clipboard, paste } = setup(() => Promise.resolve('someone@example.com'))

    await clipboard.pasteInto(null, null)

    expect(paste).toHaveBeenCalledTimes(1)
    expect(paste.mock.calls[0]?.[3]).toHaveLength(2)
  })

  it('says the clipboard is empty when neither place holds blocks', async () => {
    const { clipboard, paste, toast } = setup(() => Promise.reject(new Error('denied')))

    await clipboard.pasteInto(null, null)

    expect(paste).not.toHaveBeenCalled()
    expect(toast.error).toHaveBeenCalledWith('blocks.pasteEmpty')
  })
})
