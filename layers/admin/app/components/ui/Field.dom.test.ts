import { mountSuspended } from '@nuxt/test-utils/runtime'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { en } from '#kestrel-admin/i18n/en'
import { defineComponent, h, nextTick, ref } from 'vue'
import Dialog from './Dialog.vue'
import Field from './Field.vue'
import Fieldset from './Fieldset.vue'
import TextInput from './TextInput.vue'

describe('KestrelUiField messages', () => {
  it('marks an error with a circle-x icon and a warning with a triangle icon', async () => {
    const error = await mountSuspended(Field, {
      props: { label: 'Titel', error: 'Pflichtfeld' },
      slots: { default: '<input>' },
    })
    expect(error.get('.ui-field__error .ui-icon').attributes('data-icon')).toBe('circle-x')

    const warning = await mountSuspended(Field, {
      props: { label: 'Titel', warning: 'Zu lang' },
      slots: { default: '<input>' },
    })
    expect(warning.get('.ui-field__warning .ui-icon').attributes('data-icon')).toBe('triangle-alert')
  })

  it('shows a warning only while there is no error and accepts null for both', async () => {
    const both = await mountSuspended(Field, {
      props: { label: 'Titel', error: 'Pflichtfeld', warning: 'Zu lang' },
      slots: { default: '<input>' },
    })
    expect(both.find('.ui-field__warning').exists()).toBe(false)

    const none = await mountSuspended(Field, {
      props: { label: 'Titel', error: null, warning: null },
      slots: { default: '<input>' },
    })
    expect(none.find('.ui-field__error, .ui-field__warning').exists()).toBe(false)
  })

  it('draws error, warning and note with the same line, in the tone of the message', async () => {
    for (const kind of ['error', 'warning'] as const) {
      const wrapper = await mountSuspended(Field, {
        props: { label: 'Titel', [kind]: 'Pflichtfeld', note: 'Leerzeichen am Rand entfernt.' },
        slots: { default: '<input>' },
      })
      const lines = wrapper.findAll('.ui-note-line.ui-note-line--sm')
      expect(lines.map((line) => line.attributes('data-tone'))).toEqual([kind, 'info'])
      expect(lines.map((line) => line.classes().includes('ui-note-line--toned'))).toEqual([true, false])
      expect(lines[0]?.attributes('role')).toBe(kind === 'error' ? 'alert' : undefined)
    }
  })

  it('sets what to do apart from the cause in a text that names both, also in a fieldset', async () => {
    const text = `Zu lang.\n${en['fix.label']}: Kürzen.`
    const slots = { default: '<input>' }
    for (const kind of ['error', 'warning'] as const) {
      const field = await mountSuspended(Field, { props: { label: 'Titel', [kind]: text }, slots })
      const fieldset = await mountSuspended(Fieldset, { props: { label: 'Titel', [kind]: text }, slots })
      for (const line of [field.get(`.ui-field__${kind}`), fieldset.get(`.ui-fieldset__${kind}`)]) {
        expect(line.get('.ui-message-lines__message').text()).toBe('Zu lang.')
        expect(line.get('.fix-line').text()).toBe(`${en['fix.label']}: Kürzen.`)
      }
    }
  })

  it('draws the same two icons in a fieldset', async () => {
    const error = await mountSuspended(Fieldset, {
      props: { label: 'Status', error: 'Pflichtfeld' },
      slots: { default: '<input>' },
    })
    expect(error.get('.ui-fieldset__error .ui-icon').attributes('data-icon')).toBe('circle-x')

    const warning = await mountSuspended(Fieldset, {
      props: { label: 'Status', warning: 'Prüfen' },
      slots: { default: '<input>' },
    })
    expect(warning.get('.ui-fieldset__warning .ui-icon').attributes('data-icon')).toBe('triangle-alert')
  })
})

describe('KestrelUiField note', () => {
  const described = (wrapper: { get: (selector: string) => { attributes: (name: string) => string | undefined } }) =>
    (wrapper.get('input').attributes('aria-describedby') ?? '').split(' ').filter(Boolean)
  const mount = (props: Record<string, unknown>) =>
    mountSuspended(Field, {
      props: { label: 'Benutzername', id: 'user', ...props },
      slots: { default: (f: Record<string, unknown>) => h('input', f) },
    })

  it('draws the note as an info line, describes the control with it and says it once with the label', async () => {
    const wrapper = await mount({ note: null })
    expect(wrapper.find('.ui-note-line').exists()).toBe(false)
    expect(described(wrapper)).toEqual([])
    expect(wrapper.get('[role="status"]').text()).toBe('')

    await wrapper.setProps({ note: 'Leerzeichen am Rand entfernt.' })
    const line = wrapper.get('.ui-note-line')
    expect(line.attributes('data-tone')).toBe('info')
    expect(line.text()).toBe('Leerzeichen am Rand entfernt.')
    expect(described(wrapper)).toEqual([line.attributes('id')])
    expect(wrapper.findAll('[role="status"]').map((region) => region.text())).toEqual([
      'Benutzername: Leerzeichen am Rand entfernt.',
    ])
    expect(wrapper.get('input').classes()).not.toContain('is-warning')

    await wrapper.setProps({ note: null })
    expect(wrapper.find('.ui-note-line').exists()).toBe(false)
    expect(described(wrapper)).toEqual([])
    expect(wrapper.get('[role="status"]').text()).toBe('')
    wrapper.unmount()
  })

  it.each([
    ['error', '.ui-field__error'],
    ['warning', '.ui-field__warning'],
  ])('stands after the %s, which stays', async (kind, selector) => {
    const wrapper = await mount({
      hint: 'Ohne Leerzeichen.',
      note: 'Leerzeichen am Rand entfernt.',
      [kind]: 'Schon vergeben.',
    })
    const other = wrapper.get(selector)
    const line = wrapper.get('.ui-note-line--info')
    expect(other.element.compareDocumentPosition(line.element) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(described(wrapper)).toEqual([
      wrapper.get('.ui-field__hint').attributes('id'),
      other.attributes('id'),
      line.attributes('id'),
    ])
    wrapper.unmount()
  })

  it('shows and says what to do about it after the sentence', async () => {
    const wrapper = await mount({ note: null })
    await wrapper.setProps({ note: { message: 'Nicht übernommen: Bild.', fix: 'Ein Bildfeld verwenden.' } })
    expect(wrapper.get('.ui-note-line .fix-line').text()).toBe(`${en['fix.label']}: Ein Bildfeld verwenden.`)
    expect(wrapper.get('[role="status"]').text()).toBe('Benutzername: Nicht übernommen: Bild. Ein Bildfeld verwenden.')
    wrapper.unmount()
  })

  it('has no live region in a field that never gives a note', async () => {
    const wrapper = await mount({})
    expect(wrapper.find('[role="status"]').exists()).toBe(false)
    wrapper.unmount()
  })
})

class ResizeObserverStub implements ResizeObserver {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}

beforeEach(() => {
  vi.stubGlobal('ResizeObserver', ResizeObserverStub)
})

afterEach(() => {
  vi.unstubAllGlobals()
})

const helpName = (field: string) => en['field.helpFor'].replace('{name}', field)

describe('KestrelUiField label row', () => {
  it('puts the hint behind an info button named after the field and keeps it as the described-by text', async () => {
    const wrapper = await mountSuspended(Field, {
      props: { label: 'Titel', hint: 'Shown in the browser tab.' },
      slots: { default: '<input v-bind="$attrs">' },
    })
    const button = wrapper.get('.ui-field__head button')
    expect(button.attributes('aria-label')).toBe(helpName('Titel'))
    expect(button.attributes('aria-expanded')).toBe('false')
    const hint = wrapper.get('.ui-field__hint')
    expect(hint.classes()).toContain('ui-field__hint--described')
    expect(hint.text()).toBe('Shown in the browser tab.')
    expect(wrapper.get('label').text()).toBe('Titel')
    wrapper.unmount()
  })

  it('joins the last word of the label to the info button, so the button never sits alone on a line', async () => {
    const field = await mountSuspended(Field, {
      props: { label: 'Titel', hint: 'Wie der Block heißt.' },
      slots: { default: '<input>' },
    })
    const label = field.get('label').element
    expect(field.get('.ui-field__title').text()).toContain('\u2060')
    expect(label.nextElementSibling?.classList.contains('ui-field-help')).toBe(true)
  })

  it('adds no word joiner to a label without an info button', async () => {
    const field = await mountSuspended(Field, { props: { label: 'Titel' }, slots: { default: '<input>' } })
    expect(field.get('.ui-field__title').text()).not.toContain('\u2060')
  })

  it('opens the hint in a popover on click and closes it with Escape', async () => {
    const wrapper = await mountSuspended(Field, {
      props: { label: 'Titel', hint: 'Shown in the browser tab.' },
      slots: { default: '<input>' },
      attachTo: document.body,
    })
    expect(document.body.querySelector('.ui-field-help__text')).toBeNull()
    await wrapper.get('.ui-field__head button').trigger('click')
    await vi.waitFor(() =>
      expect(document.body.querySelector('.ui-field-help__text')?.textContent).toBe('Shown in the browser tab.'),
    )
    expect(wrapper.get('.ui-field__head button').attributes('aria-expanded')).toBe('true')
    document.body
      .querySelector('.ui-field-help__text')
      ?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    await vi.waitFor(() => expect(document.body.querySelector('.ui-field-help__text')).toBeNull())
    wrapper.unmount()
  })

  it('prints the hint under the field when it states what a valid value needs or when there is no label', async () => {
    const visible = await mountSuspended(Field, {
      props: { label: 'Passwort', hint: 'At least 12 characters.', hintVisible: true },
      slots: { default: '<input>' },
    })
    expect(visible.find('.ui-field__head button').exists()).toBe(false)
    expect(visible.get('.ui-field__hint').classes()).not.toContain('ui-field__hint--described')

    const unlabelled = await mountSuspended(Field, {
      props: { hint: 'Only shown to editors.' },
      slots: { default: '<input>' },
    })
    expect(unlabelled.find('button').exists()).toBe(false)
    expect(unlabelled.get('.ui-field__hint').classes()).not.toContain('ui-field__hint--described')
    visible.unmount()
    unlabelled.unmount()
  })

  it('shows a counter right-aligned in the label row, from the prop or the slot', async () => {
    const prop = await mountSuspended(Field, {
      props: { label: 'Überschrift', counter: '17 / 60' },
      slots: { default: '<input>' },
    })
    expect(prop.get('.ui-field__head .ui-field__counter').text()).toBe('17 / 60')

    const slot = await mountSuspended(Field, {
      props: { label: 'Zeitraum' },
      slots: { default: '<input>', counter: '5 Tage' },
    })
    expect(slot.get('.ui-field__head .ui-field__counter').text()).toBe('5 Tage')

    const none = await mountSuspended(Field, { props: { label: 'Titel' }, slots: { default: '<input>' } })
    expect(none.find('.ui-field__counter').exists()).toBe(false)
    prop.unmount()
    slot.unmount()
    none.unmount()
  })

  it('keeps errors and warnings printed next to a hint behind the button', async () => {
    const wrapper = await mountSuspended(Field, {
      props: { label: 'Titel', hint: 'Help.', error: 'Pflichtfeld' },
      slots: { default: '<input>' },
    })
    expect(wrapper.get('.ui-field__error').text()).toBe('Pflichtfeld')
    wrapper.unmount()
  })
})

describe('KestrelUiFieldset legend row', () => {
  it('names the group by its label only and puts hint and counter in the legend row', async () => {
    const wrapper = await mountSuspended(Fieldset, {
      props: { label: 'Spalten', hint: 'How many columns.', counter: '3 von 6' },
      slots: { default: '<input>' },
    })
    const legend = wrapper.get('.ui-fieldset__legend')
    expect(legend.get('button').attributes('aria-label')).toBe(helpName('Spalten'))
    expect(legend.get('.ui-fieldset__counter').text()).toBe('3 von 6')
    const labelId = wrapper.get('.ui-fieldset[role="group"]').attributes('aria-labelledby') ?? ''
    expect(wrapper.get(`#${CSS.escape(labelId)}`).text()).toBe('Spalten')
    expect(wrapper.get('.ui-fieldset__hint').classes()).toContain('ui-fieldset__hint--described')
    wrapper.unmount()
  })

  it('prints the hint for a group that needs it to enter a valid value', async () => {
    const wrapper = await mountSuspended(Fieldset, {
      props: { label: 'Rollen', hint: 'Pick one.', hintVisible: true },
      slots: { default: '<input>' },
    })
    expect(wrapper.find('.ui-fieldset__legend button').exists()).toBe(false)
    expect(wrapper.get('.ui-fieldset__hint').classes()).not.toContain('ui-fieldset__hint--described')
    wrapper.unmount()
  })
})

describe('the help popover in a dialog', () => {
  it('closes with Escape without closing the dialog, and the next Escape closes the dialog', async () => {
    const open = ref(true)
    const Host = defineComponent({
      setup() {
        return () =>
          h(
            Dialog,
            {
              open: open.value,
              title: 'Edit',
              'onUpdate:open': (v: boolean) => {
                open.value = v
              },
            },
            () => h(Field, { label: 'Titel', hint: 'Shown in the tab.' }, { default: () => h('input') }),
          )
      },
    })
    const wrapper = await mountSuspended(Host, { attachTo: document.body })
    await vi.waitFor(() => expect(document.body.querySelector('.ui-dialog__content .ui-field-help')).toBeTruthy())
    const escape = () =>
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))

    document.body.querySelector<HTMLElement>('.ui-field-help')?.click()
    await vi.waitFor(() => expect(document.body.querySelector('.ui-field-help__text')).not.toBeNull())
    escape()
    await vi.waitFor(() => expect(document.body.querySelector('.ui-field-help__text')).toBeNull())
    expect(open.value).toBe(true)
    expect(document.body.querySelector('.ui-dialog__content')).not.toBeNull()

    escape()
    await vi.waitFor(() => expect(open.value).toBe(false))
    wrapper.unmount()
  })
})

describe('KestrelUiField around a one-line input into which text with line breaks is pasted', () => {
  const said = en['input.lineBreaksReplaced']

  async function pasteInto(props: Record<string, unknown>, text: string, inputType = 'insertFromPaste') {
    const wrapper = await mountSuspended(Field, {
      props: { label: 'Titel', id: 'title' },
      slots: { default: (f: Record<string, unknown>) => h(TextInput, { ...f, ...props, modelValue: '' }) },
    })
    const input = wrapper.get('input')
    await input.trigger('focus')
    const paste = Object.assign(new Event('paste', { bubbles: true }), { clipboardData: { getData: () => text } })
    input.element.dispatchEvent(paste)
    input.element.dispatchEvent(new InputEvent('input', { inputType, bubbles: true }))
    await nextTick()
    return { wrapper, input }
  }

  it.each(['one\ntwo', 'one\r\ntwo\n', '\none'])(
    'says that spaces took their place (%j), until the next change',
    async (text) => {
      const { wrapper, input } = await pasteInto({}, text)
      const line = wrapper.get('.ui-note-line--info')
      expect(line.text()).toBe(said)
      expect(input.attributes('aria-describedby')).toContain(line.attributes('id'))
      expect(wrapper.get('[role="status"]').text()).toBe(`Titel: ${said}`)
      input.element.dispatchEvent(new InputEvent('input', { inputType: 'insertText', bubbles: true }))
      await nextTick()
      expect(wrapper.find('.ui-note-line').exists()).toBe(false)
      wrapper.unmount()
    },
  )

  it.each(['text', 'email', 'url', 'tel'])('says it for an input of type %s', async (type) => {
    const { wrapper } = await pasteInto({ type }, 'one\ntwo')
    expect(wrapper.get('.ui-note-line--info').text()).toBe(said)
    wrapper.unmount()
  })

  it('says it no longer once the form writes another text into the input', async () => {
    const text = ref('')
    const wrapper = await mountSuspended(Field, {
      props: { label: 'Adresse', id: 'slug' },
      slots: {
        default: (f: Record<string, unknown>) =>
          h(TextInput, {
            ...f,
            modelValue: text.value,
            'onUpdate:modelValue': (value: string | null | undefined) => {
              text.value = value ?? ''
            },
          }),
      },
    })
    const input = wrapper.get('input')
    await input.trigger('focus')
    input.element.dispatchEvent(
      Object.assign(new Event('paste', { bubbles: true }), { clipboardData: { getData: () => 'one\ntwo' } }),
    )
    input.element.value = 'one two'
    input.element.dispatchEvent(new InputEvent('input', { inputType: 'insertFromPaste', bubbles: true }))
    await nextTick()
    expect(text.value).toBe('one two')
    expect(wrapper.get('.ui-note-line--info').text()).toBe(said)
    text.value = 'one-two'
    await nextTick()
    await nextTick()
    expect(input.element.value).toBe('one-two')
    expect(wrapper.find('.ui-note-line').exists()).toBe(false)
    wrapper.unmount()
  })

  it.each([
    ['text without a line break', {}, 'one two', 'insertFromPaste'],
    ['a line break at the end only, which leaves no space', {}, 'one two\r\n', 'insertFromPaste'],
    ['a search', { type: 'search' }, 'one\ntwo', 'insertFromPaste'],
    ['a password', { type: 'password' }, 'one\ntwo', 'insertFromPaste'],
    ['typing after a paste that changed nothing', {}, 'one\ntwo', 'insertText'],
  ])('says nothing for %s', async (_case, props, text, inputType) => {
    const { wrapper } = await pasteInto(props, text, inputType)
    expect(wrapper.find('.ui-note-line').exists()).toBe(false)
    wrapper.unmount()
  })
})
