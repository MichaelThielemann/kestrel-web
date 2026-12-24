import { describe, expect, it } from 'vitest'
import { ref } from 'vue'
import { catalogTranslate } from '../i18n/__fixtures__/catalog-translate'
import { plainText, type DisplayText } from '../utils/display-text'
import { useGapRefusal } from './useGapRefusal'

const t = catalogTranslate('en')

describe('the notice held for empty required fields', () => {
  it('counts the places of every language for its number', () => {
    const formError = ref<DisplayText>('refused')
    const refusal = useGapRefusal({
      formError, t, blocksField: () => '', mark: () => ['/level'],
      named: () => 'Level, Level (EN)', links: () => [],
    })
    refusal.hold({ lead: 'editor.notSaved', online: false }, true, [{ locale: 'en', paths: ['/level'], total: 1 }])

    expect(refusal.follow()).toBe(true)
    expect(plainText(formError.value)).toContain(t('gaps.empty', { places: 'Level, Level (EN)' }))
    expect(plainText(formError.value)).toContain(t('reason.content.incomplete.fix'))
  })
})
