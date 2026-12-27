import { afterEach, describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'
import type { BlockRow } from '../utils/block-tree'
import { holdAccount } from '../utils/account-state'
import { useBlockClipboard } from './useBlockClipboard'

let system = ''

function clipboard() {
  vi.stubGlobal('navigator', {
    ...navigator,
    clipboard: {
      readText: () => Promise.resolve(system),
      writeText: (text: string) => {
        system = text
        return Promise.resolve()
      },
    },
  })
  const block: BlockRow = { id: 'b1', type: 'text', props: { body: 'private' }, slots: {} }
  return useBlockClipboard(
    { blocks: ref([block]), paste: vi.fn() },
    { t: (key) => key, toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } },
  )
}

afterEach(() => {
  vi.unstubAllGlobals()
  localStorage.clear()
  holdAccount(null)
  system = ''
})

describe('the block clipboard and the account', () => {
  it('keeps the copied blocks for the account that copied them and hides them from another one', async () => {
    const board = clipboard()
    holdAccount('u1')
    await board.copy('b1')

    holdAccount('u2')
    await board.refresh()
    expect(board.clipboardCount.value).toBe(0)

    holdAccount(null)
    holdAccount('u1')
    await board.refresh()
    expect(board.clipboardCount.value).toBe(1)
  })
})
