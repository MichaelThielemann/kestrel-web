import { mountSuspended } from '@nuxt/test-utils/runtime'
import type { Editor } from '@tiptap/vue-3'
import { describe, expect, it, onTestFinished, vi } from 'vitest'
import { nextTick } from 'vue'
import { en } from '#kestrel-admin/i18n/en'
import { boundaryCast } from '#kestrel/cast'
import type { RichtextFieldDefOptions } from '#kestrel-core/app/types/kestrel'
import { resolveRichtextConfig } from '../../utils/richtext-options'
import { selectOptionLabels } from '../../utils/__fixtures__/select'
import UiRichtext from './Richtext.vue'
import RichtextToolbar from './RichtextToolbar.vue'
import LinkInternalPicker from '../field/LinkInternalPicker.vue'

type Options = RichtextFieldDefOptions

async function mountEditor(content: string, options?: Options) {
  const wrapper = await mountSuspended(UiRichtext, {
    props: { modelValue: content, locale: 'en', ...(options ? { config: resolveRichtextConfig(options) } : {}) },
    attachTo: document.body,
  })
  onTestFinished(() => wrapper.unmount())
  await vi.waitFor(() => expect(wrapper.find('.ProseMirror').exists()).toBe(true))
  const editor = boundaryCast<Editor>(wrapper.findComponent(RichtextToolbar).props('editor'), 'host')
  return { wrapper, editor }
}

const buttonLabels = (wrapper: Awaited<ReturnType<typeof mountEditor>>['wrapper']) =>
  wrapper.findAll('.ui-rt-toolbar button:not([role="combobox"])').map((button) => button.attributes('aria-label'))
const blockOptions = (wrapper: Awaited<ReturnType<typeof mountEditor>>['wrapper']) =>
  selectOptionLabels(wrapper.get('.ui-rt-toolbar [role="combobox"]').element)

describe('ui/Richtext toolbar without options', () => {
  it('offers the paragraph and H1 to H6', async () => {
    const { wrapper } = await mountEditor('<p>x</p>')
    expect(await blockOptions(wrapper)).toEqual([
      'Paragraph',
      'Heading 1',
      'Heading 2',
      'Heading 3',
      'Heading 4',
      'Heading 5',
      'Heading 6',
    ])
  })

  it('offers every mark, both link buttons, every block and no alignment', async () => {
    const { wrapper } = await mountEditor('<p>x</p>')
    const labels = buttonLabels(wrapper)
    for (const label of [
      'Bold',
      'Italic',
      'Underline',
      'Strikethrough',
      'Inline code',
      'Highlight',
      'Subscript',
      'Superscript',
      'Link',
      'Internal link',
      'Bullet list',
      'Ordered list',
      'Blockquote',
      'Code block',
      'Horizontal rule',
      'Clear formatting',
    ]) {
      expect(labels).toContain(label)
    }
    expect(labels.filter((label) => /align|justify/i.test(label ?? ''))).toEqual([])
  })
})

describe('ui/Richtext toolbar order', () => {
  it('puts the everyday formats first so they stay in view when the rest moves into the menu', async () => {
    const { wrapper } = await mountEditor('<p>x</p>')
    const order = wrapper.findAll('.ui-rt-toolbar__strip button').map((button) => button.attributes('aria-label'))
    expect(order).toEqual([
      'Bold',
      'Italic',
      'Link',
      'Bullet list',
      'Ordered list',
      'Underline',
      'Strikethrough',
      'Inline code',
      'Highlight',
      'Subscript',
      'Superscript',
      'Blockquote',
      'Code block',
      'Horizontal rule',
      'Clear formatting',
      'Internal link',
    ])
  })

  it('keeps the toolbar in one row with the block type first', async () => {
    const { wrapper } = await mountEditor('<p>x</p>')
    const row = wrapper.get('.ui-rt-toolbar__row')
    expect(row.element.firstElementChild?.classList.contains('ui-rt-toolbar__block')).toBe(true)
    expect(wrapper.find('.ui-rt-toolbar__more').exists()).toBe(false)
  })
})

describe('ui/Richtext toolbar with a restricted set', () => {
  it('offers only the paragraph and the listed heading levels', async () => {
    const { wrapper } = await mountEditor('<p>x</p>', { headings: [3, 2] })
    expect(await blockOptions(wrapper)).toEqual(['Paragraph', 'Heading 2', 'Heading 3'])
  })

  it('drops the block type menu when no heading is allowed', async () => {
    const { wrapper } = await mountEditor('<p>x</p>', { headings: [] })
    expect(wrapper.find('.ui-rt-toolbar [role="combobox"]').exists()).toBe(false)
  })

  it('offers only the listed formats', async () => {
    const { wrapper } = await mountEditor('<p>x</p>', { formats: ['bold', 'bulletList'] })
    const labels = buttonLabels(wrapper)
    expect(labels).toEqual(['Bold', 'Bullet list', 'Clear formatting', 'Full screen'])
  })

  it('hides both link buttons unless link is listed', async () => {
    const without = await mountEditor('<p>x</p>', { formats: ['bold'] })
    expect(buttonLabels(without.wrapper)).not.toContain('Link')
    expect(buttonLabels(without.wrapper)).not.toContain('Internal link')
    const withLink = await mountEditor('<p>x</p>', { formats: ['link'] })
    expect(buttonLabels(withLink.wrapper)).toEqual(expect.arrayContaining(['Link', 'Internal link']))
  })

  it('drops content the set does not allow when it loads', async () => {
    const { editor } = await mountEditor(
      '<h1>Title</h1><h2>Sub</h2><p><strong>b</strong> <em>i</em> <a href="https://x.example">l</a></p><ul><li>item</li></ul>',
      { headings: [2], formats: ['italic'] },
    )
    const html = editor.getHTML()
    expect(html).toContain('<h2>Sub</h2>')
    expect(html).not.toContain('<h1')
    expect(html).not.toContain('<strong')
    expect(html).not.toContain('<a ')
    expect(html).not.toContain('<ul')
    expect(html).toContain('<em>i</em>')
  })

  it('writes no heading for an empty heading list', async () => {
    const { editor } = await mountEditor('<h2>Sub</h2><p>x</p>', { headings: [] })
    expect(editor.getHTML()).not.toContain('<h2')
  })
})

describe('ui/Richtext alignment', () => {
  it('returns a stored alignment unchanged', async () => {
    const { editor } = await mountEditor('<p style="text-align: center">x</p><h2 style="text-align: right">y</h2>')
    expect(editor.getHTML()).toBe('<p style="text-align: center;">x</p><h2 style="text-align: right;">y</h2>')
  })

  it('sets no alignment from the keyboard shortcuts', async () => {
    const { wrapper, editor } = await mountEditor('<p>x</p>')
    editor.commands.focus()
    const dom = wrapper.get('.ProseMirror').element
    for (const key of ['l', 'e', 'r', 'j']) {
      for (const modifier of [{ ctrlKey: true }, { metaKey: true }]) {
        dom.dispatchEvent(
          new KeyboardEvent('keydown', {
            key: key.toUpperCase(),
            code: `Key${key.toUpperCase()}`,
            keyCode: key.toUpperCase().charCodeAt(0),
            shiftKey: true,
            bubbles: true,
            cancelable: true,
            ...modifier,
          }),
        )
      }
    }
    expect(editor.getHTML()).toBe('<p>x</p>')
  })

  it('resets a stored alignment together with the other formatting', async () => {
    const { wrapper, editor } = await mountEditor('<p style="text-align: center"><strong>x</strong></p>')
    editor.commands.selectAll()
    await wrapper.get('button[aria-label="Clear formatting"]').trigger('click')
    expect(editor.getHTML()).toBe('<p>x</p>')
  })
})

describe('ui/Richtext link dialog', () => {
  async function typeAddress(address: string) {
    const { wrapper, editor } = await mountEditor('<p>words</p>', { formats: ['link'] })
    editor.commands.selectAll()
    await wrapper.get('.ui-rt-toolbar button[aria-label="Link"]').trigger('click')
    await vi.waitFor(() => expect(wrapper.find('.ui-rt-toolbar__link input').exists()).toBe(true))
    await wrapper.get('.ui-rt-toolbar__link input').setValue(address)
    await wrapper.get('.ui-rt-toolbar__link input').trigger('keydown.enter')
    return { wrapper, editor }
  }

  it.each(['javascript:alert(1)', 'legacy:page:7', 'data:text/html,x', 'ftp://example.test/'])(
    'refuses %s with a readable text and keeps the dialog open',
    async (address) => {
      const { wrapper, editor } = await typeAddress(address)
      const error = wrapper.get('.ui-rt-toolbar__link-error')
      expect(error.text()).toContain('cannot be used as a link')
      expect(wrapper.get('.ui-rt-toolbar__link input').attributes('aria-invalid')).toBe('true')
      expect(wrapper.get('.ui-rt-toolbar__link input').attributes('aria-describedby')).toBe(error.attributes('id'))
      expect(error.element.nextElementSibling?.className).toBe('ui-rt-link-actions')
      expect(editor.getHTML()).toBe('<p>words</p>')
    },
  )

  it('ends the panel of a stored link with removing first and applying last', async () => {
    const { wrapper, editor } = await mountEditor('<p><a href="https://example.test/">words</a></p>', {
      formats: ['link'],
    })
    editor.commands.setTextSelection(2)
    await wrapper.get('.ui-rt-toolbar button[aria-label="Link"]').trigger('click')
    await vi.waitFor(() => expect(wrapper.find('.ui-rt-link-actions').exists()).toBe(true))
    expect(wrapper.findAll('.ui-rt-link-actions button').map((button) => button.text())).toEqual(['Remove', 'Apply'])
  })

  it.each([
    'https://example.test/',
    'http://example.test/',
    'mailto:a@example.test',
    'tel:+4930123',
    '/about',
    'kestrel:pages:abc',
  ])('accepts %s', async (address) => {
    const { wrapper, editor } = await typeAddress(address)
    expect(wrapper.find('.ui-rt-toolbar__link-error').exists()).toBe(false)
    expect(editor.getHTML()).toContain(`href="${address}"`)
  })
})

describe('ui/Richtext link dialog and what was typed', () => {
  async function openPanel(position?: number) {
    const { wrapper, editor } = await mountEditor('<p>words</p>', { formats: ['link'] })
    if (position === undefined) editor.commands.selectAll()
    else editor.commands.setTextSelection(position)
    await wrapper.get('.ui-rt-toolbar button[aria-label="Link"]').trigger('click')
    await vi.waitFor(() => expect(wrapper.find('.ui-rt-toolbar__link input').exists()).toBe(true))
    const input = () => wrapper.get<HTMLInputElement>('.ui-rt-toolbar__link input')
    const enter = async (address?: string) => {
      if (address !== undefined) {
        input().element.value = address
        await input().trigger('input')
      }
      await input().trigger('keydown.enter')
    }
    return { wrapper, editor, input, enter }
  }

  it('takes the address as text, so that the browser changes nothing in it', async () => {
    const { input } = await openPanel()
    expect(input().attributes()).toMatchObject({
      type: 'text',
      inputmode: 'url',
      autocomplete: 'url',
      spellcheck: 'false',
      autocapitalize: 'off',
    })
  })

  it.each([
    ['mailto:nobody', 'Not an email address: the @ is missing.'],
    ['tel:call', 'Not a phone number: the digits are missing.'],
  ])('points out %s at the address', async (address, said) => {
    const { wrapper, input } = await openPanel()
    input().element.value = address
    await input().trigger('input')
    expect(wrapper.get('.ui-rt-toolbar__link .ui-field__warning').text()).toContain(said)
  })

  it('says that text has to be selected where there is nothing to link, and links nothing typed later', async () => {
    const { wrapper, editor, enter } = await openPanel(3)
    await enter('https://example.test/')
    expect(wrapper.get('.ui-rt-toolbar__link-error').text()).toContain('No text is selected')
    expect(wrapper.get('.ui-rt-toolbar__link-error .fix-line').text()).toContain('Select the text.')
    editor.commands.insertContent('X')
    expect(editor.getHTML()).toBe('<p>woXrds</p>')
  })

  it('drops that sentence once text is selected', async () => {
    const { wrapper, editor, enter } = await openPanel(3)
    await enter('https://example.test/')
    editor.commands.selectAll()
    await nextTick()
    expect(wrapper.find('.ui-rt-toolbar__link-error').exists()).toBe(false)
  })

  it('corrects the address, says so before the panel closes and then links it', async () => {
    const { wrapper, editor, input, enter } = await openPanel()
    await enter(' https://example.test/ ')
    expect(input().element.value).toBe('https://example.test/')
    expect(wrapper.text()).toContain('Spaces removed.')
    expect(wrapper.text()).toContain(en['richtext.linkCorrectedApply'])
    expect(editor.getHTML()).toBe('<p>words</p>')
    await new Promise((resolve) => setTimeout(resolve, 5))
    await enter()
    expect(editor.getHTML()).toContain('href="https://example.test/"')
  })
})

describe('ui/Richtext internal link with nothing selected', () => {
  it('says that text has to be selected and keeps the panel open', async () => {
    const { wrapper, editor } = await mountEditor('<p>words</p>', { formats: ['link'] })
    editor.commands.setTextSelection(3)
    await wrapper.get('.ui-rt-toolbar button[aria-label="Internal link"]').trigger('click')
    const picker = boundaryCast<{ $emit: (event: string, value: string) => void }>(
      wrapper.findComponent(LinkInternalPicker).vm,
      'host',
    )
    picker.$emit('update:collection', 'pages')
    picker.$emit('update:recordId', 'a')
    await nextTick()
    await wrapper
      .findAll('.ui-rt-link-actions button')
      .find((button) => button.text() === 'Apply')!
      .trigger('click')
    expect(wrapper.get('.ui-rt-toolbar__link-error').text()).toContain('No text is selected')
    expect(wrapper.get('.ui-rt-toolbar__link-error .fix-line').text()).toContain('Select the text.')
    expect(editor.getHTML()).toBe('<p>words</p>')
  })
})

describe('ui/Richtext link extension', () => {
  it('applies the same address rule to links that arrive by paste or command', async () => {
    const { editor } = await mountEditor('<p>words</p>', { formats: ['link'] })
    editor.commands.selectAll()
    expect(editor.chain().setLink({ href: 'legacy:page:7' }).run()).toBe(false)
    expect(editor.getHTML()).toBe('<p>words</p>')
    expect(editor.chain().setLink({ href: 'kestrel:pages:abc' }).run()).toBe(true)
    expect(editor.getHTML()).toContain('href="kestrel:pages:abc"')
  })
})

describe('ui/Richtext toolbar block type select', () => {
  it('names the full label once the shown one is cut off', async () => {
    const { wrapper, editor } = await mountEditor('<p>x</p>')
    const select = () => wrapper.get('.ui-rt-toolbar [role="combobox"]')
    expect(select().attributes('aria-label')).toBe('Block type')
    const value = wrapper.get('.ui-select__value').element
    Object.defineProperty(value, 'scrollWidth', { configurable: true, value: 200 })
    Object.defineProperty(value, 'clientWidth', { configurable: true, value: 50 })
    editor.commands.toggleHeading({ level: 2 })
    await vi.waitFor(() => expect(select().attributes('aria-label')).toBe('Block type: H2, Heading 2'))
    expect(select().text()).toBe('H2')
  })
})
