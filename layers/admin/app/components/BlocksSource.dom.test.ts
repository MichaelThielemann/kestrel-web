import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it } from 'vitest'
import { en } from '#kestrel-admin/i18n/en'
import BlocksSource from './BlocksSource.vue'

const blocks = [
  { id: 'a', name: 'Text', icon: 'file-text', excerpt: 'Erster Absatz', text: 'Erster Absatz\nmit mehr' },
  { id: 'b', name: 'Bild', icon: 'image', excerpt: '', text: '' },
]

describe('BlocksSource', () => {
  it('lists the missing blocks like the block tree does, with their count in brackets, and starts collapsed', async () => {
    const wrapper = await mountSuspended(BlocksSource, { props: { locale: 'de', blocks, canCopy: true } })
    expect(wrapper.get('details').attributes('open')).toBeUndefined()
    expect(wrapper.get('summary').text()).toContain(en['translationSource.blocksSummary'].replace('{locale}', 'DE'))
    expect(wrapper.get('summary').text()).toMatch(/\(2\)$/)
    expect(wrapper.find('summary .ui-badge').exists()).toBe(false)
    const rows = wrapper.findAll('.blocks-source__row')
    expect(rows[0]?.get('.blocks-source__name').text()).toBe('Text')
    expect(rows[0]?.get('.blocks-source__excerpt').text()).toBe('Erster Absatz')
    expect(rows[0]?.text()).not.toContain('–')
  })

  it('offers one insert button whose accessible name starts with its visible text and says what it inserts', async () => {
    const wrapper = await mountSuspended(BlocksSource, { props: { locale: 'de', blocks, canCopy: true } })
    const button = wrapper.get('button')
    expect(button.text()).toBe(en['translationSource.copyBlocks'])
    expect(button.attributes('aria-label')).toBe('Insert: missing blocks from DE')
    await button.trigger('click')
    expect(wrapper.emitted('copy')).toHaveLength(1)
  })

  it('has no button for a reader who may not write', async () => {
    const wrapper = await mountSuspended(BlocksSource, { props: { locale: 'de', blocks, canCopy: false } })
    expect(wrapper.find('button').exists()).toBe(false)
  })
})
