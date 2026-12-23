import { defineComponent, h } from 'vue'
import { mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { afterEach, describe, expect, it, vi } from 'vitest'
import PreviewPage from './[key].vue'
import BlockRenderer from '../../components/BlockRenderer.vue'
import { previewStorageKey } from '#kestrel-core/app/utils/preview-channel'

vi.mock('#kestrel/blocks', async (importOriginal) => {
  const real = await importOriginal<typeof import('#kestrel/blocks')>()
  const boom = {
    setup() {
      throw new Error('props.items is undefined')
    },
  }
  return { ...real, blockComponents: { ...real.blockComponents, boom } }
})

const Blog = defineComponent({
  props: { document: { type: Object, required: true }, collection: { type: String, required: true } },
  setup: (props) => () => h('section', { class: 'blog-view' }, `${props.collection}: ${String(Reflect.get(props.document, 'title'))}`),
})

describe('the preview of a mounted collection\'s document', () => {
  const unregisterAll: (() => void)[] = []

  afterEach(() => {
    unregisterAll.splice(0).forEach((unregister) => unregister())
    sessionStorage.clear()
  })

  function snapshot(collection: string | undefined) {
    const document = { id: 'b1', slug: 'hallo', title: 'Hallo', body: [], seo: null, layout: null }
    sessionStorage.setItem(previewStorageKey('b1'), JSON.stringify({ document, locale: 'de', ...(collection === undefined ? {} : { collection }) }))
    unregisterAll.push(registerEndpoint('/api/settings', { method: 'GET', handler: () => ({ id: 's1', title: 'Site' }) }))
  }

  it('renders it with the component named after its collection, as the site does', async () => {
    snapshot('blog')
    const wrapper = await mountSuspended(PreviewPage, { route: '/_preview/b1', global: { components: { Blog } } })
    await vi.waitFor(() => expect(wrapper.find('.blog-view').text()).toBe('blog: Hallo'))
  })

  it('renders a page with the page template', async () => {
    snapshot(undefined)
    const wrapper = await mountSuspended(PreviewPage, { route: '/_preview/b1', global: { components: { Blog } } })
    await vi.waitFor(() => expect(wrapper.find('article.site-page').exists()).toBe(true))
    expect(wrapper.find('.blog-view').exists()).toBe(false)
  })

  describe('hidden blocks', () => {
    const body = [
      { id: 'a', type: 'hero', props: { heading: 'Visible' } },
      { id: 'b', type: 'hero', props: { heading: 'Secret' }, hidden: true, slots: { default: [{ id: 'c', type: 'hero', props: { heading: 'Inner' }, hidden: true }] } },
      { id: 'd', type: 'hero', props: { heading: 'Draft' }, hidden: true },
    ]

    function snapshotWithHidden(blocks: unknown[] = body): void {
      const document = { id: 'b1', slug: 'hallo', title: 'Hallo', body: blocks, seo: null, layout: null }
      sessionStorage.setItem(previewStorageKey('b1'), JSON.stringify({ document, locale: 'en' }))
      unregisterAll.push(registerEndpoint('/api/settings', { method: 'GET', handler: () => ({ id: 's1', title: 'Site' }) }))
    }

    it('shows the visitor view in the preview tab: hidden blocks left out and a banner with their number', async () => {
      snapshotWithHidden()
      const wrapper = await mountSuspended(PreviewPage, { route: '/_preview/b1' })
      await vi.waitFor(() => expect(wrapper.find('article.site-page').exists()).toBe(true))

      expect(wrapper.findAll('.block-marker').map((marker) => marker.attributes('data-type'))).toEqual(['hero'])
      expect(wrapper.text()).not.toContain('Secret')
      expect(wrapper.findAll('.preview-page__banner').map((banner) => banner.text())).toContain('2 hidden blocks are not shown.')
    })

    it('words the banner for a single hidden block in the singular', async () => {
      snapshotWithHidden(body.slice(0, 2))
      const wrapper = await mountSuspended(PreviewPage, { route: '/_preview/b1' })
      await vi.waitFor(() => expect(wrapper.find('article.site-page').exists()).toBe(true))

      expect(wrapper.findAll('.preview-page__banner').map((banner) => banner.text())).toContain('1 hidden block is not shown.')
    })

    it('shows the hidden blocks marked and no banner in the editor canvas', async () => {
      snapshotWithHidden()
      const wrapper = await mountSuspended(PreviewPage, { route: '/_preview/b1?embed=1' })
      await vi.waitFor(() => expect(wrapper.find('article.site-page').exists()).toBe(true))

      expect(wrapper.findAll('.block-marker--hidden')).toHaveLength(3)
      expect(wrapper.get('.block-marker--hidden .block-marker__hidden').text()).toBe('Hidden')
      expect(wrapper.text()).not.toContain('hidden blocks are not shown')
    })
  })

  describe('a block that fails to render', () => {
    const Mounted = defineComponent({
      props: { document: { type: Object, required: true } },
      setup: (props) => () => h(BlockRenderer, { nodes: Reflect.get(props.document, 'body') }),
    })
    const cause = 'Block could not be rendered: Error in the block.'

    async function errorsAt(route: string, extra: Record<string, unknown> = {}): Promise<string[]> {
      const document = { id: 'b1', slug: 'hallo', title: 'Hallo', body: [{ id: 'a', type: 'boom', props: {} }], seo: null, layout: null }
      sessionStorage.setItem(previewStorageKey('b1'), JSON.stringify({ document, locale: 'en', ...extra }))
      unregisterAll.push(registerEndpoint('/api/settings', { method: 'GET', handler: () => ({ id: 's1', title: 'Site' }) }))
      const wrapper = await mountSuspended(PreviewPage, { route, global: { components: { Blog: Mounted } } })
      await vi.waitFor(() => expect(wrapper.find('.block-marker').exists()).toBe(true))
      return wrapper.findAll('.block-marker__error').map((mark) => mark.text())
    }

    it.each([
      ['the editor canvas', '/_preview/b1?embed=1', {}],
      ['the preview tab', '/_preview/b1', {}],
      ['a stored version', '/_preview/b1?embed=1', { readOnly: true }],
      ['the view of a mounted collection', '/_preview/b1', { collection: 'blog' }],
    ])('is marked with its cause and without the message in %s', async (_name, route, extra) => {
      expect(await errorsAt(route, extra)).toEqual([cause])
    })
  })

  describe('a read-only snapshot in the embedded view', () => {
    const body = [{ id: 'a', type: 'hero', props: { heading: 'Visible' } }]

    function snapshotWith(extra: Record<string, unknown>): void {
      const document = { id: 'b1', slug: 'hallo', title: 'Hallo', body, seo: null, layout: null }
      sessionStorage.setItem(previewStorageKey('b1'), JSON.stringify({ document, locale: 'en', ...extra }))
      unregisterAll.push(registerEndpoint('/api/settings', { method: 'GET', handler: () => ({ id: 's1', title: 'Site' }) }))
    }

    it('marks no block as selectable or hoverable', async () => {
      snapshotWith({ readOnly: true })
      const wrapper = await mountSuspended(PreviewPage, { route: '/_preview/b1?embed=1' })
      await vi.waitFor(() => expect(wrapper.find('article.site-page').exists()).toBe(true))
      expect(wrapper.find('.block-marker').exists()).toBe(true)
      expect(wrapper.find('.block-marker--editable').exists()).toBe(false)
    })

    it('keeps the blocks selectable without the flag', async () => {
      snapshotWith({})
      const wrapper = await mountSuspended(PreviewPage, { route: '/_preview/b1?embed=1' })
      await vi.waitFor(() => expect(wrapper.find('.block-marker--editable').exists()).toBe(true))
    })
  })
})
