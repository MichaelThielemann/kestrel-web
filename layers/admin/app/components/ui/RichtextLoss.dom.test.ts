import { mountSuspended } from '@nuxt/test-utils/runtime'
import type { Editor } from '@tiptap/vue-3'
import { nextTick } from 'vue'
import { describe, expect, it, onTestFinished, vi } from 'vitest'
import { boundaryCast } from '#kestrel/cast'
import type { RichtextFieldDefOptions } from '#kestrel-core/app/types/kestrel'
import { resolveRichtextConfig } from '../../utils/richtext-options'
import UiRichtext from './Richtext.vue'
import RichtextToolbar from './RichtextToolbar.vue'

async function mountEditor(content: string, options?: RichtextFieldDefOptions) {
  const wrapper = await mountSuspended(UiRichtext, {
    props: { modelValue: content, locale: 'en', ...(options ? { config: resolveRichtextConfig(options) } : {}) },
    attachTo: document.body,
  })
  onTestFinished(() => wrapper.unmount())
  await vi.waitFor(() => expect(wrapper.find('.ProseMirror').exists()).toBe(true))
  const editor = boundaryCast<Editor>(wrapper.findComponent(RichtextToolbar).props('editor'), 'host')
  return { wrapper, editor }
}

const notice = (wrapper: Awaited<ReturnType<typeof mountEditor>>['wrapper']) => wrapper.find('.ui-richtext__loss')

describe('ui/Richtext warning about formatting the field does not allow', () => {
  it('names every format of the stored content that the field leaves out', async () => {
    const { wrapper } = await mountEditor(
      '<h1>Title</h1><p><strong>bold</strong> and <a href="https://example.test/">link</a></p><ul><li><p>item</p></ul>',
      { headings: [2], formats: ['italic'] },
    )
    await vi.waitFor(() => expect(notice(wrapper).exists()).toBe(true))
    const text = notice(wrapper).text()
    for (const label of ['Heading\u00a01', 'Bold', 'Link', 'Bullet list']) expect(text).toContain(label)
    expect(text).not.toContain('Italic')
  })

  it('is a note tied to the editor, not an announcement', async () => {
    const { wrapper } = await mountEditor('<h1>Title</h1>', { headings: [2] })
    await vi.waitFor(() => expect(notice(wrapper).exists()).toBe(true))
    expect(notice(wrapper).attributes('role')).toBe('note')
    expect(wrapper.get('.ProseMirror').attributes('aria-describedby')).toContain(notice(wrapper).attributes('id'))
  })

  it('says what a save removes once the field was edited', async () => {
    const { wrapper, editor } = await mountEditor('<p><strong>bold</strong></p>', { formats: [] })
    await vi.waitFor(() => expect(notice(wrapper).exists()).toBe(true))
    expect(notice(wrapper).text()).toContain('Formatting is removed when you edit and save: Bold.')
    editor.commands.insertContentAt(1, 'x')
    await vi.waitFor(() => expect(notice(wrapper).text()).toContain('removed when you save'))
  })

  it('goes away when the form takes the flattened content as its new baseline', async () => {
    const { wrapper, editor } = await mountEditor('<p><strong>bold</strong></p>', { formats: [] })
    await vi.waitFor(() => expect(notice(wrapper).exists()).toBe(true))
    editor.commands.insertContentAt(1, 'x')
    await vi.waitFor(() => expect(wrapper.emitted('update:modelValue')).toBeDefined())
    await wrapper.setProps({ modelValue: '<p>xbold</p>' })
    await wrapper.setProps({ rebaseKey: 1 })
    await vi.waitFor(() => expect(notice(wrapper).exists()).toBe(false))
  })

  it('stays quiet when the field allows everything the content uses', async () => {
    const { wrapper } = await mountEditor('<h2>Title</h2><p><strong>bold</strong></p>', { headings: [2], formats: ['bold'] })
    expect(notice(wrapper).exists()).toBe(false)
  })

  it('stays quiet for a field without options', async () => {
    const { wrapper } = await mountEditor('<h1>Title</h1><ul><li><p><em>item</em></p></ul>')
    expect(notice(wrapper).exists()).toBe(false)
  })

  it('warns about a stored alignment the page does not show', async () => {
    const { wrapper } = await mountEditor('<p style="text-align: center">centered</p>')
    await vi.waitFor(() => expect(notice(wrapper).exists()).toBe(true))
    expect(notice(wrapper).text()).toContain('no effect on the website')
  })

  it('does not count left alignment as hidden formatting', async () => {
    const { wrapper } = await mountEditor('<p style="text-align: left">left</p>')
    expect(notice(wrapper).exists()).toBe(false)
  })

  it('follows content that is set from outside', async () => {
    const { wrapper } = await mountEditor('<p>plain</p>', { formats: [] })
    expect(notice(wrapper).exists()).toBe(false)
    await wrapper.setProps({ modelValue: '<p><em>slanted</em></p>' })
    await vi.waitFor(() => expect(notice(wrapper).exists()).toBe(true))
    await wrapper.setProps({ modelValue: '<p>plain again</p>' })
    await vi.waitFor(() => expect(notice(wrapper).exists()).toBe(false))
  })
})

describe('ui/Richtext opening stored content', () => {
  it.each([
    ['a quote', '<blockquote><p>quoted</p></blockquote>'],
    ['a list', '<ul><li><p>item</p></li></ul>'],
    ['a code block', '<pre><code>code</code></pre>'],
  ])('leaves the form untouched when the editor receives focus after %s', async (_label, html) => {
    const { wrapper, editor } = await mountEditor(html)
    editor.commands.focus('end')
    editor.view.dom.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    await nextTick()
    expect(wrapper.emitted('update:modelValue')).toBeUndefined()
  })

  it('still lets text be typed after a final quote, outside of it', async () => {
    const { wrapper, editor } = await mountEditor('<blockquote><p>quoted</p></blockquote>')
    editor.commands.focus('end')
    await nextTick()
    expect(wrapper.emitted('update:modelValue')).toBeUndefined()
    editor.commands.enter()
    editor.commands.enter()
    editor.commands.insertContent('after')
    await nextTick()
    const emitted = wrapper.emitted('update:modelValue')
    expect(emitted?.at(-1)).toEqual(['<blockquote><p>quoted</p></blockquote><p>after</p>'])
  })
})

describe('ui/Richtext warning about links a save would drop', () => {
  it('uses the plural form for several links and names their words and addresses', async () => {
    const { wrapper } = await mountEditor('<p><a href="legacy:a:1">first</a> <a href="javascript:void(0)">second</a></p>')
    await vi.waitFor(() => expect(notice(wrapper).exists()).toBe(true))
    expect(notice(wrapper).text()).toContain('2\u00a0links (“first” to legacy:a:1, “second” to javascript:void(0)).The addresses cannot be saved.')
  })

  it('names links with an address the sanitizer refuses, and stays quiet for allowed ones', async () => {
    const refused = await mountEditor('<p><a href="legacy:page:7">old</a> and <a href="https://example.test/">new</a></p>')
    await vi.waitFor(() => expect(notice(refused.wrapper).exists()).toBe(true))
    expect(notice(refused.wrapper).text()).toContain('1\u00a0link (“old” to legacy:page:7).The address cannot be saved.')
    expect(notice(refused.wrapper).text()).toContain('About the links')
    expect(notice(refused.wrapper).text()).not.toContain('formatting')

    const allowed = await mountEditor('<p><a href="https://example.test/">a</a> <a href="/about">b</a> <a href="mailto:a@example.test">c</a> <a href="kestrel:pages:abc">d</a></p>')
    await nextTick()
    expect(notice(allowed.wrapper).exists()).toBe(false)
  })

  it('goes away once the words have an address again that can be saved', async () => {
    const { wrapper, editor } = await mountEditor('<p><a href="legacy:page:7">old</a> gate</p>')
    await vi.waitFor(() => expect(notice(wrapper).exists()).toBe(true))
    editor.chain().setTextSelection({ from: 1, to: 4 }).setLink({ href: 'https://example.test/' }).run()
    await vi.waitFor(() => expect(notice(wrapper).exists()).toBe(false))
    editor.chain().setTextSelection({ from: 1, to: 4 }).unsetLink().run()
    await vi.waitFor(() => expect(notice(wrapper).exists()).toBe(true))
  })

  it('stays while another link with the same words is the only one with an address that can be saved', async () => {
    const { wrapper, editor } = await mountEditor('<p><a href="https://example.test/">More</a> <a href="legacy:page:7">More</a></p>')
    await vi.waitFor(() => expect(notice(wrapper).exists()).toBe(true))
    editor.commands.insertContentAt(editor.state.doc.content.size - 1, ' x')
    await vi.waitFor(() => expect(wrapper.emitted('update:modelValue')).toHaveLength(1))
    expect(notice(wrapper).text()).toContain('Removed when you save: 1\u00a0link (“More” to legacy:page:7).')
  })

  it('takes a link for a format where the field offers none, so that no new address is asked for', async () => {
    const { wrapper } = await mountEditor('<p><a href="legacy:page:7">old</a></p>', { formats: ['italic'] })
    await vi.waitFor(() => expect(notice(wrapper).exists()).toBe(true))
    expect(notice(wrapper).text()).toBe('About the formattingFormatting is removed when you edit and save: Link. The editor cannot keep it here. The words stay.')
  })
})
