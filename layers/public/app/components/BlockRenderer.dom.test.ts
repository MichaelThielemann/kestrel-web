import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it, vi } from 'vitest'
import BlockRenderer from './BlockRenderer.vue'

vi.mock('#kestrel/blocks', async () => {
  const { defineComponent, h } = await import('vue')
  return {
    blockComponents: {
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
    expect(error?.textContent).toBe('This block could not be shown: props.items is undefined')
    expect(marker(wrapper, 'banner').element.querySelector('.block-marker__unknown')?.textContent).toBe('Unknown block type: banner')
  })

  it('leaves the marker of a throwing block and of an unknown type empty without labels, and renders the rest', async () => {
    const wrapper = await mountSuspended(BlockRenderer, { props: { nodes } })

    expect(marker(wrapper, 'plain').text()).toBe('Hello')
    expect(marker(wrapper, 'boom').element.children).toHaveLength(0)
    expect(marker(wrapper, 'banner').element.children).toHaveLength(0)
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
})
