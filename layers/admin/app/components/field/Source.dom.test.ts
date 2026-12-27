import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it } from 'vitest'
import { en } from '#kestrel-admin/i18n/en'
import Source from './Source.vue'

const props = { name: 'Title', locale: 'de', text: 'Hallo Welt', canCopy: true }

describe('field source', () => {
  it('starts collapsed, names the source language and keeps the text in that language', async () => {
    const wrapper = await mountSuspended(Source, { props })
    const details = wrapper.get('details')
    expect(details.attributes('open')).toBeUndefined()
    expect(wrapper.get('summary').text()).toBe(en['translationSource.summary'].replace('{locale}', 'DE'))
    expect(wrapper.get('.field-source__text').attributes('lang')).toBe('de')
    expect(wrapper.get('.field-source__text').text()).toBe('Hallo Welt')
  })

  it('offers to take the source over, named by the field, and says so with the click', async () => {
    const wrapper = await mountSuspended(Source, { props })
    const button = wrapper.get('button')
    expect(button.text()).toBe(en['translationSource.copy'].replace('{field}', 'Title'))
    expect(button.attributes('aria-label')).toBeUndefined()
    await button.trigger('click')
    expect(wrapper.emitted('copy')).toHaveLength(1)
  })

  it('makes the scrolling source text a named region that the keyboard reaches, and never breaks a hyphenated name', async () => {
    const wrapper = await mountSuspended(Source, { props: { ...props, name: 'Meta-Titel' } })
    const text = wrapper.get('.field-source__text')
    expect(text.attributes('tabindex')).toBe('0')
    expect(text.attributes('role')).toBe('region')
    expect(text.attributes('aria-label')).toBe(
      en['translationSource.region'].replace('{locale}', 'DE').replace('{field}', 'Meta-Titel'),
    )
    expect(wrapper.get('button').text()).toBe(en['translationSource.copy'].replace('{field}', 'Meta\u2011Titel'))
  })

  it('says that an empty source is empty and offers nothing to take over', async () => {
    const wrapper = await mountSuspended(Source, { props: { ...props, text: '', empty: true } })
    expect(wrapper.get('.field-source__empty').text()).toBe(en['translationSource.empty'].replace('{locale}', 'DE'))
    expect(wrapper.find('button').exists()).toBe(false)
    expect(wrapper.find('.field-source__text').exists()).toBe(false)
  })

  it('disables the takeover while the field already equals the source and says why', async () => {
    const wrapper = await mountSuspended(Source, { props: { ...props, same: true } })
    expect(wrapper.get('button').attributes('disabled')).toBeDefined()
    expect(wrapper.get('.ui-disabled-hint').attributes('tabindex')).toBe('0')
    await wrapper.get('button').trigger('click')
    expect(wrapper.emitted('copy')).toBeUndefined()
  })

  it('shows the text without the button to a reader who may not write', async () => {
    const wrapper = await mountSuspended(Source, { props: { ...props, canCopy: false } })
    expect(wrapper.find('button').exists()).toBe(false)
    expect(wrapper.get('.field-source__text').text()).toBe('Hallo Welt')
  })

  it('keeps the copy button in place and locks it while locked', async () => {
    const wrapper = await mountSuspended(Source, { props: { ...props, locked: true } })
    await wrapper.get('summary').trigger('click')
    expect(wrapper.get('button.ui-button').attributes('disabled')).toBeDefined()
  })
})
