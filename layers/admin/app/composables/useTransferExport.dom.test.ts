import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it, onTestFinished, vi } from 'vitest'
import { defineComponent, h } from 'vue'
import { useTransferExport } from './useTransferExport'

describe('useTransferExport', () => {
  it('releases the address of a saved file right after the click, not during it', async () => {
    vi.useFakeTimers()
    onTestFinished(() => { vi.useRealTimers() })
    let exporter: ReturnType<typeof useTransferExport> | undefined
    const wrapper = await mountSuspended(defineComponent({
      setup() {
        exporter = useTransferExport((area) => area)
        return () => h('div')
      },
    }))
    onTestFinished(() => wrapper.unmount())
    const create = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:saved')
    const revoke = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    onTestFinished(() => { create.mockRestore(); revoke.mockRestore(); click.mockRestore() })

    exporter?.saveBlob(new Blob(['x']), 'export.zip')
    expect(click).toHaveBeenCalledTimes(1)
    expect(revoke).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(0)

    expect(revoke).toHaveBeenCalledWith('blob:saved')
  })
})
