import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it } from 'vitest'
import { en } from '#kestrel-admin/i18n/en'
import EditorDraftOffer from './EditorDraftOffer.vue'

describe('EditorDraftOffer', () => {
  it('disables restore and discard while the entry saves', async () => {
    const wrapper = await mountSuspended(EditorDraftOffer, { props: { stale: false, savedAt: 0, disabled: true } })
    const buttons = wrapper
      .findAll('button')
      .filter((b) => [en['editor.draftRestore'], en['editor.draftDiscard']].includes(b.text()))
    expect(buttons).toHaveLength(2)
    for (const button of buttons) expect(button.attributes('disabled')).toBeDefined()
  })
})
