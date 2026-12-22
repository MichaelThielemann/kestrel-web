import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import { flushPromises } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { computed, h, provide, ref, type Component } from 'vue'
import { boundaryCast } from '#kestrel/cast'
import type { AdminSchema, MediaItem } from '#kestrel-admin/types/api'
import type { FieldDef } from '#kestrel-admin/types/kestrel'
import { en } from '#kestrel-admin/i18n/en'
import { viewOnlyKey } from '../../composables/useViewOnly'
import FieldDateRange from './DateRange.vue'
import FieldDatetime from './Datetime.vue'
import FieldDateZone from './DateZone.vue'
import FieldJson from './Json.vue'
import FieldLink from './Link.vue'
import FieldMedia from './Media.vue'
import FieldTime from './Time.vue'

const { schema, media } = vi.hoisted(() => {
  const schema = {
    locales: { all: ['en'], primary: 'en', prefixPrimary: false },
    collections: [{ name: 'pages', mode: 'multi', label: { singular: 'Page', plural: 'Pages' }, fields: {}, capabilities: { listAll: { method: 'GET', path: '/pages' } } }],
    features: [],
    capabilities: { listMedia: { method: 'GET', path: '/media' } },
  }
  const media = { items: [] as unknown[] }
  return { schema, media }
})
mockNuxtImport('useSchema', () => () => ({
  schema: computed(() => boundaryCast<AdminSchema>(schema, 'json')),
  error: computed(() => null),
  load: () => Promise.resolve('ok' as const),
  clear: () => {},
}))
mockNuxtImport('useAdminApi', () => () => (route: unknown) => {
  const items = JSON.stringify(route).includes('/pages') ? [{ id: 'p1', title: 'About us' }] : media.items
  return Promise.resolve({ items, total: items.length })
})

beforeEach(() => {
  const base: MediaQueryList = {
    matches: false, media: '', onchange: null,
    addListener: () => {}, removeListener: () => {}, addEventListener: () => {}, removeEventListener: () => {}, dispatchEvent: () => false,
  }
  window.matchMedia = (query: string) => ({ ...base, media: query })
  media.items = []
})

function field(def: Record<string, unknown>): FieldDef {
  return boundaryCast<FieldDef>(def, 'json')
}

function file(id: string): MediaItem {
  return boundaryCast<MediaItem>({ id, filename: `${id}.jpg`, contentType: 'image/jpeg', size: 1024, path: `/media/${id}.jpg`, alt: 'A description', width: 20, height: 10, variants: [] }, 'json')
}

async function mountReader(component: Component, props: Record<string, unknown>) {
  const written = vi.fn()
  const Host = {
    setup() {
      provide(viewOnlyKey, ref(true))
      return () => h(component, { locale: 'en', disabled: true, 'onUpdate:modelValue': written, ...props })
    },
  }
  const wrapper = await mountSuspended(Host)
  await flushPromises()
  return { wrapper, written }
}

describe('a JSON value for a reader who may not write', () => {
  it('is read-only rather than disabled, so it can be focused and copied', async () => {
    const { wrapper } = await mountReader(FieldJson, { field: field({ type: 'json' }), name: 'Data', modelValue: { seats: 2 } })
    const area = wrapper.get('textarea')
    expect(area.attributes('readonly')).toBeDefined()
    expect(area.attributes('disabled')).toBeUndefined()
    expect(area.element.value).toContain('"seats": 2')
  })

  it('shows the placeholder of an empty value', async () => {
    const { wrapper } = await mountReader(FieldJson, { field: field({ type: 'json' }), name: 'Data', modelValue: null })
    expect(wrapper.get('textarea').attributes('placeholder')).toBe('—')
  })
})

describe('a link for a reader who may not write', () => {
  it.each([
    [{ type: 'external', url: 'https://example.test/a' }, 'https://example.test/a'],
    [{ type: 'external', url: '/contact' }, '/contact'],
    [{ type: 'email', email: 'info@example.test' }, 'mailto:info@example.test'],
    [{ type: 'tel', tel: '+49 30 1' }, 'tel:+49%2030%201'],
  ])('offers to open the target of %o', async (modelValue, href) => {
    const { wrapper } = await mountReader(FieldLink, { field: field({ type: 'link' }), name: 'Link', modelValue })
    expect(wrapper.get('a.ui-link__open').attributes('href')).toBe(href)
  })

  it('offers nothing to open for an address a browser would run', async () => {
    const { wrapper } = await mountReader(FieldLink, { field: field({ type: 'link' }), name: 'Link', modelValue: { type: 'external', url: 'javascript:alert(1)' } })
    expect(wrapper.find('a').exists()).toBe(false)
  })

  it('leads to the entry an internal link points at, and shows its link text and anchor', async () => {
    const { wrapper } = await mountReader(FieldLink, { field: field({ type: 'link' }), name: 'Link', modelValue: { type: 'internal', collection: 'pages', id: 'p1', label: 'Who we are', hash: 'team' } })
    expect(wrapper.get('a.ui-link__open').attributes('href')).toBe('/admin/pages/p1?locale=en')
    const inputs = wrapper.findAll('input')
    expect(inputs.map((input) => input.element.value)).toEqual(['About us', 'Who we are', 'team'])
    expect(inputs.every((input) => input.attributes('readonly') !== undefined)).toBe(true)
  })
})

describe('media for a reader who may not write', () => {
  it('lists several files with their name and size, each one focusable, and nothing to press', async () => {
    media.items = [file('one'), file('two')]
    const { wrapper } = await mountReader(FieldMedia, { field: field({ type: 'media', options: { multiple: true } }), name: 'Gallery', modelValue: ['one', 'two'] })
    const rows = wrapper.findAll('[role="group"][tabindex="0"]')
    expect(rows.map((row) => row.attributes('aria-label')?.startsWith('Gallery: '))).toEqual([true, true])
    expect(rows[1]!.attributes('aria-label')).toContain('two.jpg')
    expect(rows[1]!.text()).toContain('20 × 10')
    expect(wrapper.findAll('button')).toHaveLength(0)
  })

  it('makes a single file focusable and names it after the field', async () => {
    media.items = [file('one')]
    const { wrapper } = await mountReader(FieldMedia, { field: field({ type: 'media', options: { multiple: false } }), name: 'Image', modelValue: 'one' })
    const row = wrapper.get('[role="group"][tabindex="0"]')
    expect(row.attributes('aria-label')).toContain('Image: one.jpg')
    expect(row.attributes('id')).toBe(wrapper.get('label').attributes('for'))
    expect(wrapper.findAll('button')).toHaveLength(0)
  })
})

describe('dates and times for a reader who may not write', () => {
  it('keeps an empty date focusable and says that it is empty', async () => {
    const { wrapper } = await mountReader(FieldDatetime, { field: field({ type: 'datetime' }), name: 'Starts', modelValue: null })
    const empty = wrapper.get('.ui-datepicker__segment--empty')
    expect(empty.attributes('tabindex')).toBe('0')
    expect(empty.attributes('role')).toBe('textbox')
    expect(empty.attributes('aria-readonly')).toBe('true')
    expect(empty.attributes('aria-label')).toBe('Starts')
    expect(empty.text()).toContain(en['datePicker.empty'])
  })

  it('keeps both empty ends of a range focusable', async () => {
    const { wrapper } = await mountReader(FieldDateRange, { field: field({ type: 'dateRange', options: { mode: 'date' } }), name: 'Days', modelValue: null })
    expect(wrapper.findAll('.ui-datepicker__segment--empty[tabindex="0"][role="textbox"]')).toHaveLength(2)
  })

  it.each([
    ['a date and time', FieldDatetime, { type: 'datetime' }, Date.UTC(2026, 2, 14, 12, 0)],
    ['a time', FieldTime, { type: 'time' }, '09:00'],
    ['a range', FieldDateRange, { type: 'dateRange' }, { from: Date.UTC(2026, 2, 14, 12, 0), to: Date.UTC(2026, 2, 15, 12, 0) }],
  ])('shows %s without a button that opens a calendar or a list of times', async (_name, component, def, modelValue) => {
    const { wrapper, written } = await mountReader(component, { field: field(def), name: 'When', modelValue })
    expect(wrapper.findAll('button')).toHaveLength(0)
    for (const target of wrapper.findAll('input, [data-reka-date-field-segment]:not([data-reka-date-field-segment="literal"])')) {
      for (const key of ['ArrowUp', 'ArrowDown', 'Backspace', 'Delete', '2', 'Enter']) await target.trigger('keydown', { key })
      await target.trigger('blur')
    }
    expect(written).not.toHaveBeenCalled()
  })

  it('lets the zone of a date be focused', async () => {
    const { wrapper } = await mountReader(FieldDateZone, { label: 'Zone', siteZone: 'Europe/Berlin', modelValue: 'Europe/Lisbon' })
    expect(wrapper.get('output').attributes('tabindex')).toBe('0')
  })
})
