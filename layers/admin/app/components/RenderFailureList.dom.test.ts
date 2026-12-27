import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it } from 'vitest'
import { en } from '#kestrel-admin/i18n/en'
import RenderFailureList from './RenderFailureList.vue'

const account = { manages: false }

mockNuxtImport('useCapabilities', () => () => ({ has: () => account.manages }))

const failure = {
  rows: [{ key: 'page', cause: 'Error in the code.' }],
  where: 'An administrator can look up the cause.',
}

describe('RenderFailureList', () => {
  it('shows where to turn as the fix line of who cannot look there', async () => {
    account.manages = false
    const wrapper = await mountSuspended(RenderFailureList, { props: { failure } })

    expect(wrapper.get('.fix-line').text()).toBe(`${en['fix.label']}: ${failure.where}`)
    expect(wrapper.find('.render-failure__where').exists()).toBe(false)
  })

  it('puts it on the one fix line behind what repairs the page', async () => {
    account.manages = false
    const wrapper = await mountSuspended(RenderFailureList, {
      props: { failure: { ...failure, fix: 'Hide the block.' } },
    })

    expect(wrapper.findAll('.fix-line').map((line) => line.text())).toEqual([
      `${en['fix.label']}: Hide the block. ${failure.where}`,
    ])
  })

  it('leads to a field of the page only where the page is open', async () => {
    const text = { ...failure, rows: [{ key: 'text-0', name: 'SEO', place: '/seo/intro', cause: 'Too deep.' }] }
    expect(
      (await mountSuspended(RenderFailureList, { props: { failure: text } })).find('.render-failure__jump').exists(),
    ).toBe(false)
    const wrapper = await mountSuspended(RenderFailureList, { props: { failure: text, leadsToFields: true } })
    await wrapper.get('.render-failure__jump').trigger('click')
    expect(wrapper.emitted('place')).toEqual([['/seo/intro']])
  })

  it('keeps it a plain sentence for who may manage the system', async () => {
    account.manages = true
    const wrapper = await mountSuspended(RenderFailureList, { props: { failure } })

    expect(wrapper.get('.render-failure__where').text()).toBe(failure.where)
    expect(wrapper.find('.fix-line').exists()).toBe(false)
  })
})
