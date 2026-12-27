import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it, vi } from 'vitest'
import { computed, defineComponent, h, provide, reactive, ref } from 'vue'
import { boundaryCast } from '#kestrel/cast'
import type { SerializedField } from '#kestrel-admin/types/kestrel'
import { en } from '#kestrel-admin/i18n/en'
import { interpolate } from '#kestrel-admin/composables/useT'
import type { LimitPlace } from '../composables/useLimitPlaces'
import { editorFormContextKey, type EditorFormContext } from '../utils/editor-form-context'
import EditorRefusal from './EditorRefusal.vue'

vi.mock('../composables/useMissingReferences', async () => {
  const { ref: held } = await import('vue')
  return { useMissingReferences: () => held([]) }
})

describe('EditorRefusal', () => {
  it('offers the jump to the first marked block where the notice names no place', async () => {
    const wrapper = await mountSuspended(EditorRefusal, {
      props: { places: [], blocked: false, error: 'A block was refused.', jumps: true },
    })

    await wrapper.get('.editor__error-action').trigger('click')

    expect(wrapper.emitted('reveal')).toHaveLength(1)
  })

  it('lists a refused place once, also one the refusal only counts, and all of them where nothing is refused', async () => {
    const limits = ['name', 'role', 'code'].map((field) =>
      boundaryCast<LimitPlace>(
        {
          key: `/${field}`,
          where: field,
          message: 'Too long.',
          field,
          fieldLabel: field,
          way: [field],
          place: `/${field}`,
          pointer: `/${field}`,
          hiddenBy: [],
          kind: 'length',
          blocking: true,
        },
        'json',
      ),
    )
    const error = {
      message: 'Not saved.',
      lines: ['name: Too long.', 'and 1 more'],
      places: [{ label: 'name', pointer: '/name' }],
    }
    const wrapper = await mountSuspended(EditorRefusal, {
      props: { places: limits, blocked: true, error, marked: ['/name', '/role'], jumps: false },
    })
    const listed = () => wrapper.findAll('.editor__limits-places a').map((link) => link.text())
    expect(listed()).toEqual(['code'])
    await wrapper.setProps({ error: undefined })
    expect(listed()).toEqual(['name', 'role', 'code'])
  })

  it('leads from the link of a place that is not on screen to the next one that is', async () => {
    const places = ['First', 'Circle', 'Title'].map((label) => ({ label, pointer: `/${label.toLowerCase()}` }))
    const error = { message: 'Not saved.', lines: places.map(({ label }) => `${label}: Too long.`), places }
    const cell = (name: string) => h('div', { 'data-field-key': name }, [h('input', { id: name })])
    const Host = defineComponent({
      setup() {
        provide(
          editorFormContextKey,
          boundaryCast<EditorFormContext>(
            { blocksField: ref(''), fields: ref({}), renderable: ref({}), values: {}, canWrite: ref(false) },
            'host',
          ),
        )
        return () =>
          h('form', [
            h(EditorRefusal, { places: [], blocked: false, error, jumps: true }),
            cell('first'),
            cell('title'),
          ])
      },
    })
    const wrapper = await mountSuspended(Host, { attachTo: document.body })

    await wrapper
      .findAll('.editor__error-text a')
      .find((link) => link.text() === 'Circle')!
      .trigger('click')

    await vi.waitFor(() => expect(document.activeElement?.id).toBe('title'), 3000)
    wrapper.unmount()
  })

  it('links only to the places the form shows, and offers a way out of the others', async () => {
    const field = (label: string): SerializedField => ({
      type: 'media',
      single: true,
      required: false,
      unique: false,
      label,
    })
    const fields = { photo: field('Photo'), cover: field('Cover'), teaser: { ...field('Teaser'), single: undefined } }
    const wrong = (name: string, where: string): LimitPlace => ({
      key: `/${name}/type`,
      way: [name],
      where,
      message: 'Not an image.',
      field: name,
      fieldLabel: where,
      place: `/${name}`,
      pointer: `/${name}`,
      hiddenBy: [],
      kind: 'type',
      blocking: true,
      references: [
        {
          path: [name],
          field: fields.cover,
          target: 'media',
          id: 'plan',
          accept: ['image/*'],
          pointer: `/${name}`,
          carrier: name,
        },
      ],
    })
    const context = boundaryCast<EditorFormContext>(
      {
        fields: ref(fields),
        renderable: computed(() => ({ photo: fields.photo })),
        values: reactive({ photo: 'plan', cover: 'plan', teaser: ['plan', 'photo'] }),
        errors: reactive({}),
        baselineGeneration: ref(0),
        blocksField: computed(() => ''),
        canWrite: ref(true),
      },
      'host',
    )
    const wrapper = await mountSuspended(EditorRefusal, {
      props: {
        places: [wrong('photo', 'Photo'), wrong('cover', 'Cover'), wrong('teaser', 'Teaser')],
        blocked: true,
        jumps: false,
      },
      global: { provide: { [editorFormContextKey]: context } },
    })

    expect(wrapper.findAll('a.ui-place-link').map((link) => link.text())).toEqual(['Photo'])
    expect(wrapper.findAll('.editor__unshown-field').map((row) => row.text())).toEqual([
      'Cover: Not an image.',
      'Teaser: Not an image.',
    ])
    expect(wrapper.findAll('.editor__unshown button').map((button) => button.text())).toEqual([
      interpolate(en['editor.unshown.empty'], { field: 'Cover' }),
      interpolate(en['editor.unshown.remove.wrong_one'], { field: 'Teaser' }),
    ])
    wrapper.unmount()
  })

  it('names what stops a save above what a save removes', async () => {
    const stray = {
      path: ['body', 0, 'props', 'kicker'],
      pointer: '/body/0/props/kicker',
      holder: '/body/0',
      block: 'a',
      at: [],
      within: ['kicker'],
      name: 'kicker',
      value: 'New',
      kind: 'field',
    }
    const limit = boundaryCast<LimitPlace>(
      {
        key: '/title',
        where: 'Title',
        message: 'Too long.',
        field: 'title',
        fieldLabel: 'Title',
        way: ['title'],
        place: '/title',
        pointer: '/title',
        hiddenBy: [],
        kind: 'length',
        blocking: false,
      },
      'json',
    )
    const context = boundaryCast<EditorFormContext>(
      {
        fields: ref({}),
        renderable: ref({}),
        values: reactive({ body: [{ id: 'a', type: 'card', props: { kicker: 'New' } }] }),
        errors: reactive({}),
        baselineGeneration: ref(0),
        blocksField: computed(() => 'body'),
        canWrite: ref(true),
        strays: computed(() => [stray]),
      },
      'host',
    )
    const wrapper = await mountSuspended(EditorRefusal, {
      props: { places: [limit], blocked: false, jumps: false },
      global: { provide: { [editorFormContextKey]: context } },
    })

    expect(wrapper.findAll('.editor__limits-lead').map((lead) => lead.text())).toEqual([
      expect.stringContaining('breaks the rules of its field'),
      expect.stringContaining('no field for it any more'),
    ])
    wrapper.unmount()
  })
})
