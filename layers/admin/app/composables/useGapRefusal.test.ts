import { describe, expect, it, vi } from 'vitest'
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
      named: () => 'Level, Level (EN)', links: () => [], empty: () => [], shared: () => false, elsewhere: () => [],
    })
    refusal.hold({ lead: 'editor.notSaved', online: false }, true, [{ locale: 'en', paths: ['/level'], total: 1 }])

    expect(refusal.follow()).toBe(true)
    expect(plainText(formError.value)).toContain(t('gaps.empty', { places: 'Level, Level (EN)' }))
    expect(plainText(formError.value)).toContain(t('reason.content.incomplete.fix'))
  })
})

describe('the notice held where only another language lacks the fields', () => {
  function held() {
    const formError = ref<DisplayText>('refused')
    let empty = ['/title', '/level']
    const mark = vi.fn(() => empty)
    const refusal = useGapRefusal({
      formError, t, blocksField: () => '', mark,
      named: (groups) => groups.flatMap((group) => group.paths).join(' '), links: () => [],
      empty: () => empty, shared: (pointer) => pointer === '/level', elsewhere: () => [],
    })
    refusal.hold({ lead: 'editor.notSaved', online: false }, true, [{ locale: 'en', paths: ['/heading', '/level'], total: 2 }], false)
    return { formError, mark, refusal, fill: (next: string[]) => { empty = next } }
  }

  it('names what the refusal named and nothing of the language shown', () => {
    const { formError, mark, refusal } = held()

    expect(refusal.follow()).toBe(true)
    expect(plainText(formError.value)).toContain(t('gaps.empty', { places: '/heading /level' }))
    expect(mark).not.toHaveBeenCalled()
  })

  it('drops a shared field once it is filled, and goes with its last place', () => {
    const { formError, refusal, fill } = held()
    fill(['/title'])
    refusal.follow()

    expect(plainText(formError.value)).toContain(t('gaps.empty_one', { places: '/heading' }))
    expect(plainText(formError.value)).not.toContain('/level')
  })
})
