import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it, onTestFinished, vi } from 'vitest'
import { defineComponent, h, inject, ref } from 'vue'
import type { SerializedBlock } from '#kestrel-admin/types/kestrel'
import { en } from '#kestrel-admin/i18n/en'
import type { BlockRow } from '../utils/block-tree'
import { blockImageSizesKey } from '../utils/media-crop'
import { boundaryCast } from '#kestrel/cast'
import { editorFormContextKey } from '../utils/editor-form-context'
import { viewOnlyKey } from '#kestrel-admin/composables/useViewOnly'
import type { EditorFormContext } from '../utils/editor-form-context'
import BlockFields from './BlockFields.vue'

const block: BlockRow = { id: 'b1', type: 'hero', props: {} }

const fields: SerializedBlock['fields'] = {
  title: { type: 'text', required: false, unique: false },
  subtitle: { type: 'text', required: false, unique: false },
  body: { type: 'text', required: false, unique: false },
}

describe('BlockFields', () => {
  it("renders fields inside the rows the block's fieldLayout declares", async () => {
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

  it('says of a block whose type is no longer offered that it is not, to whom may edit', async () => {
    const def: SerializedBlock = { name: 'hero', label: 'Hero', fields, offered: false }
    const note = (wrapper: { findAll: (selector: string) => { text: () => string }[] }) =>
      wrapper.findAll('.block-fields__note').map((node) => node.text())

    const wrapper = await mountSuspended(BlockFields, { props: { block, def, locale: 'en' } })
    expect(note(wrapper)).toEqual([en['blocks.notOfferedNote']])
    expect(wrapper.findAll('input')).toHaveLength(3)

    expect(
      note(await mountSuspended(BlockFields, { props: { block, def: { ...def, offered: undefined }, locale: 'en' } })),
    ).toEqual([])
    expect(
      note(
        await mountSuspended(BlockFields, {
          props: { block, def, locale: 'en' },
          global: { provide: { [viewOnlyKey]: ref(true) } },
        }),
      ),
    ).toEqual([])
  })

  it('names a server problem inside a field without rows at the field itself, once', async () => {
    const def: SerializedBlock = {
      name: 'hero',
      label: 'Hero',
      fields: { period: { type: 'dateRange', required: true, unique: false } },
    }
    const errors = [
      { field: 'period', path: ['from'], message: 'This field is required.' },
      { field: 'period', path: ['to'], message: 'This field is required.' },
    ]
    const wrapper = await mountSuspended(BlockFields, { props: { block, def, locale: 'en', errors } })

    expect(wrapper.findAll('.ui-field__error').map((error) => error.text())).toEqual(['This field is required.'])
  })

  it('titles a block without a label by its humanized type', async () => {
    const wrapper = await mountSuspended(BlockFields, {
      props: { block: { id: 'b2', type: 'call_to_action', props: {} }, def: undefined, locale: 'en' },
    })

    expect(wrapper.get('.block-fields__title').text()).toBe('Call to action')
  })

  it('offers no alias input unless the collection holds block aliases', async () => {
    const def: SerializedBlock = { name: 'hero', label: 'Hero', fields }
    const wrapper = await mountSuspended(BlockFields, { props: { block, def, locale: 'en' } })

    expect(wrapper.findAll('label').map((node) => node.text())).not.toContain(en['blocks.aliasLabel'])
  })

  it('offers the alias input and reports an edit when the collection holds block aliases', async () => {
    const def: SerializedBlock = { name: 'hero', label: 'Hero', fields }
    const wrapper = await mountSuspended(BlockFields, {
      props: { block: { ...block, alias: 'Teaser' }, def, locale: 'en', aliasable: true },
    })

    const input = wrapper.get<HTMLInputElement>('.block-alias input')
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

  it("hands its fields the names of the block's image sizes in the order the block declares them", async () => {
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
    const wrapper = await mountSuspended(BlockFields, {
      props: { block, def, locale: 'en' },
      global: { stubs: { KestrelFieldLayout: SizesProbe } },
    })

    expect(wrapper.get('[data-test="block-sizes"]').text()).toBe('hero-wide,hero-tall')
    await wrapper.setProps({ def: { name: 'hero', label: 'Hero', fields } })
    expect(wrapper.get('[data-test="block-sizes"]').text()).toBe('')
  })
})

describe('BlockFields and input a field cannot turn into a value', () => {
  it('lets a JSON prop report under the scope of its block', async () => {
    const markInvalid = vi.fn<EditorFormContext['markInvalid']>()
    const def: SerializedBlock = {
      name: 'hero',
      label: 'Hero',
      fields: { data: { type: 'json', required: false, unique: false } },
    }
    const wrapper = await mountSuspended(BlockFields, {
      props: { block: { id: 'b7', type: 'hero', props: { data: { a: 1 } } }, def, locale: 'en' },
      global: { provide: { [editorFormContextKey]: boundaryCast<EditorFormContext>({ markInvalid }, 'host') } },
    })
    await wrapper.get('textarea').setValue('{')
    expect(markInvalid).toHaveBeenLastCalledWith(
      'blocks:b7',
      expect.any(Symbol),
      true,
      expect.any(String),
      expect.any(String),
      expect.stringMatching(/^blocks:b7\//),
    )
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
    mountSuspended(BlockFields, {
      props: {
        block: { ...block, props: { title: 'Hello', teaser: 'Hi', body: '<p>Hello</p>' } },
        def,
        locale: 'en',
        ...(localized === undefined ? {} : { localized }),
      },
      attachTo: document.body,
    })

  it('puts the edited locale on the text and rich-text props of a block in a localized body', async () => {
    const wrapper = await mountBlock(true)
    await vi.waitFor(() => expect(wrapper.find('.ProseMirror').exists()).toBe(true))
    expect(wrapper.get('input').attributes('lang')).toBe('en')
    expect(wrapper.get('textarea').attributes('lang')).toBe('en')
    expect(wrapper.get('.ProseMirror').attributes('lang')).toBe('en')
    expect(wrapper.findAll('[lang]')).toHaveLength(3)
    wrapper.unmount()
  })

  it.each([false, undefined])(
    'leaves the props of a block alone when its body is not localized: %s',
    async (localized) => {
      const wrapper = await mountBlock(localized)
      await vi.waitFor(() => expect(wrapper.find('.ProseMirror').exists()).toBe(true))
      expect(wrapper.find('[lang]').exists()).toBe(false)
      wrapper.unmount()
    },
  )

  it('leaves the alias input alone', async () => {
    const wrapper = await mountSuspended(BlockFields, {
      props: { block, def, locale: 'en', localized: true, aliasable: true },
    })
    expect(wrapper.get('.block-alias input').attributes('lang')).toBeUndefined()
  })
})

describe('BlockFields visibility toggle', () => {
  const def: SerializedBlock = { name: 'hero', label: 'Hero', fields }
  const position = { canUp: true, canDown: true }
  const toggleIn = (wrapper: { find: (selector: string) => { exists: () => boolean } }) =>
    wrapper.find(`button[aria-label="${en['blocks.inspectorHide']}"]`)

  it('offers no toggle for a visible block where blocks cannot be hidden', async () => {
    const wrapper = await mountSuspended(BlockFields, { props: { block, def, locale: 'en', position } })
    expect(toggleIn(wrapper).exists()).toBe(false)
    expect(wrapper.text()).not.toContain(en['blocks.hiddenNote'])
  })

  it('shows a visible block as not pressed and hides it when pressed', async () => {
    const wrapper = await mountSuspended(BlockFields, { props: { block, def, locale: 'en', hideable: true, position } })
    const toggle = wrapper.get(`button[aria-label="${en['blocks.inspectorHide']}"]`)
    expect(toggle.attributes('aria-pressed')).toBe('false')
    expect(wrapper.find('.block-fields__hidden').exists()).toBe(false)
    await toggle.trigger('click')
    expect(wrapper.emitted('update-hidden')).toEqual([[true]])
  })

  it('shows a hidden block as pressed, names it Hidden in the head and shows it again when pressed', async () => {
    const wrapper = await mountSuspended(BlockFields, {
      props: { block: { ...block, hidden: true }, def, locale: 'en', hideable: true, position },
    })
    const toggle = wrapper.get(`button[aria-label="${en['blocks.inspectorHide']}"]`)
    expect(toggle.attributes('aria-pressed')).toBe('true')
    expect(wrapper.get('.block-fields__head .block-fields__hidden').text()).toBe(en['blocks.hiddenMarker'])
    await toggle.trigger('click')
    expect(wrapper.emitted('update-hidden')).toEqual([[false]])
  })

  it('describes the toggle with the note that hidden is not confidential, and puts the note behind a help button', async () => {
    const wrapper = await mountSuspended(BlockFields, { props: { block, def, locale: 'en', hideable: true, position } })
    const describedby = wrapper.get(`button[aria-label="${en['blocks.inspectorHide']}"]`).attributes('aria-describedby')
    expect(describedby).toBeTruthy()
    const note = wrapper.get(`[id="${describedby}"]`)
    expect(note.text()).toBe(en['blocks.hiddenNote'])
    expect(note.classes()).toContain('block-fields__note--described')
    expect(en['blocks.hiddenNote']).toMatch(/not mean confidential.*exports/)
    expect(
      wrapper.findAll('button').some((b) => b.attributes('aria-label') === `Help for ${en['blocks.inspectorHide']}`),
    ).toBe(true)
  })

  it('offers the toggle for a hidden block where blocks cannot be hidden, prints that it cannot be hidden again, and keeps focus in the pane once shown', async () => {
    const wrapper = await mountSuspended(BlockFields, {
      props: { block: { ...block, hidden: true }, def, locale: 'en', position },
      attachTo: document.body,
    })
    onTestFinished(() => wrapper.unmount())
    const toggle = wrapper.get(`button[aria-label="${en['blocks.inspectorHide']}"]`)
    expect(toggle.attributes('aria-pressed')).toBe('true')
    const printed = wrapper.get(`[id="${toggle.attributes('aria-describedby')}"]`)
    expect(printed.text()).toBe(en['blocks.showOnlyNote'])
    expect(printed.classes()).not.toContain('block-fields__note--described')
    expect(wrapper.find('.ui-field-help').exists()).toBe(false)
    await toggle.trigger('click')
    expect(wrapper.emitted('update-hidden')).toEqual([[false]])
    await wrapper.setProps({ block })
    expect(toggleIn(wrapper).exists()).toBe(false)
    await vi.waitFor(() => expect(document.activeElement).toBe(wrapper.get('.block-fields__title').element))
  })

  it('keeps the toggle disabled while the fields are', async () => {
    const wrapper = await mountSuspended(BlockFields, {
      props: { block, def, locale: 'en', hideable: true, disabled: true, position },
    })
    expect(wrapper.get(`button[aria-label="${en['blocks.inspectorHide']}"]`).attributes('disabled')).toBeDefined()
  })

  it('shows the visibility as text without a toggle to a reader who may not write', async () => {
    const wrapper = await mountSuspended(BlockFields, {
      props: { block: { ...block, hidden: true }, def, locale: 'en', hideable: true },
      global: { provide: { [viewOnlyKey]: ref(true) } },
    })
    expect(toggleIn(wrapper).exists()).toBe(false)
    expect(wrapper.get('.block-fields__hidden').text()).toBe(en['blocks.hiddenMarker'])
    expect(wrapper.get<HTMLInputElement>('input[readonly]').element.value).toBe(en['switch.off'])
  })
})

describe('BlockFields head and alias', () => {
  const def: SerializedBlock = { name: 'hero', label: 'Hero', fields, icon: 'image' }

  it('shows the icon of the block type in a tile beside its name', async () => {
    const wrapper = await mountSuspended(BlockFields, { props: { block, def, locale: 'en' } })
    expect(wrapper.get('.block-fields__tile svg').attributes('data-icon')).toBe('image')
    const plain = await mountSuspended(BlockFields, {
      props: { block, def: { ...def, icon: undefined }, locale: 'en' },
    })
    expect(plain.get('.block-fields__tile svg').attributes('data-icon')).toBe('layout-grid')
  })

  it('moves the block with the arrows every row of a list has', async () => {
    const wrapper = await mountSuspended(BlockFields, {
      props: { block, def, locale: 'en', position: { canUp: true, canDown: true } },
    })
    const icon = (name: string) => wrapper.get(`button[aria-label="${name}"] svg`).attributes('data-icon')
    expect([icon(en['blocks.inspectorUp']), icon(en['blocks.inspectorDown'])]).toEqual(['arrow-up', 'arrow-down'])
  })

  it('folds the alias away until it is opened, and shows the alias value on the closed row', async () => {
    const wrapper = await mountSuspended(BlockFields, {
      props: { block: { ...block, alias: 'Teaser' }, def, locale: 'en', aliasable: true },
    })
    const toggle = wrapper.get('.block-alias summary')
    expect(wrapper.get('details.block-alias').attributes('open')).toBeUndefined()
    expect(toggle.text()).toContain('Teaser')
    await toggle.trigger('click')
    await vi.waitFor(() => expect(toggle.text()).not.toContain('Teaser'))
    expect(wrapper.get('details.block-alias').attributes('open')).toBeDefined()
  })

  it('names the alias input by the toggle, so the closed section and the field read the same word once', async () => {
    const wrapper = await mountSuspended(BlockFields, { props: { block, def, locale: 'en', aliasable: true } })
    const toggle = wrapper.get('.block-alias summary')
    const input = wrapper.get('.block-alias input')
    expect(wrapper.find('.block-alias .ui-field__label').exists()).toBe(false)
    const label = wrapper.get(`#${input.attributes('aria-labelledby')}`)
    expect(toggle.text()).toContain(label.text())
  })

  it('opens the alias section by itself when the alias has an error', async () => {
    const wrapper = await mountSuspended(BlockFields, { props: { block, def, locale: 'en', aliasable: true } })
    expect(wrapper.get('.block-alias').attributes('open')).toBeUndefined()
    await wrapper.setProps({ errors: [{ message: 'Alias is too long.', alias: true }] })
    expect(wrapper.get('.block-alias').attributes('open')).toBeDefined()
    expect(wrapper.get('.block-alias').text()).toContain('Alias is too long.')
    expect(wrapper.find('.block-fields__alert').exists()).toBe(false)

    const own = await mountSuspended(BlockFields, {
      props: { block, def, locale: 'en', aliasable: true, errors: [{ field: 'alias', message: 'No block alias.' }] },
    })
    expect(own.get('.block-alias').attributes('open')).toBeUndefined()

    const started = await mountSuspended(BlockFields, {
      props: { block, def, locale: 'en', aliasable: true, errors: [{ message: 'Alias is too long.', alias: true }] },
    })
    expect(started.get('.block-alias').attributes('open')).toBeDefined()
  })

  it('offers the visibility toggle for a hideable or hidden block without a position, and not in view-only mode', async () => {
    const hideable = await mountSuspended(BlockFields, {
      props: { block, def, locale: 'en', hideable: true, position: { canUp: false, canDown: false } },
    })
    expect(hideable.find('.block-fields-toolbar [aria-pressed]').exists()).toBe(true)
    const plain = await mountSuspended(BlockFields, {
      props: { block, def, locale: 'en', position: { canUp: false, canDown: false } },
    })
    expect(plain.find('.block-fields-toolbar [aria-pressed]').exists()).toBe(false)
    const viewOnly = await mountSuspended(BlockFields, {
      props: { block, def, locale: 'en', hideable: true, position: { canUp: false, canDown: false } },
      global: { provide: { [viewOnlyKey as symbol]: ref(true) } },
    })
    expect(viewOnly.find('.block-fields-toolbar [aria-pressed]').exists()).toBe(false)
    expect(viewOnly.text()).toContain('Visible on website')
  })
})
