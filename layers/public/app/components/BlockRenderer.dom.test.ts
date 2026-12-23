import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it, vi } from 'vitest'
import { createSSRApp, defineComponent, h, nextTick, ref, type VNode } from 'vue'
import { useNuxtApp } from '#imports'
import BlockRenderer from './BlockRenderer.vue'
import { BLOCK_ERROR_MARK } from '../utils/block-error-mark'

vi.mock('#kestrel/blocks', async () => {
  const { defineComponent, h } = await import('vue')
  return {
    blockComponents: {
      shell: defineComponent({ setup: (_, { slots }) => () => h('section', { class: 'shell' }, slots.default?.()) }),
      plain: defineComponent({ props: { text: { type: String, default: '' } }, setup: (props) => () => h('p', { class: 'plain' }, props.text) }),
      boom: defineComponent({
        setup() {
          throw new Error('props.items is undefined')
        },
      }),
    },
  }
})

const nodes = [
  { id: 'a', type: 'plain', props: { text: 'Hello' } },
  { id: 'b', type: 'boom', props: {} },
  { id: 'c', type: 'banner', props: {} },
]

function marker(wrapper: { findAll(selector: string): { attributes(name: string): string | undefined; html(): string; text(): string; element: Element }[] }, type: string) {
  const found = wrapper.findAll('.block-marker').find((candidate) => candidate.attributes('data-type') === type)
  if (found === undefined) throw new Error(`no block marker for ${type}`)
  return found
}

describe('BlockRenderer', () => {
  it('shows the error of a throwing block and the hint for an unknown type to an editor', async () => {
    const wrapper = await mountSuspended(BlockRenderer, {
      props: { nodes, editable: true, errorLabel: 'This block could not be shown:', unknownLabel: (type: string) => `Unknown block type: ${type}` },
    })

    expect(marker(wrapper, 'plain').text()).toBe('Hello')
    const error = marker(wrapper, 'boom').element.querySelector('.block-marker__error')
    expect(error?.getAttribute('role')).toBe('alert')
    expect(error?.querySelector('span')?.textContent).toBe('This block could not be shown:')
    expect(marker(wrapper, 'banner').element.querySelector('.block-marker__unknown')?.textContent).toBe('Unknown block type: banner')
  })

  it('names the failed block and the cause in a preview that knows the labels', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const causes = { block: { text: 'Error in the block.' }, source: { text: 'Data source not reachable.' } }
    const mark = ref({ label: 'This block could not be shown:', causes, names: { lang: 'de', byType: { boom: 'Preisliste' } } })
    const wrapper = await mountSuspended(BlockRenderer, { props: { nodes, unknownLabel: () => 'Unknown block type.' }, global: { provide: { [BLOCK_ERROR_MARK]: mark } } })

    expect([...marker(wrapper, 'boom').element.querySelectorAll('.block-marker__error > span')].map((part) => part.textContent)).toEqual(['This block could not be shown:', 'Error in the block.'])
    expect(marker(wrapper, 'banner').element.querySelector('.block-marker__unknown strong')?.textContent).toBe('Banner')
    expect(error).toHaveBeenCalledWith('kestrel: block "boom" (position 2) failed to render:', expect.objectContaining({ message: 'props.items is undefined' }))
    error.mockRestore()

    const name = marker(wrapper, 'boom').element.querySelector('.block-marker__error strong')
    expect(name?.textContent).toBe('Preisliste')
    expect(name?.getAttribute('lang')).toBe('de')
  })

  it('leaves the marker of a throwing block and of an unknown type empty without labels, and renders the rest', async () => {
    const wrapper = await mountSuspended(BlockRenderer, { props: { nodes } })

    expect(marker(wrapper, 'plain').text()).toBe('Hello')
    expect(marker(wrapper, 'boom').element.children).toHaveLength(0)
    expect(marker(wrapper, 'banner').element.children).toHaveLength(0)
  })

  describe('where the server left a block out', () => {
    const LEFT_OUT = '<!--kestrel:left-out-->'
    const markerHtml = (type: string, inner: string) => `<div class="block-marker" data-type="${type}"><!----><!---->${inner}</div>`
    const listHtml = (...markers: string[]) => `<!--[-->${markers.join('')}<!--]-->`
    const healthy = '<!--[--><p class="plain">Hello</p><!--]-->'

    async function hydrate(html: string, render: () => VNode | VNode[]) {
      const app = useNuxtApp()
      const error = vi.spyOn(console, 'error').mockImplementation(() => undefined)
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
      const host = document.createElement('div')
      host.innerHTML = html
      const page = createSSRApp(defineComponent({ setup: () => render }))
      Object.assign(page._context, { provides: { ...app.vueApp._context.provides }, config: app.vueApp.config })
      const kept = [...host.querySelectorAll('.plain')]
      app.vueApp.runWithContext(() => page.mount(host))
      const first = [...host.querySelectorAll('.plain')]
      await nextTick()
      const said = [...warn.mock.calls, ...error.mock.calls].map((call) => String(call[0]))
      const result = { kept, first, shown: [...host.querySelectorAll('.plain')], mismatches: said.filter((text) => /hydration/i.test(text)), failures: said.filter((text) => text.startsWith('kestrel:')) }
      page.unmount()
      error.mockRestore()
      warn.mockRestore()
      return result
    }

    it('hydrates without a mismatch and shows the block once the page is mounted', async () => {
      const { first, shown, mismatches } = await hydrate(listHtml(markerHtml('plain', LEFT_OUT)), () => h(BlockRenderer, { nodes: nodes.slice(0, 1) }))
      expect(first).toEqual([])
      expect(shown.map((node) => node.textContent)).toEqual(['Hello'])
      expect(mismatches).toEqual([])
    })

    it('leaves the block at the same place of another list alone', async () => {
      const html = `<!--[-->${listHtml(markerHtml('plain', LEFT_OUT))}${listHtml(markerHtml('plain', healthy))}<!--]-->`
      const { kept, first, shown, mismatches } = await hydrate(html, () => [h(BlockRenderer, { nodes: nodes.slice(0, 1) }), h(BlockRenderer, { nodes: nodes.slice(0, 1) })])
      expect(kept).toHaveLength(1)
      expect(first).toEqual(kept)
      expect(shown).toHaveLength(2)
      expect(shown[1]).toBe(kept[0])
      expect(mismatches).toEqual([])
    })

    it('logs one line when the block fails in the browser as well', async () => {
      const { failures, mismatches } = await hydrate(listHtml(markerHtml('boom', LEFT_OUT)), () => h(BlockRenderer, { nodes: nodes.slice(1, 2) }))
      expect(failures).toEqual(['kestrel: block "boom" (position 1) failed to render:'])
      expect(mismatches).toEqual([])
    })
  })

  it('skips a hidden block and everything inside it for a visitor and keeps a slot whose children are all hidden empty', async () => {
    const wrapper = await mountSuspended(BlockRenderer, {
      props: {
        nodes: [
          { id: 'a', type: 'plain', props: { text: 'Shown' } },
          { id: 'b', type: 'plain', props: { text: 'Hidden' }, hidden: true },
          { id: 'c', type: 'shell', slots: { default: [{ id: 'd', type: 'plain', props: { text: 'Hidden inside' }, hidden: true }] } },
          { id: 'e', type: 'shell', hidden: true, slots: { default: [{ id: 'f', type: 'plain', props: { text: 'Inside a hidden block' } }] } },
        ],
      },
    })

    expect(wrapper.findAll('.plain').map((block) => block.text())).toEqual(['Shown'])
    expect(wrapper.findAll('.shell')).toHaveLength(1)
    expect(wrapper.find('.shell').element.children).toHaveLength(0)
    expect(wrapper.text()).not.toContain('Hidden')
  })

  it('renders a hidden block in the editor canvas', async () => {
    const wrapper = await mountSuspended(BlockRenderer, {
      props: { nodes: [{ id: 'a', type: 'plain', props: { text: 'Shown' } }, { id: 'b', type: 'plain', props: { text: 'Hidden' }, hidden: true }], editable: true },
    })

    expect(wrapper.findAll('.plain').map((block) => block.text())).toEqual(['Shown', 'Hidden'])
  })

  it('marks a hidden block in the editor canvas with a label chip in real text, also while it is selected', async () => {
    const wrapper = await mountSuspended(BlockRenderer, {
      props: {
        nodes: [{ id: 'a', type: 'plain', props: { text: 'Shown' } }, { id: 'b', type: 'plain', props: { text: 'Hidden' }, hidden: true }],
        editable: true,
        selectedId: 'b',
        hiddenLabel: 'Ausgeblendet',
        hiddenLang: 'de',
      },
    })

    expect(marker(wrapper, 'plain').element.classList.contains('block-marker--hidden')).toBe(false)
    const hidden = wrapper.findAll('.block-marker').find((candidate) => candidate.text().includes('Hidden'))
    expect(hidden?.classes()).toEqual(expect.arrayContaining(['block-marker--hidden', 'block-marker--selected']))
    const chip = hidden?.find('.block-marker__hidden')
    expect(chip?.text()).toBe('Ausgeblendet')
    expect(chip?.attributes('lang')).toBe('de')
    expect(wrapper.findAll('.block-marker__hidden')).toHaveLength(1)
  })

  it('names the selected block on its frame, hidden from assistive technology, and nowhere else', async () => {
    const outer = [{ id: 'o', type: 'shell', slots: { default: [{ id: 'i', type: 'plain', props: { text: 'Inner' } }] } }, { id: 'a', type: 'plain', props: { text: 'Other' } }]
    const wrapper = await mountSuspended(BlockRenderer, { props: { nodes: outer, editable: true, selectedId: 'i', selectedLabel: 'Plain text' } })

    const names = wrapper.findAll('.block-marker__name')
    expect(names).toHaveLength(1)
    expect(names[0]!.text()).toBe('Plain text')
    expect(names[0]!.attributes('aria-hidden')).toBe('true')
    expect(wrapper.findAll('.shell .block-marker--selected > .block-marker__name')).toHaveLength(1)

    await wrapper.setProps({ selectedLabel: undefined })
    expect(wrapper.find('.block-marker__name').exists()).toBe(false)
    await wrapper.setProps({ selectedLabel: 'Plain text', editable: false })
    expect(wrapper.find('.block-marker__name').exists()).toBe(false)
  })

  it('moves the name tab inside a block that starts at the top of the page, and keeps it above any other block', async () => {
    const nodes = [{ id: 'a', type: 'plain', props: { text: 'A' } }]
    const props = { nodes, editable: true, selectedId: 'a', selectedLabel: 'Plain text' }
    const height = vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(20)
    const top = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect')

    top.mockReturnValue(new DOMRect(0, 0, 100, 100))
    const flush = await mountSuspended(BlockRenderer, { props })
    expect(flush.find('.block-marker__name').attributes('data-inside')).toBeDefined()

    top.mockReturnValue(new DOMRect(0, 120, 100, 100))
    const below = await mountSuspended(BlockRenderer, { props })
    expect(below.find('.block-marker__name').attributes('data-inside')).toBeUndefined()

    height.mockRestore()
    top.mockRestore()
  })

  it('places the name tab again when the label grows with the preview zoom, and stops watching on unmount', async () => {
    const observers: { callback: () => void, disconnect: ReturnType<typeof vi.fn> }[] = []
    class FakeObserver {
      callback: () => void
      disconnect = vi.fn()
      observe = vi.fn()
      unobserve = vi.fn()
      constructor(callback: () => void) {
        this.callback = callback
        observers.push(this)
      }
    }
    vi.stubGlobal('ResizeObserver', FakeObserver)
    const height = vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(20)
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 60, 100, 100))

    const wrapper = await mountSuspended(BlockRenderer, { props: { nodes: [{ id: 'a', type: 'plain', props: { text: 'A' } }], editable: true, selectedId: 'a', selectedLabel: 'Plain text' } })
    const name = wrapper.get('.block-marker__name')
    expect(name.attributes('data-inside')).toBeUndefined()

    height.mockReturnValue(80)
    observers.forEach((observer) => observer.callback())
    expect(name.attributes('data-inside')).toBeDefined()

    await wrapper.setProps({ nodes: [{ id: 'z', type: 'plain', props: { text: 'Z' } }, { id: 'a', type: 'plain', props: { text: 'A' } }], selectedId: 'z' })
    height.mockReturnValue(10)
    observers.forEach((observer) => observer.callback())
    expect(wrapper.get('.block-marker__name').attributes('data-inside')).toBeUndefined()
    height.mockReturnValue(80)
    observers.forEach((observer) => observer.callback())
    expect(wrapper.get('.block-marker__name').attributes('data-inside')).toBeDefined()

    wrapper.unmount()
    expect(observers.every((observer) => observer.disconnect.mock.calls.length > 0)).toBe(true)
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('passes the hidden label down to the blocks inside a slot', async () => {
    const wrapper = await mountSuspended(BlockRenderer, {
      props: {
        nodes: [{ id: 'o', type: 'shell', slots: { default: [{ id: 'i', type: 'plain', props: { text: 'Inner' }, hidden: true }] } }],
        editable: true,
        hiddenLabel: 'Hidden',
      },
    })

    expect(wrapper.get('.shell .block-marker--hidden .block-marker__hidden').text()).toBe('Hidden')
  })

  it('shows no chip and no marker to a visitor', async () => {
    const wrapper = await mountSuspended(BlockRenderer, { props: { nodes: [{ id: 'b', type: 'plain', props: { text: 'Hidden' }, hidden: true }], hiddenLabel: 'Hidden' } })

    expect(wrapper.find('.block-marker--hidden').exists()).toBe(false)
    expect(wrapper.find('.block-marker__hidden').exists()).toBe(false)
  })

  it('treats a type named like an object member as unknown', async () => {
    const wrapper = await mountSuspended(BlockRenderer, {
      props: { nodes: [{ id: 'd', type: 'constructor', props: {} }], editable: true, unknownLabel: (type: string) => `Unknown block type: ${type}` },
    })

    expect(marker(wrapper, 'constructor').text()).toBe('Unknown block type: constructor')
  })

  it('shows no error message to a visitor even when an error label is passed', async () => {
    const wrapper = await mountSuspended(BlockRenderer, { props: { nodes, errorLabel: 'This block could not be shown:' } })

    expect(marker(wrapper, 'boom').element.children).toHaveLength(0)
  })

  describe('clicks and keys', () => {
    const nested = [
      { id: 'outer', type: 'shell', props: {}, slots: { default: [{ id: 'inner', type: 'plain', props: { text: 'Inside' } }] } },
    ]

    function withListeners() {
      const onDocument = vi.fn()
      document.addEventListener('click', onDocument)
      return { onDocument, stop: () => document.removeEventListener('click', onDocument) }
    }

    it('lets a click inside a block reach a listener on the document on the live page', async () => {
      const { onDocument, stop } = withListeners()
      const wrapper = await mountSuspended(BlockRenderer, { props: { nodes }, attachTo: document.body })

      await wrapper.find('.plain').trigger('click')

      expect(onDocument).toHaveBeenCalledTimes(1)
      stop()
      wrapper.unmount()
    })

    it('leaves Enter and Space on a block wrapper untouched on the live page', async () => {
      const wrapper = await mountSuspended(BlockRenderer, { props: { nodes }, attachTo: document.body })
      const target = marker(wrapper, 'plain').element

      for (const key of ['Enter', ' ']) {
        const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })
        target.dispatchEvent(event)
        expect(event.defaultPrevented).toBe(false)
      }
      expect(wrapper.emitted('select')).toBeUndefined()
      wrapper.unmount()
    })

    it('selects only the innermost block for a click on an element inside it in the editor', async () => {
      const { onDocument, stop } = withListeners()
      const wrapper = await mountSuspended(BlockRenderer, { props: { nodes: nested, editable: true }, attachTo: document.body })

      await wrapper.find('.plain').trigger('click')

      expect(wrapper.emitted('select')).toEqual([['inner']])
      expect(onDocument).not.toHaveBeenCalled()
      stop()
      wrapper.unmount()
    })

    it('selects a block with Enter or Space on its focused wrapper in the editor, not for a key from inside it', async () => {
      const wrapper = await mountSuspended(BlockRenderer, { props: { nodes: [nodes[0]!], editable: true }, attachTo: document.body })
      const target = marker(wrapper, 'plain').element

      for (const key of ['Enter', ' ']) {
        const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })
        target.dispatchEvent(event)
        expect(event.defaultPrevented).toBe(true)
      }
      expect(wrapper.emitted('select')).toEqual([['a'], ['a']])

      const inside = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })
      target.querySelector('.plain')?.dispatchEvent(inside)
      expect(inside.defaultPrevented).toBe(false)
      expect(wrapper.emitted('select')).toHaveLength(2)
      wrapper.unmount()
    })
  })
})
