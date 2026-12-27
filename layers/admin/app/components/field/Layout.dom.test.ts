import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it, onTestFinished, vi } from 'vitest'
import { computed } from 'vue'
import { boundaryCast } from '#kestrel/cast'
import type { AdminSchema } from '#kestrel-admin/types/api'
import type { FieldDef } from '#kestrel-admin/types/kestrel'
import Layout from './Layout.vue'

const { schema } = vi.hoisted(() => {
  const schema: AdminSchema = {
    locales: { all: ['de', 'en'], primary: 'de', prefixPrimary: false },
    collections: [],
    features: [],
    capabilities: {
      listMedia: { method: 'GET', path: '/media' },
      listMediaFolders: { method: 'GET', path: '/media/folders' },
    },
  }
  return { schema }
})

mockNuxtImport('useSchema', () => () => ({
  schema: computed(() => schema),
  error: computed(() => null),
  load: () => Promise.resolve('ok' as const),
  clear: () => {},
}))

const slug: FieldDef = { type: 'text', required: true, unique: false, label: 'Slug' }
const choice = (options: Partial<{ multiple: boolean; display: 'select' | 'buttons' }> = {}): FieldDef => ({
  type: 'choice',
  required: true,
  unique: false,
  label: 'Status',
  options: {
    choices: [
      { value: 'draft', label: 'Entwurf' },
      { value: 'published', label: 'Veröffentlicht' },
    ],
    ...options,
  },
})

async function columns(status: FieldDef): Promise<string | undefined> {
  const wrapper = await mountSuspended(Layout, {
    props: {
      layout: [{ kind: 'row', fields: ['slug', 'status'], tracks: [2, 1] }],
      fields: { slug, status },
      values: { slug: 'start', status: 'published' },
      locale: 'de',
    },
  })
  const style = wrapper.get('.ui-field-row').attributes('style')
  wrapper.unmount()
  return /--ui-field-cols:\s*([^;]+)/.exec(style ?? '')?.[1]?.trim()
}

describe('the columns of a field row', () => {
  it('give a single choice room for its longest label and its select chrome, at most half the row, in edit and view-only alike', async () => {
    expect(await columns(choice())).toBe('2fr minmax(min(19ch, 50%), 1fr)')
  })

  it('keep plain fractions for choices shown as buttons or as a multiple choice', async () => {
    expect(await columns(choice({ display: 'buttons' }))).toBe('2fr 1fr')
    expect(await columns(choice({ multiple: true }))).toBe('2fr 1fr')
  })
})

describe('a field with a condition', () => {
  const extra: FieldDef = {
    type: 'text',
    required: false,
    unique: false,
    label: 'Extra',
    condition: { field: 'slug', is: 'more' },
  }
  const title: FieldDef = { type: 'text', required: false, unique: false, label: 'Title' }

  it('takes its row with it while it is hidden and leaves the controls after it in place', async () => {
    const wrapper = await mountSuspended(Layout, {
      props: { fields: { slug, extra, title }, values: { slug: 'start' }, locale: 'en' },
    })
    onTestFinished(() => wrapper.unmount())
    expect(wrapper.findAll('.ui-field-row')).toHaveLength(2)
    const input = wrapper.get('[data-field-key="title"] input').element
    await wrapper.setProps({ values: { slug: 'more' } })
    expect(wrapper.findAll('.ui-field-row')).toHaveLength(3)
    expect(wrapper.get('[data-field-key="title"] input').element).toBe(input)
  })
})

describe('the source of a localized field', () => {
  const title: FieldDef = { type: 'text', required: true, unique: false, label: 'Title', localized: true }
  const source = (values: Record<string, unknown>) => ({ locale: 'de', values, copy: () => undefined })
  const mountWith = (own: string, values: Record<string, unknown>) =>
    mountSuspended(Layout, {
      props: {
        layout: [{ kind: 'row', fields: ['title'], tracks: [1] }],
        fields: { title },
        values: { title: own },
        locale: 'en',
        source: source(values),
      },
    })

  it('is shown with its text and a takeover that is off while the field already equals it', async () => {
    const same = await mountWith('Hallo', { title: 'Hallo' })
    expect(same.get('.field-source__text').text()).toBe('Hallo')
    expect(same.get('.field-source button').attributes('disabled')).toBeDefined()
    const other = await mountWith('Hello', { title: 'Hallo' })
    expect(other.get('.field-source button').attributes('disabled')).toBeUndefined()
  })

  it('is shown as empty, without a takeover, when the primary language holds nothing in the field', async () => {
    const wrapper = await mountWith('Hello', {})
    expect(wrapper.find('.field-source__empty').exists()).toBe(true)
    expect(wrapper.find('.field-source button').exists()).toBe(false)
  })
})

describe('a required field that may stay empty until the entry is published', () => {
  const required = (type: string, rest: Record<string, unknown> = {}) =>
    boundaryCast<FieldDef>({ type, required: true, unique: false, label: 'Subject', ...rest }, 'json')
  const two = [
    { value: 'a', label: 'A' },
    { value: 'b', label: 'B' },
  ]

  it.each<[string, FieldDef, unknown, string[]]>([
    ['text', required('text'), '', ['input']],
    ['multiline text', required('text', { options: { multiline: true } }), '', ['textarea']],
    ['slug', required('slug'), '', ['input']],
    ['number', required('number'), null, ['input']],
    ['boolean', required('boolean'), null, []],
    ['json', required('json'), null, ['textarea']],
    ['choice', required('choice', { options: { choices: two } }), null, ['.ui-select__field']],
    ['choice as buttons', required('choice', { options: { choices: two, display: 'buttons' } }), null, []],
    ['multiple choice', required('choice', { options: { choices: two, multiple: true } }), [], []],
    [
      'sorted choices',
      required('choice', { options: { choices: two, multiple: true, sortable: true } }),
      [],
      ['.ui-select__field'],
    ],
    ['relation', required('relation', { relation: { collection: 'pages' } }), null, ['.ui-combobox__anchor']],
    ['external link', required('link', { options: { types: ['external'] } }), null, ['input']],
    ['internal link', required('link', { options: { types: ['internal'] } }), null, ['.ui-combobox__anchor']],
    ['media', required('media'), null, ['.field-media-zone']],
    ['time', required('time'), null, ['input']],
    ['timeZone', required('timeZone'), null, ['.ui-combobox__anchor']],
    ['date', required('datetime', { options: { precision: 'date' } }), null, ['.ui-datepicker__field']],
    ['datetime', required('datetime'), null, ['.ui-datepicker__field', '.ui-time__input']],
    [
      'range of days',
      required('dateRange', { options: { mode: 'date' } }),
      { from: null, to: null },
      ['.ui-datepicker__field', '.ui-datepicker__field'],
    ],
    [
      'range of times',
      required('dateRange', { options: { mode: 'time' } }),
      { from: null, to: null },
      ['.ui-time__input', '.ui-time__input'],
    ],
    [
      'range of moments',
      required('dateRange'),
      { from: null, to: null },
      ['.ui-datepicker__field', '.ui-time__input', '.ui-datepicker__field', '.ui-time__input'],
    ],
    ['richtext', required('richtext'), null, ['.ui-richtext']],
    ['repeater', required('repeater', { options: { fields: {} } }), [], ['.ui-repeater__empty']],
  ])(
    'says so on a %s field, as a warning and not as an error, in a frame wherever a refusal has one',
    async (_name, field, value, framed) => {
      const props = {
        fields: { subject: field },
        values: { subject: value },
        gaps: { subject: 'Required for publishing.' },
        locale: 'en',
      }
      const wrapper = await mountSuspended(Layout, { props })
      onTestFinished(() => wrapper.unmount())
      await vi.waitFor(() => expect(wrapper.find('.ui-field__warning, .ui-fieldset__warning').exists()).toBe(true))
      const warning = wrapper.get('.ui-field__warning, .ui-fieldset__warning')
      expect(warning.text()).toBe('Required for publishing.')
      expect(wrapper.find('[aria-invalid="true"]').exists()).toBe(false)
      const frames = () => wrapper.findAll('.is-warning, [data-warning]')
      const expected = framed.length ? wrapper.findAll([...new Set(framed)].join(', ')) : []
      expect(expected).toHaveLength(framed.length)
      expect(
        expected.every(
          (node) => node.classes().includes('is-warning') || node.attributes('data-warning') !== undefined,
        ),
      ).toBe(true)
      expect(
        wrapper.findAll('[aria-describedby]').some((node) =>
          node
            .attributes('aria-describedby')
            ?.split(' ')
            .includes(warning.attributes('id') ?? ''),
        ),
      ).toBe(true)
      await wrapper.setProps({ errors: { subject: 'This field is required.' } })
      expect(wrapper.text()).toContain('This field is required.')
      expect(wrapper.text()).not.toContain('Required for publishing.')
      expect(frames()).toEqual([])
    },
  )
})
