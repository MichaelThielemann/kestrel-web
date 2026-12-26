import { mountSuspended } from '@nuxt/test-utils/runtime'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { FieldDef, LinkValue } from '#kestrel-admin/types/kestrel'
import { en } from '#kestrel-admin/i18n/en'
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
  const label = [...document.body.querySelectorAll<HTMLLabelElement>('.ui-popover label, [role="dialog"] label')].find((node) => node.textContent.trim() === name)
  return label ? document.body.querySelector<HTMLInputElement>(`[id="${label.htmlFor}"]`) : null
}

async function openSettings(field: FieldDef) {
  const wrapper = await mountSuspended(Link, {
    props: { field, name: 'Link', locale: 'en', modelValue: { type: 'external', url: 'https://example.com', label: 'Read on' } },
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
    const wrapper = await mountSuspended(Link, { props: { field, name: 'Link', locale: 'en', modelValue }, attachTo: document.body })
    return wrapper
  }
  const segment = (wrapper: Awaited<ReturnType<typeof mountLink>>) => wrapper.find(`[aria-label="${en['field.link.link_type']}"]`)

  it('offers the link types as a segment above the value, the internal one first', async () => {
    const wrapper = await mountLink({ type: 'link' }, { type: 'external', url: 'https://example.com' })
    const items = segment(wrapper).findAll('button')
    expect(items.map((b) => b.text())).toEqual([en['field.link.type_internal'], en['field.link.type_url'], en['field.link.type_email'], en['field.link.type_phone']])
    expect(items.map((b) => b.attributes('aria-pressed'))).toEqual(['false', 'true', 'false', 'false'])
    const follows = segment(wrapper).element.compareDocumentPosition(wrapper.get('input').element) & Node.DOCUMENT_POSITION_FOLLOWING
    expect(follows).toBeTruthy()
    wrapper.unmount()
  })

  it('switches the value input with the type', async () => {
    const wrapper = await mountLink({ type: 'link' }, { type: 'external', url: 'https://example.com' })
    expect(wrapper.get('input').attributes('type')).toBe('url')
    await segment(wrapper).findAll('button')[2]?.trigger('click')
    expect(wrapper.get('input').attributes('type')).toBe('email')
    await segment(wrapper).findAll('button')[3]?.trigger('click')
    expect(wrapper.get('input').attributes('type')).toBe('tel')
    wrapper.unmount()
  })

  it('shows no segment when the field allows a single type', async () => {
    const wrapper = await mountLink({ type: 'link', options: { types: ['email'] } })
    expect(segment(wrapper).exists()).toBe(false)
    wrapper.unmount()
  })

  it('lists only the allowed types', async () => {
    const wrapper = await mountLink({ type: 'link', options: { types: ['tel', 'email'] } })
    expect(segment(wrapper).findAll('button').map((b) => b.text())).toEqual([en['field.link.type_email'], en['field.link.type_phone']])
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
    const wrapper = await mountLink({ type: 'link', options: { types: ['internal'] } }, { type: 'internal', collection: 'pages', id: 'p1' })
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
    const wrapper = await mountSuspended(Link, { props: { field: { type: 'link' }, name: 'Link', locale: 'en', modelValue: { type: 'external', url: 'no-address' }, error } })
    expect(wrapper.get('.ui-field__error .ui-message-lines__message').text()).toBe(en['validation.linkAddress'])
    expect(wrapper.get('.ui-field__error .fix-line').text()).toBe(`${en['fix.label']}: ${en['validation.linkAddress.fix']}`)
    await wrapper.setProps({ error: 'Required' })
    expect(wrapper.get('.ui-field__error').text()).toBe('Required')
    expect(wrapper.find('.fix-line').exists()).toBe(false)
    wrapper.unmount()
  })
})
