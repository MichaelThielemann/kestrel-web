import { mountSuspended } from '@nuxt/test-utils/runtime'
import { flushPromises } from '@vue/test-utils'
import { afterEach, describe, expect, it, onTestFinished } from 'vitest'
import MediaDetailColumn from './MediaDetailColumn.vue'
import { answerQuestion, currentQuestion } from '../composables/useConfirmQuestion'
import type { MediaItem } from '#kestrel-admin/types/api'

afterEach(() => answerQuestion(false))

const file: MediaItem = {
  id: 'f1',
  filename: 'a.png',
  folder: '',
  contentType: 'image/png',
  size: 1,
  path: '',
  available: true,
  createdAt: 1,
  updatedAt: 1,
  provenance: { origin: 'human' },
  width: null,
  height: null,
  alt: null,
  title: null,
  description: null,
  variants: [],
  focus: null,
  textOrigin: { alt: null, description: null, title: null },
  variantCounts: { done: 0, pending: 0, error: 0, failed: 0 },
  framing: { updatedAt: null, focus: null, crops: {}, width: null, height: null, ratios: [] },
}

describe('closing the details of a deleted file on a narrow screen', () => {
  it('says that the file was deleted, not that it keeps its saved state', async () => {
    const wrapper = await mountSuspended(MediaDetailColumn, {
      props: {
        file,
        wide: false,
        open: true,
        dirty: true,
        canSave: true,
        canDelete: true,
        gone: true,
        draft: { filename: 'a.png', alt: '' },
      },
      global: { stubs: { KestrelMediaDetail: true } },
      attachTo: document.body,
    })
    onTestFinished(() => wrapper.unmount())

    document.body.querySelector<HTMLButtonElement>('[data-test="dialog-close"]')?.click()
    await flushPromises()

    expect(currentQuestion()?.question.text).toContain('deleted')
  })
})
