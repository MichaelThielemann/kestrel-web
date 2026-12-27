import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it } from 'vitest'
import { defineComponent, h, provide } from 'vue'
import type { MediaItem } from '#kestrel-admin/types/api'
import { en } from '#kestrel-admin/i18n/en'
import { pictureJudgeKey } from '../utils/picture-size'
import { usePictureJudge } from '../composables/usePictureJudge'
import MediaTooSmall from './MediaTooSmall.vue'
import Tooltip from './ui/Tooltip.vue'

const item = (id: string, width: number, height: number): MediaItem => ({
  id,
  filename: `${id}.jpg`,
  folder: '',
  contentType: 'image/jpeg',
  size: 1,
  path: `/media/${id}.jpg`,
  available: true,
  createdAt: 1,
  updatedAt: 1,
  provenance: { origin: 'human' },
  textOrigin: { alt: null, description: null, title: null },
  width: null,
  height: null,
  alt: 'A picture',
  title: null,
  description: null,
  variants: [],
  variantCounts: { done: 0, pending: 0, error: 0, failed: 0 },
  focus: null,
  framing: { updatedAt: null, focus: null, crops: {}, width, height, ratios: [] },
})

async function library(items: MediaItem[], judged = true, noteId?: string) {
  const Host = defineComponent({
    setup() {
      if (judged)
        provide(
          pictureJudgeKey,
          usePictureJudge(
            () => [{ width: 1200, fit: 'inside' }],
            () => true,
          ),
        )
      return () =>
        h(
          'div',
          items.map((entry) => h(MediaTooSmall, { item: entry, noteId })),
        )
    },
  })
  return mountSuspended(Host)
}

describe('the library opened from a field', () => {
  it('badges the small picture with the sentence of the field, and leaves the large one alone', async () => {
    const wrapper = await library([item('big', 1600, 900), item('small', 800, 600)])
    const badges = wrapper.findAll('[data-test="media-too-small"]')
    expect(badges).toHaveLength(1)
    expect(badges[0]!.text()).toContain(en['mediaSize.badge'])
    expect(badges[0]!.text()).toContain('It is 800 pixels wide')
  })

  it('keeps the sentence out of the name of what holds it, under the id that describes it', async () => {
    const wrapper = await library([item('small', 800, 600)], true, 'note-small')
    const note = wrapper.find('#note-small')
    expect(note.text()).toContain('It is 800 pixels wide')
    expect(note.attributes('aria-hidden')).toBe('true')
  })

  it('shows the sentence at a tap', async () => {
    const wrapper = await library([item('small', 800, 600)])
    expect(wrapper.findComponent(Tooltip).props('touch')).toBe(true)
  })

  it('shows nothing where no field asked for a size', async () => {
    const wrapper = await library([item('small', 800, 600)], false)
    expect(wrapper.find('[data-test="media-too-small"]').exists()).toBe(false)
  })
})
