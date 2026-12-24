import { mountSuspended } from '@nuxt/test-utils/runtime'
import { flushPromises } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h } from 'vue'
import type { FieldDef } from '#kestrel-admin/types/kestrel'
import Repeater from '../components/field/Repeater.vue'
import { goToPlace } from './go-to-place'

const field: FieldDef = { type: 'repeater', options: { fields: { from: { type: 'text', required: true }, to: { type: 'text', required: true } } } }
const rows = Array.from({ length: 5 }, (_, i) => ({ from: `/${i}`, to: '' }))

const unmount: (() => void)[] = []
afterEach(() => unmount.splice(0).forEach((done) => done()))

async function mountForm() {
  const Host = defineComponent({
    setup: () => () => h('form', [h('div', { 'data-field-key': 'rules' }, [h(Repeater, { field, name: 'Rules', fieldKey: 'rules', locale: 'en', modelValue: rows })])]),
  })
  const wrapper = await mountSuspended(Host, { attachTo: document.body })
  unmount.push(() => wrapper.unmount())
  return wrapper
}

describe('going to a place a notice names', () => {
  it('opens the row and focuses its field', async () => {
    const wrapper = await mountForm()
    const showBlock = vi.fn<(id: string) => void>()
    const fifth = () => wrapper.findAll('.ui-repeater__row')[4]!
    expect(fifth().classes()).not.toContain('is-open')

    await goToPlace(wrapper.get('form').element, '/rules/4/to', { blocksField: '', values: {}, showBlock })
    await flushPromises()

    expect(fifth().classes()).toContain('is-open')
    expect(document.activeElement).toBe(fifth().findAll('input')[1]!.element)
  })

  it('opens the row a place ends in and focuses its first field', async () => {
    const wrapper = await mountForm()
    const fifth = () => wrapper.findAll('.ui-repeater__row')[4]!

    await goToPlace(wrapper.get('form').element, '/rules/4', { blocksField: '', values: {}, showBlock: () => {} })
    await flushPromises()

    expect(fifth().classes()).toContain('is-open')
    expect(document.activeElement).toBe(fifth().findAll('input')[0]!.element)
  })

  it('focuses the first refused field of the row a place ends in', async () => {
    const wrapper = await mountForm()
    const fifth = () => wrapper.findAll('.ui-repeater__row')[4]!
    fifth().findAll('input')[1]!.element.setAttribute('aria-invalid', 'true')

    await goToPlace(wrapper.get('form').element, '/rules/4', { blocksField: '', values: {}, showBlock: () => {} })
    await flushPromises()

    expect(document.activeElement).toBe(fifth().findAll('input')[1]!.element)
  })

  it('shows the block a place lies in, at any depth of slots', async () => {
    const form = document.createElement('form')
    form.innerHTML = '<div class="block-fields" data-history-panel="inner"><div data-field-key="heading"><input></div></div>'
    document.body.append(form)
    unmount.push(() => form.remove())
    const showBlock = vi.fn<(id: string) => void>()
    const values = { body: [{ id: 'outer', slots: { main: [{ id: 'inner' }] } }] }

    await goToPlace(form, '/body/0/slots/main/0/props/heading', { blocksField: 'body', values, showBlock })

    expect(showBlock).toHaveBeenCalledWith('inner')
    expect(document.activeElement).toBe(form.querySelector('input'))
  })

  it('waits for a field that is rendered after its block', async () => {
    const form = document.createElement('form')
    form.innerHTML = '<div data-field-key="title"></div>'
    document.body.append(form)
    unmount.push(() => form.remove())
    setTimeout(() => { form.firstElementChild!.innerHTML = '<input>' }, 60)

    await goToPlace(form, '/title', { blocksField: '', values: {}, showBlock: () => {} })

    expect(document.activeElement).toBe(form.querySelector('input'))
  })

  it('goes to the first refused field of a block where the place names only the block', async () => {
    const form = document.createElement('form')
    form.innerHTML = '<div class="block-fields" data-history-panel="b1"><h3 class="block-fields__title" tabindex="-1">Hero</h3><input><input aria-invalid="true"></div>'
    document.body.append(form)
    unmount.push(() => form.remove())

    await goToPlace(form, '/body/0', { blocksField: 'body', values: { body: [{ id: 'b1' }] }, showBlock: () => {} })

    expect(document.activeElement).toBe(form.querySelector('[aria-invalid="true"]'))
  })

  it('ends at the place chosen last where one is chosen before the other is reached', async () => {
    const form = document.createElement('form')
    form.innerHTML = '<div data-field-key="late"></div><div data-field-key="title"><input></div>'
    document.body.append(form)
    unmount.push(() => form.remove())
    setTimeout(() => { form.firstElementChild!.innerHTML = '<input>' }, 60)
    const there = { blocksField: '', values: {}, showBlock: () => {} }

    await Promise.all([goToPlace(form, '/late', there), goToPlace(form, '/title', there)])

    expect(document.activeElement).toBe(form.querySelector('[data-field-key="title"] input'))
  })
})
