import { mountSuspended } from '@nuxt/test-utils/runtime'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { FieldDef, LinkValue } from '#kestrel-admin/types/kestrel'
import { boundaryCast } from '#kestrel/cast'
import { viewOnlyKey } from '../../composables/useViewOnly'
import { en } from '#kestrel-admin/i18n/en'
import { computed, defineComponent, h, nextTick, provide, shallowRef } from 'vue'
import { editorFormContextKey, type EditorFormContext } from '../../utils/editor-form-context'
import { keptInputs } from '../../utils/kept-inputs'
import Link from './Link.vue'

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
  document.body.innerHTML = ''
})

function settingsInput(name: string): HTMLInputElement | null {
  const label = [...document.body.querySelectorAll<HTMLLabelElement>('.ui-popover label, [role="dialog"] label')].find(
    (node) => node.textContent.trim() === name,
  )
  return label ? document.body.querySelector<HTMLInputElement>(`[id="${label.htmlFor}"]`) : null
}

async function openSettings(field: FieldDef) {
  const wrapper = await mountSuspended(Link, {
    props: {
      field,
      name: 'Link',
      locale: 'en',
      modelValue: { type: 'external', url: 'https://example.com', label: 'Read on' },
    },
    attachTo: document.body,
  })
  await wrapper.get(`button[aria-label="${en['field.link.settings']}"]`).trigger('click')
  await new Promise((resolve) => setTimeout(resolve, 50))
  return { wrapper, label: settingsInput(en['field.link.text']) }
}

describe('field/Link language of the edited content', () => {
  it('puts the edited locale on the link text of a localized link and on no other input', async () => {
    const { wrapper, label } = await openSettings({ type: 'link', localized: true })
    expect(label?.getAttribute('lang')).toBe('en')
    expect(wrapper.get('input').attributes('lang')).toBeUndefined()
    expect(document.body.querySelectorAll('[lang]')).toHaveLength(1)
    wrapper.unmount()
  })

  it('leaves the link text of a link without localized content alone', async () => {
    const { wrapper, label } = await openSettings({ type: 'link' })
    expect(label).not.toBeNull()
    expect(document.body.querySelector('[lang]')).toBeNull()
    wrapper.unmount()
  })
})

describe('field/Link type segment', () => {
  async function mountLink(field: FieldDef, modelValue: LinkValue | null = null) {
    const wrapper = await mountSuspended(Link, {
      props: { field, name: 'Link', locale: 'en', modelValue },
      attachTo: document.body,
    })
    return wrapper
  }
  const segment = (wrapper: Awaited<ReturnType<typeof mountLink>>) =>
    wrapper.find(`[aria-label="${en['field.link.link_type']}"]`)

  it('offers the link types as a segment above the value, the internal one first', async () => {
    const wrapper = await mountLink({ type: 'link' }, { type: 'external', url: 'https://example.com' })
    const items = segment(wrapper).findAll('button')
    expect(items.map((b) => b.text())).toEqual([
      en['field.link.type_internal'],
      en['field.link.type_url'],
      en['field.link.type_email'],
      en['field.link.type_phone'],
    ])
    expect(items.map((b) => b.attributes('aria-pressed'))).toEqual(['false', 'true', 'false', 'false'])
    const follows =
      segment(wrapper).element.compareDocumentPosition(wrapper.get('input').element) & Node.DOCUMENT_POSITION_FOLLOWING
    expect(follows).toBeTruthy()
    wrapper.unmount()
  })

  it('switches the value input with the type', async () => {
    const wrapper = await mountLink({ type: 'link' }, { type: 'external', url: 'https://example.com' })
    const input = () => wrapper.get('input').attributes()
    expect(input()).toMatchObject({
      type: 'text',
      inputmode: 'url',
      autocomplete: 'url',
      spellcheck: 'false',
      autocapitalize: 'off',
    })
    await segment(wrapper).findAll('button')[2]?.trigger('click')
    expect(input()).toMatchObject({
      type: 'text',
      inputmode: 'email',
      autocomplete: 'email',
      spellcheck: 'false',
      autocapitalize: 'off',
    })
    await segment(wrapper).findAll('button')[3]?.trigger('click')
    expect(input()).toMatchObject({ type: 'tel', autocomplete: 'tel', spellcheck: 'false' })
    wrapper.unmount()
  })

  it('shows no segment when the field allows a single type', async () => {
    const wrapper = await mountLink({ type: 'link', options: { types: ['email'] } })
    expect(segment(wrapper).exists()).toBe(false)
    wrapper.unmount()
  })

  it('lists only the allowed types', async () => {
    const wrapper = await mountLink({ type: 'link', options: { types: ['tel', 'email'] } })
    expect(
      segment(wrapper)
        .findAll('button')
        .map((b) => b.text()),
    ).toEqual([en['field.link.type_email'], en['field.link.type_phone']])
    wrapper.unmount()
  })

  it('keeps the type out of the settings popover', async () => {
    const wrapper = await mountLink({ type: 'link' }, { type: 'external', url: 'https://example.com' })
    await wrapper.get(`button[aria-label="${en['field.link.settings']}"]`).trigger('click')
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(document.body.querySelectorAll(`[aria-label="${en['field.link.link_type']}"]`)).toHaveLength(1)
    expect(settingsInput(en['field.link.text'])).not.toBeNull()
    wrapper.unmount()
  })

  it('labels the link text and the anchor of an internal link, each with an example in the empty field', async () => {
    const wrapper = await mountLink(
      { type: 'link', options: { types: ['internal'] } },
      { type: 'internal', collection: 'pages', id: 'p1' },
    )
    await wrapper.get(`button[aria-label="${en['field.link.settings']}"]`).trigger('click')
    await vi.waitFor(() => expect(settingsInput(en['field.link.text'])).not.toBeNull())
    expect(settingsInput(en['field.link.text'])?.placeholder).toBe(en['field.link.label_placeholder'])
    expect(settingsInput(en['field.link.anchor'])?.placeholder).toBe(en['field.link.hash_placeholder'])
    wrapper.unmount()
  })
})

describe('field/Link error', () => {
  it('sets what to do about a refused address apart from its cause', async () => {
    const error = `${en['validation.linkAddress']}\n${en['fix.label']}: ${en['validation.linkAddress.fix']}`
    const wrapper = await mountSuspended(Link, {
      props: {
        field: { type: 'link' },
        name: 'Link',
        locale: 'en',
        modelValue: { type: 'external', url: 'no-address' },
        error,
      },
    })
    expect(wrapper.get('.ui-field__error .ui-message-lines__message').text()).toBe(en['validation.linkAddress'])
    expect(wrapper.get('.ui-field__error .fix-line').text()).toBe(
      `${en['fix.label']}: ${en['validation.linkAddress.fix']}`,
    )
    await wrapper.setProps({ error: 'Required' })
    expect(wrapper.get('.ui-field__error').text()).toBe('Required')
    expect(wrapper.find('.fix-line').exists()).toBe(false)
    wrapper.unmount()
  })
})

describe('field/Link correction of an address', () => {
  const mounted = async (modelValue: LinkValue) => {
    const wrapper = await mountSuspended(Link, {
      props: { field: { type: 'link' }, name: 'Link', locale: 'en', modelValue },
      attachTo: document.body,
    })
    return wrapper
  }

  it.each([
    [{ type: 'external', url: 'https://a.example' }, ' https://b.example ', 'https://b.example'],
    [{ type: 'email', email: 'a@example.com' }, 'info@müller.example ', 'info@müller.example'],
    [{ type: 'tel', tel: '1' }, ' +49 30 1 ', '+49 30 1'],
  ] as const)('corrects %s once the input is left and says so', async (value, typed, kept) => {
    const wrapper = await mounted(value)
    const input = wrapper.get('input')
    input.element.value = typed
    await input.trigger('input')
    expect(wrapper.text()).not.toContain(en['corrections.edgeWhiteSpace'])
    await input.trigger('change')
    expect(input.element.value).toBe(kept)
    await vi.waitFor(() => expect(wrapper.text()).toContain(en['corrections.edgeWhiteSpace']))
    wrapper.unmount()
  })

  it('leaves a stored address that nobody changed as it is', async () => {
    const wrapper = await mounted({ type: 'external', url: 'https://a.example ' })
    expect(wrapper.get('input').element.value).toBe('https://a.example ')
    expect(wrapper.emitted('update:modelValue')).toBeUndefined()
    wrapper.unmount()
  })

  it('takes the # from the start of an anchor once it is left', async () => {
    const wrapper = await mounted({ type: 'internal', collection: 'pages', id: 'p1' })
    await wrapper.get(`button[aria-label="${en['field.link.settings']}"]`).trigger('click')
    await vi.waitFor(() => expect(settingsInput(en['field.link.anchor'])).not.toBeNull())
    const anchor = settingsInput(en['field.link.anchor'])!
    anchor.value = '#team'
    anchor.dispatchEvent(new Event('input'))
    await nextTick()
    anchor.dispatchEvent(new Event('change'))
    await vi.waitFor(() => expect(document.body.textContent).toContain(en['corrections.anchorForm']))
    expect(anchor.value).toBe('team')
    wrapper.unmount()
  })
})

describe('field/Link hints and warnings about the address', () => {
  async function mounted(modelValue: unknown) {
    return mountSuspended(Link, {
      props: {
        field: { type: 'link' },
        name: 'Link',
        locale: 'en',
        modelValue: boundaryCast<LinkValue>(modelValue, 'host'),
      },
      attachTo: document.body,
    })
  }
  type Mounted = Awaited<ReturnType<typeof mounted>>
  const warning = (wrapper: Mounted) =>
    wrapper.find('.ui-field__warning').exists() ? wrapper.get('.ui-field__warning').text() : ''
  const type = async (wrapper: Mounted, value: string) => {
    wrapper.get('input').element.value = value
    await wrapper.get('input').trigger('input')
  }

  it.each([
    [{ type: 'email', email: 'info.example.com' }, en['field.link.hint.email']],
    [{ type: 'email', email: 'info@' }, en['field.link.hint.emailPartial']],
    [{ type: 'email', email: '@example.com' }, en['field.link.hint.emailPartial']],
    [{ type: 'tel', tel: 'call us' }, en['field.link.hint.tel']],
  ])('points out %s, also as stored', async (value, said) => {
    const wrapper = await mounted(value)
    expect(warning(wrapper)).toContain(said)
    expect(wrapper.emitted('update:modelValue')).toBeUndefined()
    wrapper.unmount()
  })

  it.each([
    { type: 'email', email: 'a@b?subject=x y' },
    { type: 'tel', tel: '+49 (30) 1' },
    { type: 'external', url: 'https://example.com' },
  ])('says nothing about %s', async (value) => {
    const wrapper = await mounted(value)
    expect(warning(wrapper)).toBe('')
    wrapper.unmount()
  })

  it('leaves a stored link text without an address as it is, and unmarked', async () => {
    const wrapper = await mounted({ type: 'external', label: 'Read on' })
    expect(warning(wrapper)).toBe('')
    expect(wrapper.emitted('update:modelValue')).toBeUndefined()
    wrapper.unmount()
  })

  it('warns and says it aloud once the address of a link with a text is cleared, and takes that back', async () => {
    const stored = { type: 'external', url: 'https://example.com', label: 'Read on' }
    const wrapper = await mounted(stored)
    await type(wrapper, '')
    expect(warning(wrapper)).toContain(en['field.link.textUnaddressed'])
    expect(warning(wrapper)).toContain(en['field.link.addressFix'])
    await vi.waitFor(() =>
      expect(wrapper.get('[role="status"].ui-live-status').text()).toContain(en['field.link.textUnaddressed']),
    )
    expect(wrapper.emitted('update:modelValue')?.at(-1)).toEqual([null])
    await type(wrapper, 'https://example.com')
    expect(warning(wrapper)).toBe('')
    expect(wrapper.emitted('update:modelValue')?.at(-1)).toEqual([stored])
    wrapper.unmount()
  })

  it('keeps a link text stored as null when the address changes, and gives the value back as stored', async () => {
    const stored = { type: 'external', url: 'https://example.com', label: null }
    const wrapper = await mounted(stored)
    expect(wrapper.emitted('update:modelValue')).toBeUndefined()
    await type(wrapper, 'https://b.example')
    expect(wrapper.emitted('update:modelValue')?.at(-1)).toEqual([
      { type: 'external', url: 'https://b.example', label: null },
    ])
    await type(wrapper, 'https://example.com')
    expect(wrapper.emitted('update:modelValue')?.at(-1)).toEqual([stored])
    wrapper.unmount()
  })

  it('gives a stored value back as stored when a change is taken back', async () => {
    const stored = { type: 'external', url: 'https://example.com ', label: ' Read on ' }
    const wrapper = await mounted(stored)
    await type(wrapper, 'https://b.example')
    await type(wrapper, 'https://example.com ')
    expect(wrapper.emitted('update:modelValue')?.at(-1)).toEqual([stored])
    wrapper.unmount()
  })

  it('warns about the anchor of an internal link once another type without an address is chosen', async () => {
    const wrapper = await mounted({ type: 'internal', collection: 'pages', id: 'p1', hash: 'team' })
    await wrapper.get(`[aria-label="${en['field.link.link_type']}"]`).findAll('button')[1]!.trigger('click')
    expect(warning(wrapper)).toContain(en['field.link.anchorUnaddressed'])
    expect(wrapper.emitted('update:modelValue')?.at(-1)).toEqual([null])
    wrapper.unmount()
  })

  const spoken = (wrapper: Mounted) => wrapper.get('[role="status"].ui-live-status').text()
  const leaveInput = async (wrapper: Mounted) => {
    await wrapper.get('input').trigger('blur')
  }

  it('hints at an address only once its field is left, and says it aloud with the name of the field', async () => {
    const wrapper = await mounted({ type: 'email', email: '' })
    await type(wrapper, 'i')
    expect(warning(wrapper)).toBe('')
    await leaveInput(wrapper)
    expect(warning(wrapper)).toContain(en['field.link.hint.email'])
    await vi.waitFor(() => expect(spoken(wrapper)).toContain('Link: ' + en['field.link.hint.email']))
    wrapper.unmount()
  })

  it('says a lost text aloud with the name of the field', async () => {
    const wrapper = await mounted({ type: 'external', url: 'https://example.com', label: 'Read on' })
    await type(wrapper, '')
    await vi.waitFor(() => expect(spoken(wrapper)).toContain('Link: ' + en['field.link.textUnaddressed']))
    wrapper.unmount()
  })

  it('keeps the mark on the settings button for a text that is held', async () => {
    const wrapper = await mounted({ type: 'external', url: 'https://example.com', label: 'Read on' })
    await type(wrapper, '')
    expect(wrapper.find('.ui-link-settings__mark').exists()).toBe(true)
    wrapper.unmount()
  })

  it('moves the focus to the field when the button that cleared it goes away', async () => {
    const wrapper = await mounted({ type: 'external', url: 'https://example.com' })
    const clear = wrapper.get(`button[aria-label="${en['field.link.clear']}"]`)
    boundaryCast<HTMLButtonElement>(clear.element, 'host').focus()
    await clear.trigger('click')
    expect(document.activeElement).toBe(wrapper.get('input').element)
    wrapper.unmount()
  })

  it('focuses the settings button where leaving the field by Tab takes the clear button away', async () => {
    const wrapper = await mounted({ type: 'external', url: 'https://example.com', label: 'Read on' })
    const input = wrapper.get('input')
    boundaryCast<HTMLInputElement>(input.element, 'host').value = '  '
    await input.trigger('input')
    await input.trigger('keydown', { key: 'Tab' })
    boundaryCast<HTMLInputElement>(input.element, 'host').dispatchEvent(new Event('change'))
    await vi.waitFor(() =>
      expect(document.activeElement).toBe(wrapper.get(`button[aria-label="${en['field.link.settings']}"]`).element),
    )
    wrapper.unmount()
  })

  it('asks for an entry where an internal link has a text and none is chosen', async () => {
    const wrapper = await mounted({ type: 'external', url: 'https://example.com', label: 'Read on' })
    await wrapper.get(`[aria-label="${en['field.link.link_type']}"]`).findAll('button')[0]!.trigger('click')
    expect(warning(wrapper)).toContain(en['field.link.textNoEntry'])
    expect(warning(wrapper)).toContain(en['field.link.entryFix'])
    expect(warning(wrapper)).not.toContain(en['field.link.addressFix'])
    wrapper.unmount()
  })

  it('says that an address of another type leaves the anchor of the internal link out', async () => {
    const wrapper = await mounted({ type: 'internal', collection: 'pages', id: 'p1', hash: 'team' })
    await wrapper.get(`[aria-label="${en['field.link.link_type']}"]`).findAll('button')[1]!.trigger('click')
    await type(wrapper, 'https://example.com')
    expect(warning(wrapper)).toContain(en['field.link.anchorDropped'])
    expect(warning(wrapper)).toContain(en['field.link.internalFix'])
    wrapper.unmount()
  })

  it('says nothing about an address in a field that is only shown', async () => {
    const wrapper = await mountSuspended(Link, {
      props: {
        field: { type: 'link' },
        name: 'Link',
        locale: 'en',
        modelValue: { type: 'email', email: 'info.example.com' },
      },
      global: { provide: { [viewOnlyKey as symbol]: computed(() => true) } },
      attachTo: document.body,
    })
    expect(wrapper.find('.ui-field__warning').exists()).toBe(false)
    wrapper.unmount()
  })

  it('warns about an anchor without a chosen page', async () => {
    const wrapper = await mountSuspended(Link, {
      props: {
        field: { type: 'link', options: { types: ['internal'] } },
        name: 'Link',
        locale: 'en',
        modelValue: null,
      },
      attachTo: document.body,
    })
    await wrapper.get(`button[aria-label="${en['field.link.settings']}"]`).trigger('click')
    await vi.waitFor(() => expect(settingsInput(en['field.link.anchor'])).not.toBeNull())
    const anchor = settingsInput(en['field.link.anchor'])!
    anchor.value = 'team'
    anchor.dispatchEvent(new Event('input'))
    await vi.waitFor(() => expect(wrapper.text()).toContain(en['field.link.anchorNoEntry']))
    wrapper.unmount()
  })
})

describe('field/Link when the form replaces what a field holds', () => {
  const stored: LinkValue = { type: 'external', url: 'https://example.com', label: 'Read on' }
  const theirs: LinkValue = { type: 'external', url: 'https://server.example', label: 'Read on' }

  async function held() {
    const value = shallowRef<LinkValue | null>(stored)
    const written: unknown[] = []
    const kept = keptInputs({ markInvalid: () => {}, shown: () => true })
    const host = defineComponent({
      setup() {
        provide(editorFormContextKey, boundaryCast<EditorFormContext>({ kept, markInvalid: () => {} }, 'host'))
        return () =>
          h(Link, {
            field: { type: 'link' },
            fieldKey: 'link',
            name: 'Link',
            locale: 'en',
            modelValue: value.value,
            'onUpdate:modelValue': (next: LinkValue | null | undefined) => {
              written.push(next)
              value.value = next ?? null
            },
          })
      },
    })
    const wrapper = await mountSuspended(host, { attachTo: document.body })
    wrapper.get('input').element.value = ''
    await wrapper.get('input').trigger('input')
    await nextTick()
    expect(value.value).toBeNull()
    expect(kept.texts()).toHaveLength(1)
    written.length = 0
    return { wrapper, value, written, kept }
  }

  it.each([
    ['the stored link', stored],
    ['another link', theirs],
  ])('shows %s after the changes were discarded and writes nothing', async (_, next) => {
    const { wrapper, value, written, kept } = await held()
    kept.clear()
    value.value = next
    await nextTick()
    await nextTick()
    expect(written).toEqual([])
    expect(value.value).toEqual(next)
    expect(wrapper.get('input').element.value).toBe(next.url)
    expect(kept.texts()).toEqual([])
    wrapper.unmount()
  })

  it('writes nothing where the entry holds no link after the changes were discarded', async () => {
    const { wrapper, value, written, kept } = await held()
    kept.clear()
    await nextTick()
    await nextTick()
    expect(written).toEqual([])
    expect(value.value).toBeNull()
    expect(wrapper.find('.ui-field__warning').exists()).toBe(false)
    wrapper.unmount()
  })

  it('shows a value put in its place, as an undo or another version does, and writes nothing', async () => {
    const { wrapper, value, written, kept } = await held()
    value.value = theirs
    await nextTick()
    await nextTick()
    expect(written).toEqual([])
    expect(wrapper.get('input').element.value).toBe(theirs.url)
    expect(kept.texts()).toEqual([])
    wrapper.unmount()
  })
})
