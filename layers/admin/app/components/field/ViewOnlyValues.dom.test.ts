import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import { flushPromises } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { computed, h, provide, ref, type Component } from 'vue'
import { boundaryCast } from '#kestrel/cast'
import type { AdminSchema, MediaItem } from '#kestrel-admin/types/api'
import type { FieldDef } from '#kestrel-admin/types/kestrel'
import { en } from '#kestrel-admin/i18n/en'
import { de } from '#kestrel-admin/i18n/de'
import UiIcon from '../ui/Icon.vue'
import UiTextInput from '../ui/TextInput.vue'
import { viewOnlyKey } from '../../composables/useViewOnly'
import FieldDateRange from './DateRange.vue'
import FieldDatetime from './Datetime.vue'
import FieldDateZone from './DateZone.vue'
import FieldJson from './Json.vue'
import FieldLink from './Link.vue'
import FieldMedia from './Media.vue'
import FieldNumber from './Number.vue'
import MediaSingleRow from './MediaSingleRow.vue'
import FieldTime from './Time.vue'
import { keyboardFocus } from '../../utils/__fixtures__/keyboard-focus'

const { schema, media } = vi.hoisted(() => {
  const schema = {
    locales: { all: ['en'], primary: 'en', prefixPrimary: false },
    collections: [
      {
        name: 'pages',
        mode: 'multi',
        label: { singular: 'Page', plural: 'Pages' },
        fields: {},
        capabilities: { listAll: { method: 'GET', path: '/pages' } },
      },
    ],
    features: [],
    capabilities: { listMedia: { method: 'GET', path: '/media' } },
  }
  const media = { items: [] as unknown[] }
  return { schema, media }
})
const adminLang = ref('en')
mockNuxtImport('useAdminLang', () => () => adminLang)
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
    matches: false,
    media: '',
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  }
  adminLang.value = 'en'
  window.matchMedia = (query: string) => ({ ...base, media: query })
  media.items = []
})

function field(def: Record<string, unknown>): FieldDef {
  return boundaryCast<FieldDef>(def, 'json')
}

function file(id: string): MediaItem {
  return boundaryCast<MediaItem>(
    {
      id,
      filename: `${id}.jpg`,
      contentType: 'image/jpeg',
      size: 1024,
      path: `/media/${id}.jpg`,
      alt: 'A description',
      width: 20,
      height: 10,
      variants: [],
    },
    'json',
  )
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
  it('sizes its box to the lines of the value, up to a limit', async () => {
    const rows = async (modelValue: unknown) =>
      (await mountReader(FieldJson, { field: field({ type: 'json' }), name: 'Data', modelValue })).wrapper
        .get('textarea')
        .attributes('rows')
    expect(await rows({ seats: 2 })).toBe('3')
    expect(await rows(new Array(50).fill(1))).toBe('16')
    expect(await rows(null)).toBe('1')
  })

  it('is read-only rather than disabled, so it can be focused and copied', async () => {
    const { wrapper } = await mountReader(FieldJson, {
      field: field({ type: 'json' }),
      name: 'Data',
      modelValue: { seats: 2 },
    })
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
    [{ type: 'tel', tel: '+49 30 1' }, 'tel:+49301'],
  ])('offers to open the target of %o', async (modelValue, href) => {
    const { wrapper } = await mountReader(FieldLink, { field: field({ type: 'link' }), name: 'Link', modelValue })
    expect(wrapper.get('a.ui-link__open').attributes('href')).toBe(href)
  })

  it('offers nothing to open for an address a browser would run', async () => {
    const { wrapper } = await mountReader(FieldLink, {
      field: field({ type: 'link' }),
      name: 'Link',
      modelValue: { type: 'external', url: 'javascript:alert(1)' },
    })
    expect(wrapper.find('a').exists()).toBe(false)
  })

  it('leads to the entry an internal link points at, and shows its link text and anchor', async () => {
    const { wrapper } = await mountReader(FieldLink, {
      field: field({ type: 'link' }),
      name: 'Link',
      modelValue: { type: 'internal', collection: 'pages', id: 'p1', label: 'Who we are', hash: 'team' },
    })
    expect(wrapper.get('a.ui-link__open').attributes('href')).toBe('/admin/pages/p1?locale=en')
    const inputs = wrapper.findAll('input')
    expect(inputs.map((input) => input.element.value)).toEqual(['About us', 'Who we are', 'team'])
    expect(inputs.every((input) => input.attributes('readonly') !== undefined)).toBe(true)
  })
})

describe('the parts of a link for a reader who may not write', () => {
  it('shows link text and anchor as parts of the link, under its name', async () => {
    const { wrapper } = await mountReader(FieldLink, {
      field: field({ type: 'link' }),
      name: 'Call to action',
      modelValue: { type: 'internal', collection: 'pages', id: 'p1', label: 'Who we are', hash: 'team' },
    })
    const group = wrapper.get('[role="group"][aria-label="Call to action"]')
    expect(group.findAll('.ui-link__extra-label').map((label) => label.text())).toEqual([
      en['field.link.text'],
      en['field.link.anchor'],
    ])
    expect(
      group.findAll('input').map((input) => wrapper.get(`[id="${input.attributes('aria-labelledby')}"]`).text()),
    ).toEqual([en['field.link.text'], en['field.link.anchor']])
  })

  it.each([
    [{ type: 'external', url: 'https://example.test/' }, 'external-link'],
    [{ type: 'email', email: 'info@example.test' }, 'message-square'],
    [{ type: 'tel', tel: '+49 30 1' }, 'smartphone'],
    [{ type: 'internal', collection: 'pages', id: 'p1' }, 'file-text'],
  ])('marks the way to the target of %o with its own icon', async (modelValue, icon) => {
    const { wrapper } = await mountReader(FieldLink, { field: field({ type: 'link' }), name: 'Link', modelValue })
    expect(wrapper.get('.ui-link__open').findComponent(UiIcon).props('name')).toBe(icon)
  })

  it('quotes the field name in the name of the way to the target', async () => {
    const { wrapper } = await mountReader(FieldLink, {
      field: field({ type: 'link' }),
      name: 'Link',
      modelValue: { type: 'email', email: 'info@example.test' },
    })
    expect(wrapper.get('.ui-link__open').attributes('aria-label')).toBe('Open the target of “Link”')
    expect(de['field.link.open']).toBe('Ziel von „{name}“ öffnen')
    expect(de['field.link.openNewTab']).toBe('Ziel von „{name}“ in neuem Tab öffnen')
  })
})

describe('a long value in a read-only text field', () => {
  it('offers the full value in a tooltip on focus', async () => {
    const width = vi.spyOn(HTMLInputElement.prototype, 'scrollWidth', 'get').mockReturnValue(500)
    const client = vi.spyOn(HTMLInputElement.prototype, 'clientWidth', 'get').mockReturnValue(100)
    const wrapper = await mountSuspended(UiTextInput, {
      props: { modelValue: 'https://example.test/a/very/long/address' },
      attrs: { readonly: true },
      attachTo: document.body,
    })
    await flushPromises()
    await keyboardFocus(wrapper.get('input'))
    await vi.waitFor(() =>
      expect(document.body.querySelector('.ui-tooltip')?.textContent).toContain(
        'https://example.test/a/very/long/address',
      ),
    )
    wrapper.unmount()
    width.mockRestore()
    client.mockRestore()
  })
})

describe('media for a reader who may not write', () => {
  it('lists several files with their name and size, each one focusable, and nothing to press', async () => {
    media.items = [file('one'), file('two')]
    const { wrapper } = await mountReader(FieldMedia, {
      field: field({ type: 'media', options: { multiple: true } }),
      name: 'Gallery',
      modelValue: ['one', 'two'],
    })
    const rows = wrapper.findAll('[role="group"][tabindex="0"]')
    expect(rows.map((row) => row.attributes('aria-label')?.startsWith('Gallery: '))).toEqual([true, true])
    expect(rows[1]!.attributes('aria-label')).toContain('two.jpg')
    expect(rows[1]!.text()).toContain('20\u00a0×\u00a010')
    expect(wrapper.findAll('button')).toHaveLength(0)
  })

  it('says in the description of a file that its alt text is missing', async () => {
    media.items = [{ ...file('one'), alt: '' }]
    const { wrapper } = await mountReader(FieldMedia, {
      field: field({ type: 'media', options: { multiple: false } }),
      name: 'Image',
      modelValue: 'one',
    })
    const ids = wrapper.get('[role="group"][tabindex="0"]').attributes('aria-describedby')!.split(' ')
    expect(ids.map((id) => wrapper.get(`[id="${id}"]`).text())).toContain(en['media.altMissing'])
  })

  it('says in the description of a file that it is in the trash', async () => {
    const wrapper = await mountSuspended(MediaSingleRow, {
      props: { item: null, name: 'Image', trashedName: 'old.jpg', readonly: true, canCrop: false, canReplace: false },
    })
    const ids = wrapper.get('[role="group"][tabindex="0"]').attributes('aria-describedby')!.split(' ')
    expect(ids.map((id) => wrapper.get(`[id="${id}"]`).text())).toEqual([en['field.media.trashed']])
  })

  it('shows an empty media field like the other empty fields', async () => {
    const { wrapper } = await mountReader(FieldMedia, {
      field: field({ type: 'media', options: { multiple: false } }),
      name: 'Image',
      modelValue: null,
    })
    expect(wrapper.get('input').element.value).toBe('')
    expect(wrapper.get('input').attributes('placeholder')).toBe('—')
  })

  it('makes a single file focusable and names it after the field', async () => {
    media.items = [file('one')]
    const { wrapper } = await mountReader(FieldMedia, {
      field: field({ type: 'media', options: { multiple: false } }),
      name: 'Image',
      modelValue: 'one',
    })
    const row = wrapper.get('[role="group"][tabindex="0"]')
    expect(row.attributes('aria-label')).toContain('Image: one.jpg')
    expect(row.attributes('id')).toBe(wrapper.get('label').attributes('for'))
    expect(wrapper.findAll('button')).toHaveLength(0)
  })
})

describe('dates and times for a reader who may not write', () => {
  const shown = (wrapper: Awaited<ReturnType<typeof mountReader>>['wrapper']) =>
    wrapper.findAll('input').map((input) => input.element.value)

  it('shows a date and time as one read-only value, not as parts to step through', async () => {
    const { wrapper } = await mountReader(FieldDatetime, {
      field: field({ type: 'datetime' }),
      name: 'Starts',
      modelValue: Date.UTC(2026, 2, 14, 12, 0),
    })
    expect(shown(wrapper)).toEqual([expect.stringMatching(/^03\/14\/2026, \d\d:00$/)])
    expect(wrapper.get('input').attributes('readonly')).toBeDefined()
    expect(wrapper.get('input').attributes('aria-label')).toBe('Starts')
    expect(wrapper.find('[role="spinbutton"]').exists()).toBe(false)
  })

  it('shows each end of a range as one read-only value named after its end', async () => {
    const { wrapper } = await mountReader(FieldDateRange, {
      field: field({ type: 'dateRange', options: { mode: 'date' } }),
      name: 'Days',
      modelValue: { from: Date.UTC(2026, 2, 14, 12), to: Date.UTC(2026, 2, 16, 12) },
    })
    expect(shown(wrapper)).toEqual(['03/14/2026', '03/16/2026'])
    expect(
      wrapper.findAll('input').map((input) => wrapper.get(`[id="${input.attributes('aria-labelledby')}"]`).text()),
    ).toEqual([en['dateRange.from'], en['dateRange.to']])
    expect(wrapper.find('[role="spinbutton"]').exists()).toBe(false)
  })

  it.each([
    ['a date', FieldDatetime, { type: 'datetime' }, 1],
    ['a range', FieldDateRange, { type: 'dateRange', options: { mode: 'date' } }, 2],
  ])('shows %s without a value as empty read-only fields', async (_name, component, def, count) => {
    const { wrapper } = await mountReader(component, { field: field(def), name: 'When', modelValue: null })
    expect(shown(wrapper)).toEqual(new Array(count).fill(''))
    expect(wrapper.findAll('input').map((input) => input.attributes('placeholder'))).toEqual(new Array(count).fill('—'))
  })

  it.each([
    ['a date', FieldDatetime, { type: 'datetime' }],
    ['a range', FieldDateRange, { type: 'dateRange' }],
  ])('leaves %s without a value readable while its zone is not chosen', async (_name, component, def) => {
    const { wrapper } = await mountReader(component, {
      field: field(def),
      name: 'When',
      modelValue: null,
      zone: { value: null, required: true },
    })
    expect(wrapper.findAll('input').length).toBeGreaterThan(0)
    expect(
      wrapper
        .findAll('input')
        .every((input) => input.attributes('disabled') === undefined && input.attributes('readonly') !== undefined),
    ).toBe(true)
  })

  it('does not say that a new input replaces an unreadable date', async () => {
    const { wrapper } = await mountReader(FieldDatetime, {
      field: field({ type: 'datetime' }),
      name: 'Starts',
      modelValue: 'soon',
    })
    expect(wrapper.get('.ui-field__error').text()).toBe(
      en['field.datetime.unreadableStored'].replace('{value}', 'soon'),
    )
  })

  it.each([
    ['a date and time', FieldDatetime, { type: 'datetime' }, Date.UTC(2026, 2, 14, 12, 0)],
    ['a time', FieldTime, { type: 'time' }, '09:00'],
    [
      'a range',
      FieldDateRange,
      { type: 'dateRange' },
      { from: Date.UTC(2026, 2, 14, 12, 0), to: Date.UTC(2026, 2, 15, 12, 0) },
    ],
  ])(
    'shows %s without a button that opens a calendar or a list of times',
    async (_name, component, def, modelValue) => {
      const { wrapper, written } = await mountReader(component, { field: field(def), name: 'When', modelValue })
      expect(wrapper.findAll('button')).toHaveLength(0)
      for (const target of wrapper.findAll('input')) {
        for (const key of ['ArrowUp', 'ArrowDown', 'Backspace', 'Delete', '2', 'Enter'])
          await target.trigger('keydown', { key })
        await target.trigger('blur')
      }
      expect(written).not.toHaveBeenCalled()
    },
  )

  it('lets the zone of a date be focused', async () => {
    const { wrapper } = await mountReader(FieldDateZone, {
      label: 'Zone',
      siteZone: 'Europe/Berlin',
      modelValue: 'Europe/Lisbon',
    })
    expect(wrapper.get('output').attributes('tabindex')).toBe('0')
  })
})

describe('a time zone for a reader who may not write', () => {
  it.each([
    ['a site zone', 'Europe/Berlin', false],
    ['a stored date', 'Europe/Berlin', true],
    ['no site zone', null, false],
  ])(
    'shows a missing required zone as empty, without asking to choose one, with %s',
    async (_name, siteZone, keeps) => {
      const { wrapper } = await mountReader(FieldDateZone, {
        label: 'Zone',
        siteZone,
        keeps,
        required: true,
        hint: en['field.zone.moves'],
        modelValue: null,
      })
      expect(wrapper.get('output').text()).toBe('—')
      expect(wrapper.find('.ui-field__warning').exists()).toBe(false)
      expect(wrapper.text()).not.toContain(en['field.zone.moves'])
      expect(wrapper.find('.ui-info-toggle, button').exists()).toBe(false)
    },
  )

  it('shows a stored zone', async () => {
    const { wrapper } = await mountReader(FieldDateZone, {
      label: 'Zone',
      siteZone: 'Europe/Berlin',
      required: true,
      modelValue: 'Europe/Lisbon',
    })
    expect(wrapper.get('output').text()).toContain('Europe/Lisbon')
  })
})

describe('a number for a reader who may not write', () => {
  it.each([
    ['de', '12,5 EUR'],
    ['en', '12.5 EUR'],
  ])('is written as the admin in %s enters it', async (lang, text) => {
    adminLang.value = lang
    const { wrapper } = await mountReader(FieldNumber, {
      field: field({ type: 'number', options: { unit: 'EUR' } }),
      name: 'Price',
      modelValue: 12.5,
    })
    expect(wrapper.get('input').element.value).toBe(text)
  })
})

describe('a read-only value without a hint', () => {
  it('is not described by its own tooltip, so it is not read twice', async () => {
    const width = vi.spyOn(HTMLInputElement.prototype, 'scrollWidth', 'get').mockReturnValue(500)
    const client = vi.spyOn(HTMLInputElement.prototype, 'clientWidth', 'get').mockReturnValue(100)
    const wrapper = await mountSuspended(UiTextInput, {
      props: { modelValue: 'a very long value' },
      attrs: { readonly: true },
      attachTo: document.body,
    })
    await flushPromises()
    await keyboardFocus(wrapper.get('input'))
    await vi.waitFor(() => expect(document.body.querySelector('.ui-tooltip')).not.toBeNull())
    expect(wrapper.get('input').attributes('aria-describedby')).toBeUndefined()
    wrapper.unmount()
    width.mockRestore()
    client.mockRestore()
  })
})
