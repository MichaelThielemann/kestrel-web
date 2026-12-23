import { mountSuspended } from '@nuxt/test-utils/runtime'
import { expect, it, onTestFinished } from 'vitest'
import { ref } from 'vue'
import MissingImage from './MissingImage.vue'
import { MISSING_IMAGE_LANG } from '../utils/missing-image'
import { BUILT_IN_SITE_TEXTS } from '../utils/site-texts'

it('speaks the language of the editor inside a preview and the page\'s elsewhere, and names it where it differs', async () => {
  const text = async (provide: Record<symbol, unknown>) => {
    const wrapper = await mountSuspended(MissingImage, { global: { provide } })
    onTestFinished(() => wrapper.unmount())
    const label = wrapper.get('.kestrel-missing-image')
    return [label.text(), label.attributes('lang')]
  }
  expect(await text({})).toEqual([BUILT_IN_SITE_TEXTS.de?.previewMissingImage, undefined])
  expect(await text({ [MISSING_IMAGE_LANG]: ref('en') })).toEqual([BUILT_IN_SITE_TEXTS.en?.previewMissingImage, 'en'])
})
