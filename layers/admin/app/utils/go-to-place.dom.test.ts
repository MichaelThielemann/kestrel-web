import { mountSuspended } from '@nuxt/test-utils/runtime'
import { flushPromises } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h } from 'vue'
import type { FieldDef } from '#kestrel-admin/types/kestrel'
import Repeater from '../components/field/Repeater.vue'
import { goToPlace } from './go-to-place'

const field: FieldDef = {
  type: 'repeater',
  options: { fields: { from: { type: 'text', required: true }, to: { type: 'text', required: true } } },
}
const rows = Array.from({ length: 5 }, (_, i) => ({ from: `/${i}`, to: '' }))

const unmount: (() => void)[] = []
afterEach(() => unmount.splice(0).forEach((done) => done()))

async function mountForm() {
  const Host = defineComponent({
    setup: () => () =>
      h('form', [
        h('div', { 'data-field-key': 'rules' }, [
          h(Repeater, { field, name: 'Rules', fieldKey: 'rules', locale: 'en', modelValue: rows }),
        ]),
      ]),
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

  it('focuses the first control of a refused group, which takes no focus itself', async () => {
    const wrapper = await mountForm()
    const fifth = () => wrapper.findAll('.ui-repeater__row')[4]!
    const field = fifth().findAll('input')[1]!.element
    field.parentElement!.setAttribute('aria-invalid', 'true')

    await goToPlace(wrapper.get('form').element, '/rules/4/to', { blocksField: '', values: {}, showBlock: () => {} })
    await flushPromises()

    expect(document.activeElement).toBe(field)
  })

  it('goes to a refused list itself and to a refused field inside it, each by its own place', async () => {
    const steps: FieldDef = { type: 'repeater', options: { fields: { title: { type: 'text' } } } }
    const links: FieldDef = { type: 'repeater', options: { fields: { steps } } }
    const rowErrors = {
      0: { fields: { steps: { message: 'Too many.', rows: { 1: { fields: { title: 'Too long.' } } } } } },
    }
    const Host = defineComponent({
      setup: () => () =>
        h('form', [
          h('div', { 'data-field-key': 'links' }, [
            h(Repeater, {
              field: links,
              name: 'Links',
              fieldKey: 'links',
              locale: 'en',
              rowErrors,
              modelValue: [{ steps: [{ title: 'a' }, { title: 'b' }] }],
            }),
          ]),
        ]),
    })
    const wrapper = await mountSuspended(Host, { attachTo: document.body })
    unmount.push(() => wrapper.unmount())
    const go = (pointer: string) =>
      goToPlace(wrapper.get('form').element, pointer, { blocksField: '', values: {}, showBlock: () => {} })
    const inner = wrapper.get('[data-field-key="steps"]')

    await go('/links/0/steps')
    expect(document.activeElement).toBe(inner.get('.ui-repeater__add').element)
    await go('/links/0/steps/1/title')
    expect(document.activeElement).toBe(inner.findAll('input')[1]!.element)
  })

  it('goes to the first refused field in a list that is not refused itself', async () => {
    const form = document.createElement('form')
    form.innerHTML =
      '<div data-field-key="links"><fieldset class="ui-repeater"><div class="ui-repeater__row"><input><input aria-invalid="true"></div><button class="ui-repeater__add">Add</button></fieldset></div>'
    document.body.append(form)
    unmount.push(() => form.remove())

    await goToPlace(form, '/links', { blocksField: '', values: {}, showBlock: () => {} })

    expect(document.activeElement).toBe(form.querySelector('[aria-invalid="true"]'))
  })

  it('goes past a list or a group that is refused as a whole to what takes the focus: the marked entry, the add control or the first option', async () => {
    const form = document.createElement('form')
    const list = (entry: string, add: string) =>
      `<ul class="ui-sort-list__rows" role="list" aria-invalid="true"><li class="ui-sort-row"><button>Move</button></li><li class="ui-sort-row${entry}"><button>Move</button><span class="ui-sort-row__warning" tabindex="0"></span></li></ul>${add}`
    form.innerHTML = `<div data-field-key="file">${list(' is-invalid', '<button class="add">Add</button>')}</div>
      <div data-field-key="count">${list(' is-warning', '<button class="add" aria-invalid="true">Add</button>')}</div>
      <div data-field-key="full">${list('', '')}</div>
      <div data-field-key="choice"><div role="group" aria-invalid="true"><input type="checkbox"><input type="checkbox"></div></div>`
    document.body.append(form)
    unmount.push(() => form.remove())
    for (const [name, target] of [
      ['file', '.is-invalid .ui-sort-row__warning'],
      ['count', '.add'],
      ['full', 'button'],
      ['choice', 'input'],
    ] as const) {
      await goToPlace(form, `/${name}`, { blocksField: '', values: {}, showBlock: () => {} })
      expect(document.activeElement).toBe(form.querySelector(`[data-field-key="${name}"] ${target}`))
    }
  })

  it('shows the block a place lies in, at any depth of slots', async () => {
    const form = document.createElement('form')
    form.innerHTML =
      '<div class="block-fields" data-history-panel="inner"><div data-field-key="heading"><input></div></div>'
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
    setTimeout(() => {
      form.firstElementChild!.innerHTML = '<input>'
    }, 60)

    await goToPlace(form, '/title', { blocksField: '', values: {}, showBlock: () => {} })

    expect(document.activeElement).toBe(form.querySelector('input'))
  })

  it('goes to the first refused field of a block where the place names only the block', async () => {
    const form = document.createElement('form')
    form.innerHTML =
      '<div class="block-fields" data-history-panel="b1"><h3 class="block-fields__title" tabindex="-1">Hero</h3><input><input aria-invalid="true"></div>'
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
    setTimeout(() => {
      form.firstElementChild!.innerHTML = '<input>'
    }, 60)
    const there = { blocksField: '', values: {}, showBlock: () => {} }

    await Promise.all([goToPlace(form, '/late', there), goToPlace(form, '/title', there)])

    expect(document.activeElement).toBe(form.querySelector('[data-field-key="title"] input'))
  })

  const markedIn = (form: HTMLElement) => [...form.querySelectorAll('[data-place-mark]')]
  const plainForm = (html: string) => {
    const form = document.createElement('form')
    form.innerHTML = html
    document.body.append(form)
    unmount.push(() => form.remove())
    return form
  }
  const there = { blocksField: '', values: {}, showBlock: () => {} }

  it('goes to the file a place names in a list, not to the first one, and marks its row', async () => {
    const file = (id: string, warning = '') =>
      `<li class="ui-sort-row" id="${id}"><button class="ui-sort-row__grip"></button>${warning}<button data-sort="remove"></button></li>`
    const form = plainForm(
      `<div data-field-key="gallery"><ul class="ui-sort-list__rows">${file('a')}${file('b', '<span class="ui-sort-row__warning" tabindex="0">missing</span>')}${file('c')}</ul></div>`,
    )

    await goToPlace(form, '/gallery/1', there)
    expect(document.activeElement).toBe(form.querySelector('#b .ui-sort-row__warning'))
    expect(markedIn(form).map((element) => element.id)).toEqual(['b'])

    await goToPlace(form, '/gallery/2', there)
    expect(document.activeElement).toBe(form.querySelector('#c .ui-sort-row__grip'))
    expect(markedIn(form).map((element) => element.id)).toEqual(['c'])
  })

  describe('in a media field whose files are not looked up yet', () => {
    const loadingForm = () =>
      plainForm(
        '<div data-field-key="gallery"><div class="field-media" aria-busy="true"><ul class="ui-sort-list__rows"><li class="ui-sort-row" id="a"><button class="ui-sort-row__grip"></button></li></ul></div></div><input id="next">',
      )
    const answer = (form: Element) => {
      form
        .querySelector('#a')
        ?.insertAdjacentHTML('beforeend', '<span class="ui-sort-row__warning" tabindex="0">missing</span>')
      form.querySelector('.field-media')?.removeAttribute('aria-busy')
    }

    it('marks and focuses the row at once and moves on to its warning when it comes', async () => {
      const form = loadingForm()
      await goToPlace(form, '/gallery/0', there)
      expect(document.activeElement).toBe(form.querySelector('.ui-sort-row__grip'))
      expect(markedIn(form).map((element) => element.id)).toEqual(['a'])

      answer(form)
      await vi.waitFor(() => expect(document.activeElement).toBe(form.querySelector('.ui-sort-row__warning')))
      expect(markedIn(form).map((element) => element.id)).toEqual(['a'])
    })

    it('leaves the focus where the editor has put it meanwhile', async () => {
      const form = loadingForm()
      await goToPlace(form, '/gallery/0', there)
      form.querySelector<HTMLElement>('#next')?.focus()

      answer(form)
      await new Promise((resolve) => setTimeout(resolve, 100))
      expect(document.activeElement).toBe(form.querySelector('#next'))
    })
  })

  it('marks the field a place names until the focus leaves it', async () => {
    const form = plainForm(
      '<div data-field-key="office"><button id="choose"></button><button id="clear"></button></div><input id="next">',
    )

    await goToPlace(form, '/office', there)
    expect(document.activeElement?.id).toBe('choose')
    expect(markedIn(form)).toEqual([form.querySelector('[data-field-key="office"]')])

    form.querySelector<HTMLElement>('#clear')?.focus()
    expect(markedIn(form)).toHaveLength(1)
    form.querySelector<HTMLElement>('#next')?.focus()
    expect(markedIn(form)).toEqual([])
  })

  it('marks the row or the block a place ends in', async () => {
    const wrapper = await mountForm()
    const root = wrapper.get<HTMLElement>('form').element
    await goToPlace(root, '/rules/4', there)
    expect(markedIn(root)).toEqual([wrapper.findAll('.ui-repeater__row')[4]!.element])

    const form = plainForm(
      '<div class="block-fields" data-history-panel="b1"><h3 class="block-fields__title" tabindex="-1">Hero</h3><input></div>',
    )
    await goToPlace(form, '/body/0', { blocksField: 'body', values: { body: [{ id: 'b1' }] }, showBlock: () => {} })
    expect(document.activeElement).toBe(form.querySelector('h3'))
    expect(markedIn(form)).toEqual([form.querySelector('h3')])
  })
})
