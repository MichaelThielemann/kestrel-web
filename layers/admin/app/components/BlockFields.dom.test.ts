import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it, onTestFinished, vi } from 'vitest'
import { defineComponent, h, inject } from 'vue'
import type { SerializedBlock } from '#kestrel-admin/types/kestrel'
import { en } from '#kestrel-admin/i18n/en'
import type { BlockRow } from '../utils/block-tree'
import { blockImageSizesKey } from '../utils/media-crop'
import { boundaryCast } from '#kestrel/cast'
import { editorFormContextKey } from '../utils/editor-form-context'
import type { EditorFormContext } from '../utils/editor-form-context'
import BlockFields from './BlockFields.vue'

const block: BlockRow = { id: 'b1', type: 'hero', props: {} }

const fields: SerializedBlock['fields'] = {
  title: { type: 'text', required: false, unique: false },
  subtitle: { type: 'text', required: false, unique: false },
  body: { type: 'text', required: false, unique: false },
}

describe('BlockFields', () => {
  it('renders fields inside the rows the block\'s fieldLayout declares', async () => {
    const def: SerializedBlock = {
      name: 'hero',
      label: 'Hero',
      fields,
      fieldLayout: [
        { kind: 'row', fields: ['title', 'subtitle'], tracks: [1, 1] },
        { kind: 'row', fields: ['body'], tracks: [1] },
      ],
    }
    const wrapper = await mountSuspended(BlockFields, { props: { block, def, locale: 'en' } })

    const rows = wrapper.findAll('.ui-field-row')
    expect(rows).toHaveLength(2)
    expect(rows[0]!.findAll('.ui-field-cell')).toHaveLength(2)
    expect(rows[1]!.findAll('.ui-field-cell')).toHaveLength(1)
  })

  it('names a server problem inside a field without rows at the field itself, once', async () => {
    const def: SerializedBlock = { name: 'hero', label: 'Hero', fields: { period: { type: 'dateRange', required: true, unique: false } } }
    const errors = [{ field: 'period', path: ['from'], message: 'This field is required.' }, { field: 'period', path: ['to'], message: 'This field is required.' }]
    const wrapper = await mountSuspended(BlockFields, { props: { block, def, locale: 'en', errors } })

    expect(wrapper.findAll('.ui-field__error').map((error) => error.text())).toEqual(['This field is required.'])
  })

  it('titles a block without a label by its humanized type', async () => {
    const wrapper = await mountSuspended(BlockFields, { props: { block: { id: 'b2', type: 'call_to_action', props: {} }, def: undefined, locale: 'en' } })

    expect(wrapper.get('.block-fields__title').text()).toBe('Call to action')
  })

  it('offers no alias input unless the collection holds block aliases', async () => {
    const def: SerializedBlock = { name: 'hero', label: 'Hero', fields }
    const wrapper = await mountSuspended(BlockFields, { props: { block, def, locale: 'en' } })

    expect(wrapper.findAll('label').map((node) => node.text())).not.toContain(en['blocks.aliasLabel'])
  })

  it('offers the alias input and reports an edit when the collection holds block aliases', async () => {
    const def: SerializedBlock = { name: 'hero', label: 'Hero', fields }
    const wrapper = await mountSuspended(BlockFields, { props: { block: { ...block, alias: 'Teaser' }, def, locale: 'en', aliasable: true } })

    const label = wrapper.findAll('label').find((node) => node.text() === en['blocks.aliasLabel'])
    const input = wrapper.get<HTMLInputElement>(`#${label!.attributes('for')}`)
    expect(input.element.value).toBe('Teaser')
    await input.setValue('Intro')
    expect(wrapper.emitted('update-alias')).toEqual([['Intro']])
  })

  it('falls back to one field per row without a fieldLayout', async () => {
    const def: SerializedBlock = { name: 'hero', label: 'Hero', fields }
    const wrapper = await mountSuspended(BlockFields, { props: { block, def, locale: 'en' } })

    const rows = wrapper.findAll('.ui-field-row')
    expect(rows).toHaveLength(3)
    rows.forEach((row) => expect(row.findAll('.ui-field-cell')).toHaveLength(1))
  })

  it('hands its fields the names of the block\'s image sizes in the order the block declares them', async () => {
    const SizesProbe = defineComponent({
      setup() {
        const sizes = inject(blockImageSizesKey, null)
        return () => h('p', { 'data-test': 'block-sizes' }, sizes ? sizes.value.join(',') : 'none')
      },
    })
    const def: SerializedBlock = {
      name: 'hero',
      label: 'Hero',
      fields,
      imageSizes: [
        { name: 'hero-wide', width: 1152, height: 648, fit: 'cover', format: 'webp', quality: 82 },
        { name: 'hero-tall', width: 720, height: 960, fit: 'cover', format: 'webp', quality: 82 },
      ],
    }
    const wrapper = await mountSuspended(BlockFields, { props: { block, def, locale: 'en' }, global: { stubs: { KestrelFieldLayout: SizesProbe } } })

    expect(wrapper.get('[data-test="block-sizes"]').text()).toBe('hero-wide,hero-tall')
    await wrapper.setProps({ def: { name: 'hero', label: 'Hero', fields } })
    expect(wrapper.get('[data-test="block-sizes"]').text()).toBe('')
  })
})

describe('BlockFields and input a field cannot turn into a value', () => {
  it('lets a JSON prop report under the scope of its block', async () => {
    const markInvalid = vi.fn<EditorFormContext['markInvalid']>()
    const def: SerializedBlock = { name: 'hero', label: 'Hero', fields: { data: { type: 'json', required: false, unique: false } } }
    const wrapper = await mountSuspended(BlockFields, {
      props: { block: { id: 'b7', type: 'hero', props: { data: { a: 1 } } }, def, locale: 'en' },
      global: { provide: { [editorFormContextKey]: boundaryCast<EditorFormContext>({ markInvalid }, 'host') } },
    })
    await wrapper.get('textarea').setValue('{')
    expect(markInvalid).toHaveBeenLastCalledWith('blocks:b7', expect.any(Symbol), true, expect.any(String))
    wrapper.unmount()
  })
})

describe('BlockFields and the language of the edited content', () => {
  const def: SerializedBlock = {
    name: 'hero',
    label: 'Hero',
    fields: {
      title: { type: 'text', required: false, unique: false },
      teaser: { type: 'text', required: false, unique: false, options: { multiline: true } },
      body: { type: 'richtext', required: false, unique: false },
    },
  }
  const mountBlock = (localized?: boolean) =>
    mountSuspended(BlockFields, { props: { block: { ...block, props: { title: 'Hello', teaser: 'Hi', body: '<p>Hello</p>' } }, def, locale: 'en', ...(localized === undefined ? {} : { localized }) }, attachTo: document.body })

  it('puts the edited locale on the text and rich-text props of a block in a localized body', async () => {
    const wrapper = await mountBlock(true)
    await vi.waitFor(() => expect(wrapper.find('.ProseMirror').exists()).toBe(true))
    expect(wrapper.get('input').attributes('lang')).toBe('en')
    expect(wrapper.get('textarea').attributes('lang')).toBe('en')
    expect(wrapper.get('.ProseMirror').attributes('lang')).toBe('en')
    expect(wrapper.findAll('[lang]')).toHaveLength(3)
    wrapper.unmount()
  })

  it.each([false, undefined])('leaves the props of a block alone when its body is not localized: %s', async (localized) => {
    const wrapper = await mountBlock(localized)
    await vi.waitFor(() => expect(wrapper.find('.ProseMirror').exists()).toBe(true))
    expect(wrapper.find('[lang]').exists()).toBe(false)
    wrapper.unmount()
  })

  it('leaves the alias input alone', async () => {
    const wrapper = await mountSuspended(BlockFields, { props: { block, def, locale: 'en', localized: true, aliasable: true } })
    const label = wrapper.findAll('label').find((node) => node.text() === en['blocks.aliasLabel'])
    expect(wrapper.get(`#${label!.attributes('for')}`).attributes('lang')).toBeUndefined()
  })
})

describe('BlockFields visibility switch', () => {
  const def: SerializedBlock = { name: 'hero', label: 'Hero', fields }

  it('offers no switch for a visible block where blocks cannot be hidden', async () => {
    const wrapper = await mountSuspended(BlockFields, { props: { block, def, locale: 'en' } })
    expect(wrapper.find('[role="switch"]').exists()).toBe(false)
    expect(wrapper.text()).not.toContain(en['blocks.hiddenNote'])
  })

  it('shows a visible block switched on and hides it when switched off', async () => {
    const wrapper = await mountSuspended(BlockFields, { props: { block, def, locale: 'en', hideable: true } })
    const toggle = wrapper.get('[role="switch"]')
    expect(toggle.text()).toBe(en['blocks.showOnSite'])
    expect(toggle.attributes('aria-checked')).toBe('true')
    await toggle.trigger('click')
    expect(wrapper.emitted('update-hidden')).toEqual([[true]])
  })

  it('shows a hidden block switched off and shows it again when switched on', async () => {
    const wrapper = await mountSuspended(BlockFields, { props: { block: { ...block, hidden: true }, def, locale: 'en', hideable: true } })
    const toggle = wrapper.get('[role="switch"]')
    expect(toggle.attributes('aria-checked')).toBe('false')
    await toggle.trigger('click')
    expect(wrapper.emitted('update-hidden')).toEqual([[false]])
  })

  it('describes the switch with the note that hidden is not confidential', async () => {
    const wrapper = await mountSuspended(BlockFields, { props: { block, def, locale: 'en', hideable: true } })
    const describedby = wrapper.get('[role="switch"]').attributes('aria-describedby')
    expect(describedby).toBeTruthy()
    const note = wrapper.get(`[id="${describedby}"]`)
    expect(note.text()).toBe(en['blocks.hiddenNote'])
    expect(en['blocks.hiddenNote']).toMatch(/not mean confidential.*exports/)
    expect(wrapper.findAll('button').some((b) => b.attributes('aria-label') === 'Help for Show on the website')).toBe(true)
    expect(wrapper.get('[role="switch"]').attributes('aria-labelledby')).toBeTruthy()
  })

  it('offers the switch for a hidden block where blocks cannot be hidden, says it cannot be hidden again, and keeps focus in the pane once shown', async () => {
    const wrapper = await mountSuspended(BlockFields, { props: { block: { ...block, hidden: true }, def, locale: 'en' }, attachTo: document.body })
    onTestFinished(() => wrapper.unmount())
    const toggle = wrapper.get('[role="switch"]')
    expect(toggle.attributes('aria-checked')).toBe('false')
    const printed = wrapper.get(`[id="${toggle.attributes('aria-describedby')}"]`)
    expect(printed.text()).toBe(en['blocks.showOnlyNote'])
    expect(printed.classes()).not.toContain('block-fields__note--described')
    expect(wrapper.find('.ui-field-help').exists()).toBe(false)
    await toggle.trigger('click')
    expect(wrapper.emitted('update-hidden')).toEqual([[false]])
    await wrapper.setProps({ block })
    expect(wrapper.find('[role="switch"]').exists()).toBe(false)
    await vi.waitFor(() => expect(document.activeElement).toBe(wrapper.get('.block-fields__title').element))
  })

  it('keeps the switch disabled while the fields are', async () => {
    const wrapper = await mountSuspended(BlockFields, { props: { block, def, locale: 'en', hideable: true, disabled: true } })
    expect(wrapper.get('[role="switch"]').attributes('disabled')).toBeDefined()
  })
})
