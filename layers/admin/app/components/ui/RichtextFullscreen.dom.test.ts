import { mountSuspended } from '@nuxt/test-utils/runtime'
import type { Editor } from '@tiptap/vue-3'
import { computed, ref } from 'vue'
import { describe, expect, it, onTestFinished, vi } from 'vitest'
import { boundaryCast } from '#kestrel/cast'
import { editorFormContextKey, type EditorFormContext } from '../../utils/editor-form-context'
import FieldRichtext from '../field/Richtext.vue'
import UiRichtext from './Richtext.vue'
import RichtextToolbar from './RichtextToolbar.vue'

async function mountEditor(content: string) {
  const wrapper = await mountSuspended(UiRichtext, {
    props: { modelValue: content, locale: 'en', ariaLabel: 'Body' },
    attachTo: document.body,
  })
  onTestFinished(() => wrapper.unmount())
  await vi.waitFor(() => expect(wrapper.find('.ProseMirror').exists()).toBe(true))
  const editor = boundaryCast<Editor>(wrapper.findComponent(RichtextToolbar).props('editor'), 'host')
  const button = () => {
    const found = document.querySelector<HTMLButtonElement>('[data-rt-fullscreen]')
    if (!found) throw new Error('no full screen button')
    return found
  }
  return { wrapper, editor, button }
}

const dialog = () => document.querySelector<HTMLElement>('.ui-dialog__content--screen')
const escape = () =>
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))

describe('ui/Richtext full screen', () => {
  it('offers a toggle button with a label and a pressed state', async () => {
    const { button } = await mountEditor('<p>one</p>')
    expect(button().getAttribute('aria-label')).toBe('Full screen')
    expect(button().getAttribute('aria-pressed')).toBe('false')
    expect(dialog()).toBeNull()
  })

  it('moves the same editor into a dialog and back, keeping content, selection and undo history', async () => {
    const { wrapper, editor, button } = await mountEditor('<p>one two</p>')
    const view = wrapper.get('.ProseMirror').element
    editor.chain().focus(null, { scrollIntoView: false }).setTextSelection({ from: 2, to: 5 }).run()
    editor.commands.insertContent('X', { updateSelection: true })
    const text = editor.getText()
    const selection = editor.state.selection.from

    button().click()
    await vi.waitFor(() => expect(dialog()?.contains(view)).toBe(true))
    expect(button().getAttribute('aria-pressed')).toBe('true')
    expect(dialog()?.querySelector('.ui-dialog__title')?.textContent).toBe('Body')
    expect(editor.getText()).toBe(text)
    expect(editor.state.selection.from).toBe(selection)
    await vi.waitFor(() => expect(document.activeElement).toBe(view))

    button().click()
    await vi.waitFor(() => expect(dialog()).toBeNull())
    expect(wrapper.find('.ProseMirror').exists()).toBe(true)
    expect(wrapper.get('.ProseMirror').element).toBe(view)
    expect(editor.can().undo()).toBe(true)
    editor.chain().focus(null, { scrollIntoView: false }).undo().run()
    expect(editor.getText()).toBe('one two')
  })

  it('leaves with Escape, gives the focus back to the button and frees the page scroll', async () => {
    const { button } = await mountEditor('<p>one</p>')
    button().click()
    await vi.waitFor(() => expect(dialog()).not.toBeNull())
    escape()
    await vi.waitFor(() => expect(dialog()).toBeNull())
    await vi.waitFor(() => expect(document.activeElement).toBe(button()))
    expect(button().getAttribute('aria-pressed')).toBe('false')
    expect(document.body.style.overflow).not.toBe('hidden')
    expect(document.body.hasAttribute('data-scroll-locked')).toBe(false)
  })

  it('closes an open link panel with Escape before it leaves', async () => {
    const { button } = await mountEditor('<p>one</p>')
    button().click()
    await vi.waitFor(() => expect(dialog()).not.toBeNull())
    dialog()?.querySelector<HTMLButtonElement>('[data-item="link"]')?.click()
    await vi.waitFor(() => expect(dialog()?.querySelector('.ui-rt-toolbar__link')).not.toBeNull())
    escape()
    await vi.waitFor(() => expect(dialog()?.querySelector('.ui-rt-toolbar__link')).toBeNull())
    expect(dialog()).not.toBeNull()
    escape()
    await vi.waitFor(() => expect(dialog()).toBeNull())
  })

  it('closes the link panel with Escape pressed in its field or in the editor, and stays full screen', async () => {
    const { button } = await mountEditor('<p>one</p>')
    button().click()
    await vi.waitFor(() => expect(dialog()).not.toBeNull())
    const panel = () => dialog()?.querySelector('.ui-rt-toolbar__link') ?? null
    const press = (target: Element) =>
      target.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true, cancelable: true }),
      )

    dialog()?.querySelector<HTMLButtonElement>('[data-item="link"]')?.click()
    await vi.waitFor(() => expect(panel()).not.toBeNull())
    const field = panel()?.querySelector('input')
    if (!field) throw new Error('no link field')
    press(field)
    await vi.waitFor(() => expect(panel()).toBeNull())
    expect(dialog()).not.toBeNull()

    dialog()?.querySelector<HTMLButtonElement>('[data-item="link"]')?.click()
    await vi.waitFor(() => expect(panel()).not.toBeNull())
    const view = dialog()?.querySelector('.ProseMirror')
    if (!view) throw new Error('no editor')
    press(view)
    await vi.waitFor(() => expect(panel()).toBeNull())
    expect(dialog()).not.toBeNull()
  })

  it('frees the page scroll when it unmounts while full screen', async () => {
    const { wrapper, button } = await mountEditor('<p>one</p>')
    button().click()
    await vi.waitFor(() => expect(dialog()).not.toBeNull())
    wrapper.unmount()
    await vi.waitFor(() => expect(dialog()).toBeNull())
    expect(document.body.style.overflow).not.toBe('hidden')
  })
})

describe('field/Richtext in full screen', () => {
  async function fullscreen(context: EditorFormContext) {
    const wrapper = await mountSuspended(FieldRichtext, {
      props: { field: { type: 'richtext' }, name: 'Body', locale: 'en', modelValue: '<p>x</p>', id: 'body' },
      attachTo: document.body,
      global: { provide: { [editorFormContextKey as symbol]: context } },
    })
    onTestFinished(() => wrapper.unmount())
    await vi.waitFor(() => expect(wrapper.find('.ProseMirror').exists()).toBe(true))
    document.querySelector<HTMLButtonElement>('[data-rt-fullscreen]')?.click()
    await vi.waitFor(() => expect(document.querySelector('.ui-dialog__header .ui-save-button__button')).not.toBeNull())
    return wrapper
  }

  it('saves the page from the dialog header with the same save button', async () => {
    const dirty = ref(true)
    const context = boundaryCast<EditorFormContext>(
      {
        baselineGeneration: ref(0),
        saving: ref(false),
        blocksField: ref('body'),
        saveState: computed(() => ({
          state: dirty.value ? ('save' as const) : ('saved' as const),
          off: !dirty.value,
          behind: false,
          savedAt: null,
          formId: 'entry-form',
        })),
      },
      'host',
    )
    const wrapper = await mountSuspended(FieldRichtext, {
      props: { field: { type: 'richtext' }, name: 'Body', locale: 'en', modelValue: '<p>x</p>', id: 'body' },
      attachTo: document.body,
      global: { provide: { [editorFormContextKey as symbol]: context } },
    })
    onTestFinished(() => wrapper.unmount())
    await vi.waitFor(() => expect(wrapper.find('.ProseMirror').exists()).toBe(true))
    expect(document.querySelector('.ui-dialog__header .ui-save-button__button')).toBeNull()
    document.querySelector<HTMLButtonElement>('[data-rt-fullscreen]')?.click()
    await vi.waitFor(() => expect(document.querySelector('.ui-dialog__header .ui-save-button__button')).not.toBeNull())
    expect(document.querySelector('.ui-dialog__header .ui-save-button__button')?.getAttribute('data-state')).toBe(
      'save',
    )
    expect(document.querySelector('.ui-dialog__header .ui-save-button__button')?.getAttribute('form')).toBe(
      'entry-form',
    )
    dirty.value = false
    await vi.waitFor(() =>
      expect(document.querySelector('.ui-dialog__header .ui-save-button__button')?.getAttribute('data-state')).toBe(
        'saved',
      ),
    )
  })
  it('goes by the name the header gives the button', async () => {
    const context = boundaryCast<EditorFormContext>(
      {
        baselineGeneration: ref(0),
        saving: ref(false),
        blocksField: ref('body'),
        saveState: computed(() => ({
          state: 'save' as const,
          off: false,
          behind: false,
          savedAt: null,
          formId: 'entry-form',
          label: 'Create again',
          name: undefined,
        })),
      },
      'host',
    )
    await fullscreen(context)
    expect(document.querySelector('.ui-dialog__header .ui-save-button__button')?.textContent).toContain('Create again')
  })

  it('gives way to the form when a save is refused, so the reason and the field are to be seen', async () => {
    const exits: Array<() => Promise<void>> = []
    const context = boundaryCast<EditorFormContext>(
      {
        baselineGeneration: ref(0),
        saving: ref(false),
        blocksField: ref('body'),
        saveState: computed(() => ({
          state: 'save' as const,
          off: false,
          behind: false,
          savedAt: null,
          formId: 'entry-form',
        })),
        onRefusedSave: (leave: () => Promise<void>) => {
          exits.push(leave)
          return () => {
            exits.splice(exits.indexOf(leave), 1)
          }
        },
      },
      'host',
    )
    const wrapper = await fullscreen(context)

    await Promise.all(exits.map((leave) => leave()))

    expect(exits).toHaveLength(1)
    expect(document.querySelector('.ui-dialog__header')).toBeNull()
    wrapper.unmount()
    expect(exits).toHaveLength(0)
  })
})
