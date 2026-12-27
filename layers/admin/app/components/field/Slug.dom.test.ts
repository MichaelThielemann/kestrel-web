import { mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { computed, nextTick, reactive, ref } from 'vue'
import { afterEach, describe, expect, it } from 'vitest'
import type { FieldDef } from '#kestrel-admin/types/kestrel'
import type { AdminSchema, PathPreview } from '#kestrel-admin/types/api'
import { useSchema } from '../../composables/useSchema'
import { en } from '#kestrel-admin/i18n/en'
import { de } from '#kestrel-admin/i18n/de'
import { useAdminLang } from '../../composables/useAdminLang'
import { pathPreviewKey } from '../../composables/usePathPreview'
import { boundaryCast } from '#kestrel/cast'
import { editorFormContextKey, fieldScopeKey } from '../../utils/editor-form-context'
import { viewOnlyKey } from '../../composables/useViewOnly'
import type { EditorFormContext } from '../../utils/editor-form-context'
import FieldRenderer from './Renderer.vue'
import FieldSlug from './Slug.vue'

const field: FieldDef = { type: 'slug', label: 'Slug' }

describe('field/Slug reserved segments', () => {
  it('shows the reserved message for a value the server also refuses', async () => {
    const wrapper = await mountSuspended(FieldSlug, {
      props: { field, name: 'slug', locale: 'en', modelValue: 'media' },
    })
    expect(wrapper.get('.ui-field__error .ui-message-lines__message').text()).toBe(
      en['field.slug.reserved'].replace('{slug}', 'media'),
    )
  })

  it('shows no reserved message for an ordinary value', async () => {
    const wrapper = await mountSuspended(FieldSlug, {
      props: { field, name: 'slug', locale: 'en', modelValue: 'about-us' },
    })
    expect(wrapper.find('.ui-field__error').exists()).toBe(false)
  })

  it('falls back to the passed-in error when the value is not reserved', async () => {
    const wrapper = await mountSuspended(FieldSlug, {
      props: { field, name: 'slug', locale: 'en', modelValue: 'about-us', error: 'already taken' },
    })
    expect(wrapper.get('.ui-field__error').text()).toBe('already taken')
  })

  it('prefers the reserved message over a passed-in error', async () => {
    const wrapper = await mountSuspended(FieldSlug, {
      props: { field, name: 'slug', locale: 'en', modelValue: 'admin', error: 'already taken' },
    })
    expect(wrapper.get('.ui-field__error .ui-message-lines__message').text()).toBe(
      en['field.slug.reserved'].replace('{slug}', 'admin'),
    )
  })
})

describe('field/Slug hint', () => {
  const startPage = boundaryCast<EditorFormContext>(
    { values: {}, errorReasons: {}, following: {}, fields: ref({}), startPage: ref({ field: 'slug', slug: 'home' }) },
    'json',
  )

  it('explains no start page for a collection without one', async () => {
    const wrapper = await mountSuspended(FieldSlug, { props: { field, name: 'slug', locale: 'en', modelValue: null } })
    expect(wrapper.find('.ui-field__hint').exists()).toBe(false)
    expect(wrapper.get('input').attributes('placeholder')).toBeUndefined()
  })

  it('explains no start page below a parent page', async () => {
    const context = boundaryCast<EditorFormContext>({ ...startPage, values: { parent: 'p9' } }, 'json')
    const wrapper = await mountSuspended(FieldSlug, {
      props: { field, name: 'slug', locale: 'en', modelValue: null },
      global: { provide: { [editorFormContextKey as symbol]: context } },
    })
    expect(wrapper.find('.ui-field__hint').exists()).toBe(false)
  })

  it('puts the hint of the project in front of the built-in explanation', async () => {
    const wrapper = await mountSuspended(FieldSlug, {
      global: { provide: { [editorFormContextKey as symbol]: startPage } },
      props: { field, name: 'slug', locale: 'en', modelValue: null, hint: 'Short and lower case.' },
    })
    const hint = wrapper.get('.ui-field__hint')
    expect(hint.text()).toBe(`Short and lower case. ${en['pageSettings.slugHomeHint']}`)
    expect(wrapper.get('input').attributes('aria-describedby')).toContain(hint.attributes('id'))
  })

  it('shows the hint of the project alone once the built-in explanation has nothing to add', async () => {
    const wrapper = await mountSuspended(FieldSlug, {
      props: { field, name: 'slug', locale: 'en', modelValue: 'about-us', hint: 'Short and lower case.' },
    })
    expect(wrapper.get('.ui-field__hint').text()).toBe('Short and lower case.')
  })
})

describe('field/Slug language codes', () => {
  const unregisterAll: (() => void)[] = []
  afterEach(() => {
    unregisterAll.splice(0).forEach((unregister) => unregister())
    useSchema().clear()
  })

  async function schemaWithLocales(all: string[]) {
    const schema: AdminSchema = {
      locales: { all, primary: all[0] ?? 'de', prefixPrimary: false },
      collections: [],
      features: [],
      capabilities: {},
    }
    unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => schema }))
    await useSchema().load()
  }

  it('names a slug that is a content language code while it is typed', async () => {
    await schemaWithLocales(['de', 'en'])
    const wrapper = await mountSuspended(FieldSlug, {
      props: { field, name: 'slug', locale: 'de', modelValue: 'en' },
    })
    expect(wrapper.get('.ui-field__error .ui-message-lines__message').text()).toBe(
      en['field.slug.locale'].replace('{slug}', 'en'),
    )
  })

  it('replaces the server text of a rejected language-code slug', async () => {
    await schemaWithLocales(['de', 'en'])
    const wrapper = await mountSuspended(FieldSlug, {
      props: {
        field,
        name: 'slug',
        locale: 'de',
        modelValue: 'en',
        error: '"en" is a locale code and cannot start a path',
      },
    })
    expect(wrapper.get('.ui-field__error .ui-message-lines__message').text()).toBe(
      en['field.slug.locale'].replace('{slug}', 'en'),
    )
  })

  it('accepts a slug that only starts with a language code', async () => {
    await schemaWithLocales(['de', 'en'])
    const wrapper = await mountSuspended(FieldSlug, {
      props: { field, name: 'slug', locale: 'de', modelValue: 'english-team' },
    })
    expect(wrapper.find('.ui-field__error').exists()).toBe(false)
  })
})

function previewing(
  preview: Partial<PathPreview>,
  unreachable: string | null = null,
  covering: { from: string; to: string } | null = null,
) {
  const full: PathPreview = {
    path: '',
    reachable: true,
    reason: null,
    conflict: null,
    shadows: [],
    exposesParentSlug: null,
    ...preview,
  }
  return {
    global: {
      provide: {
        [pathPreviewKey]: { preview: ref(full), unreachable: computed(() => unreachable), covering: ref(covering) },
      },
    },
  }
}

describe('field/Slug full path preview', () => {
  it('shows the parent path in front of the slug', async () => {
    const wrapper = await mountSuspended(FieldSlug, {
      props: { field, name: 'slug', locale: 'de', modelValue: 'team' },
      ...previewing({ path: '/ueber-uns/team' }),
    })
    expect(wrapper.get('.field-slug__prefix').text()).toBe('/ueber-uns/')
  })

  it('clips a long parent path at its start, keeping the segment next to the page, with an ellipsis that offers the whole path as a tooltip, not as a native title', async () => {
    const wrapper = await mountSuspended(FieldSlug, {
      props: { field, name: 'slug', locale: 'de', modelValue: 'team' },
      ...previewing({ path: '/ueber-uns/geschichte-und-menschen/team' }),
    })
    const prefix = wrapper.get('.field-slug__prefix')
    expect(prefix.classes()).toContain('ui-clipped')
    expect(prefix.text()).toBe('/ueber-uns/geschichte-und-menschen/')
    expect(prefix.get('span[dir="ltr"]').text()).toBe('/ueber-uns/geschichte-und-menschen/')
    expect(prefix.attributes('title')).toBeUndefined()
  })

  const unregisterAll: (() => void)[] = []
  afterEach(() => {
    unregisterAll.splice(0).forEach((unregister) => unregister())
    useSchema().clear()
  })

  async function schemaWithLocales(all: string[]) {
    const schema: AdminSchema = {
      locales: { all, primary: all[0] ?? 'de', prefixPrimary: false },
      collections: [],
      features: [],
      capabilities: {},
    }
    unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => schema }))
    await useSchema().load()
  }

  async function schemaWithPages(readable: boolean) {
    const schema: AdminSchema = {
      locales: { all: ['de'], primary: 'de', prefixPrimary: false },
      collections: [
        {
          name: 'pages',
          mode: 'multi',
          translatable: true,
          routed: true,
          published: true,
          hasSlug: true,
          seo: false,
          status: false,
          layoutField: false,
          blocks: { enabled: false },
          editor: 'fields',
          nav: true,
          placement: 'rail',
          fields: {},
          capabilities: readable ? { readAny: { method: 'GET', path: '/admin/pages/:id' } } : {},
        },
      ],
      features: [],
      capabilities: {},
    }
    unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => schema }))
    await useSchema().load()
  }

  it('names only the path when the caller cannot read the page that holds it', async () => {
    await schemaWithPages(false)
    const wrapper = await mountSuspended(FieldSlug, {
      props: { field, name: 'slug', locale: 'de', modelValue: 'team' },
      ...previewing({
        path: '/team',
        reachable: false,
        reason: 'taken',
        conflict: { path: '/team', locale: 'de', type: 'pages', id: 'p2', label: 'Our team' },
      }),
    })
    expect(wrapper.get('.ui-field__error').text()).toBe('This address is taken: /team (DE).Fix: Enter another address.')
  })

  it('names the page that already holds the path under the field', async () => {
    await schemaWithPages(true)
    const wrapper = await mountSuspended(FieldSlug, {
      props: { field, name: 'slug', locale: 'de', modelValue: 'team' },
      ...previewing({
        path: '/team',
        reachable: false,
        reason: 'taken',
        conflict: { path: '/team', locale: 'de', type: 'pages', id: 'p2', label: 'Our team' },
      }),
    })
    expect(wrapper.get('.ui-field__error').text()).toBe(
      'This address is taken: /team (DE) belongs to "Our team".Fix: Enter another address.',
    )
  })

  it('warns that the address shows the slug of an unpublished parent', async () => {
    const wrapper = await mountSuspended(FieldSlug, {
      props: { field, name: 'slug', locale: 'de', modelValue: 'team' },
      ...previewing({ path: '/ueber-uns/team', exposesParentSlug: { type: 'pages', id: 'p1', label: 'About us' } }),
    })
    const notes = wrapper.get('.field-slug__notes')
    expect(notes.text()).toBe('This address includes the part of "About us", which is not published in this language.')
    expect(notes.get('li > .ui-note-line--toned.ui-note-line--sm').attributes('data-tone')).toBe('warning')
    expect(wrapper.get('input').attributes('aria-describedby')).toContain(notes.attributes('id'))
  })

  it('names a parent with a rich text title by its words', async () => {
    const wrapper = await mountSuspended(FieldSlug, {
      props: { field, name: 'slug', locale: 'de', modelValue: 'team' },
      ...previewing({
        path: '/ueber-uns/team',
        exposesParentSlug: { type: 'pages', id: 'p1', label: '<h1>About <em>us</em></h1>' },
      }),
    })
    expect(wrapper.get('.field-slug__notes').text()).toBe(
      'This address includes the part of "About us", which is not published in this language.',
    )
  })

  it('names in the admin language why a live page would not be reachable', async () => {
    const reason = 'refused'
    const wrapper = await mountSuspended(FieldSlug, {
      props: { field, name: 'slug', locale: 'de', modelValue: 'team' },
      ...previewing({ path: '', reachable: false, reason, reasonDetail: { code: 'parentWithoutSlug' } }, reason),
    })
    expect(wrapper.get('.field-slug__notes').text()).toBe(
      en['field.slug.unreachable'].replace('{reason}', en['field.slug.reason.parentWithoutSlug']),
    )
  })

  it('tells a page above that is not stored from one without a slug', async () => {
    const reason = 'refused'
    const wrapper = await mountSuspended(FieldSlug, {
      props: { field, name: 'slug', locale: 'de', modelValue: 'team' },
      ...previewing({ path: '', reachable: false, reason, reasonDetail: { code: 'parentMissing' } }, reason),
    })
    expect(wrapper.get('.field-slug__notes').text()).toBe(
      en['field.slug.unreachable'].replace('{reason}', en['field.slug.reason.parentMissing']),
    )
  })

  function parentForm(errors: Record<string, string>, errorReasons: Record<string, string>) {
    return boundaryCast<EditorFormContext>(
      {
        values: reactive({}),
        following: reactive({}),
        errors: reactive(errors),
        errorReasons: reactive(errorReasons),
        fields: ref({}),
      },
      'host',
    )
  }

  function withParentError(form: EditorFormContext) {
    const reason = 'refused'
    return mountSuspended(FieldSlug, {
      props: { field, name: 'slug', locale: 'de', modelValue: 'team' },
      global: {
        provide: {
          ...previewing({ path: '', reachable: false, reason, reasonDetail: { code: 'parentWithoutSlug' } }, reason)
            .global.provide,
          [editorFormContextKey]: form,
        },
      },
    })
  }

  it('leaves the problem of the page above to the parent field once that field shows it from a code', async () => {
    for (const code of ['parentWithoutSlug', 'parentMissing']) {
      const wrapper = await withParentError(parentForm({ parent: 'any wording' }, { parent: code }))
      expect(wrapper.find('.field-slug__notes').exists()).toBe(false)
    }
  })

  it('keeps the note about the page above while the parent field shows only the general sentence', async () => {
    const wrapper = await withParentError(parentForm({ parent: en['field.parent.reason.unknown'] }, {}))
    expect(wrapper.get('.field-slug__notes').text()).toBe(
      en['field.slug.unreachable'].replace('{reason}', en['field.slug.reason.parentWithoutSlug']),
    )
  })

  it('keeps leaving the problem to the parent field when the admin language changes', async () => {
    const lang = useAdminLang()
    lang.value = 'de'
    const wrapper = await withParentError(
      parentForm({ parent: de['field.slug.reason.parentMissing'] }, { parent: 'parentMissing' }),
    )
    expect(wrapper.find('.field-slug__notes').exists()).toBe(false)
    lang.value = 'en'
    await nextTick()
    expect(wrapper.find('.field-slug__notes').exists()).toBe(false)
  })

  it('translates the reason of a path whose first segment is a language code', async () => {
    await schemaWithLocales(['de', 'en'])
    const reason = 'refused'
    const wrapper = await mountSuspended(FieldSlug, {
      props: { field, name: 'slug', locale: 'de', modelValue: 'en/foo' },
      ...previewing(
        { path: '/en/foo', reachable: false, reason, reasonDetail: { code: 'locale', segment: 'en' } },
        reason,
      ),
    })
    expect(wrapper.find('.ui-field__error').exists()).toBe(false)
    expect(wrapper.get('.field-slug__notes').text()).toBe(
      en['field.slug.unreachable'].replace('{reason}', en['field.slug.reason.locale'].replace('{slug}', 'en')),
    )
  })

  it('shows only the field hint for a language-code slug the server also names', async () => {
    await schemaWithLocales(['de', 'en'])
    const reason = '"en" is a locale code and cannot start a path'
    const wrapper = await mountSuspended(FieldSlug, {
      props: { field, name: 'slug', locale: 'de', modelValue: 'en' },
      ...previewing({ path: '/en', reachable: false, reason }, reason),
    })
    expect(wrapper.get('.ui-field__error .ui-message-lines__message').text()).toBe(
      en['field.slug.locale'].replace('{slug}', 'en'),
    )
    expect(wrapper.find('.field-slug__notes').exists()).toBe(false)
  })

  it('shows only the field hint for a reserved slug the server also names', async () => {
    const reason = 'the path /admin lies under the reserved path /admin'
    const wrapper = await mountSuspended(FieldSlug, {
      props: { field, name: 'slug', locale: 'de', modelValue: 'admin' },
      ...previewing({ path: '/admin', reachable: false, reason }, reason),
    })
    expect(wrapper.get('.ui-field__error .ui-message-lines__message').text()).toBe(
      en['field.slug.reserved'].replace('{slug}', 'admin'),
    )
    expect(wrapper.find('.field-slug__notes').exists()).toBe(false)
  })
})

describe('field/Slug following its source field', () => {
  const sourced = boundaryCast<FieldDef>({ type: 'slug', label: 'Address', options: { from: 'title' } }, 'json')

  function editing(following: boolean): EditorFormContext {
    return boundaryCast<EditorFormContext>(
      {
        values: reactive({ title: 'Startseite' }),
        following: reactive({ slug: following }),
        fields: ref({ title: { type: 'text', required: true, unique: false, label: 'Titel' } }),
      },
      'host',
    )
  }

  function mountRendered(following: boolean) {
    return mountSuspended(FieldRenderer, {
      props: { field: sourced, name: 'slug', locale: 'en', modelValue: 'startseite' },
      attachTo: document.body,
      global: { provide: { [editorFormContextKey]: editing(following) } },
    })
  }

  it('marks the value as derived and selects it on focus while the slug follows the title', async () => {
    const wrapper = await mountRendered(true)
    const input = wrapper.get('input')
    expect(input.classes()).toContain('field-slug__input--auto')
    await input.trigger('focus')
    const element = input.element as HTMLInputElement
    expect(element.selectionStart).toBe(0)
    expect(element.selectionEnd).toBe(element.value.length)
    wrapper.unmount()
  })

  it('says in text and through aria-describedby that the slug follows its source field', async () => {
    const wrapper = await mountRendered(true)
    const hint = wrapper.get('.ui-field__hint')
    expect(hint.text()).toBe(en['field.slug.following'].replace('{field}', 'Titel'))
    expect(wrapper.get('input').attributes('aria-describedby')).toContain(hint.attributes('id'))
    wrapper.unmount()
  })

  it('shows no such hint once the slug no longer follows', async () => {
    const wrapper = await mountRendered(false)
    expect(wrapper.find('.ui-field__hint').exists()).toBe(false)
    wrapper.unmount()
  })

  it('neither marks nor selects a slug that no longer follows the title', async () => {
    const wrapper = await mountRendered(false)
    const input = wrapper.get('input')
    expect(input.classes()).not.toContain('field-slug__input--auto')
    const element = input.element as HTMLInputElement
    element.setSelectionRange(3, 3)
    await input.trigger('focus')
    expect(element.selectionStart).toBe(3)
    expect(element.selectionEnd).toBe(3)
    wrapper.unmount()
  })
})

describe('field/Slug language of the edited content', () => {
  const sourced = (localized: boolean | undefined) =>
    boundaryCast<FieldDef>(
      { type: 'slug', label: 'Address', ...(localized === undefined ? {} : { localized }) },
      'json',
    )
  const editing = boundaryCast<EditorFormContext>(
    { values: reactive({}), following: reactive({}), fields: ref({}) },
    'host',
  )

  function mountRendered(localized: boolean | undefined) {
    return mountSuspended(FieldRenderer, {
      props: { field: sourced(localized), name: 'slug', locale: 'en', modelValue: 'about-us' },
      global: { provide: { [editorFormContextKey]: editing } },
    })
  }

  it('puts the edited locale on the input of a localized slug, not on its label or path prefix', async () => {
    const wrapper = await mountRendered(true)
    expect(wrapper.get('input').attributes('lang')).toBe('en')
    expect(wrapper.get('label').attributes('lang')).toBeUndefined()
    expect(wrapper.get('.field-slug__prefix').attributes('lang')).toBeUndefined()
    expect(wrapper.findAll('[lang]')).toHaveLength(1)
    wrapper.unmount()
  })

  it.each([false, undefined])('leaves the input of a slug without localized content alone: %s', async (localized) => {
    const wrapper = await mountRendered(localized)
    expect(wrapper.get('input').attributes('lang')).toBeUndefined()
    wrapper.unmount()
  })
})

describe('field/Slug redirect rule note', () => {
  it('names the covering rule, links to the redirects and is described by the input', async () => {
    const wrapper = await mountSuspended(FieldSlug, {
      props: { field, name: 'slug', locale: 'de', modelValue: 'team' },
      ...previewing({ path: '/team' }, null, { from: '/team', to: '/crew' }),
    })
    const note = wrapper.get('.redirect-note')
    expect(note.text()).toContain('“/team” to “/crew”')
    expect(note.get('a').attributes('href')).toBe('/admin/system?tab=redirects')
    expect(wrapper.get('input').attributes('aria-describedby')).toContain(note.attributes('id'))
  })

  it('shows no note when no rule covers the path', async () => {
    const wrapper = await mountSuspended(FieldSlug, {
      props: { field, name: 'slug', locale: 'de', modelValue: 'team' },
      ...previewing({ path: '/team' }),
    })
    expect(wrapper.find('.redirect-note').exists()).toBe(false)
  })
})

describe('field/Slug length', () => {
  const tooLong = `${'a'.repeat(250)}-bbbbbbbbb`
  const message = en['validation.addressTooLong'].replace('{max}', '255')

  function sends(written: boolean, viewOnly = false) {
    const form = boundaryCast<EditorFormContext>(
      {
        values: reactive({}),
        following: reactive({}),
        fields: ref({}),
        writtenKeys: ref(written ? ['slug'] : []),
        canWrite: ref(!viewOnly),
      },
      'host',
    )
    return { global: { provide: { [editorFormContextKey]: form } } }
  }

  it('refuses a longer typed address at the field with the bound and the fix, and keeps what was typed', async () => {
    const wrapper = await mountSuspended(FieldSlug, {
      props: { field, name: 'slug', locale: 'en', modelValue: tooLong },
      ...sends(true),
    })

    expect(wrapper.get('.ui-field__error .ui-message-lines__message').text()).toBe(message)
    expect(wrapper.get('.ui-field__error .fix-line').text()).toBe(
      `${en['fix.label']}: ${en['validation.addressTooLong.fix']}`,
    )
    expect(wrapper.get('input').element.value).toBe(tooLong)
    expect(wrapper.get('input').attributes('aria-invalid')).toBe('true')
    const described = wrapper.get('input').attributes('aria-describedby') ?? ''
    expect(described.split(' ')).toContain(wrapper.get('.ui-field__error').attributes('id'))
    expect(wrapper.get('.ui-field__counter').classes()).toContain('ui-field__counter--warning')
  })

  it('says the same text for every longer length, so it is announced once', async () => {
    const wrapper = await mountSuspended(FieldSlug, {
      props: { field, name: 'slug', locale: 'en', modelValue: tooLong, error: message },
    })
    await wrapper.setProps({ modelValue: `${tooLong}b` })

    expect(wrapper.get('.ui-field__error .ui-message-lines__message').text()).toBe(message)
  })

  it('only warns about an address the next write does not send, also where the form reports it', async () => {
    const wrapper = await mountSuspended(FieldSlug, {
      props: { field, name: 'slug', locale: 'en', modelValue: tooLong, error: message },
      ...sends(false),
    })

    expect(wrapper.find('.ui-field__error').exists()).toBe(false)
    expect(wrapper.get('.ui-field__warning .ui-message-lines__message').text()).toBe(
      en['validation.addressTooLong.stored'].replace('{max}', '255'),
    )
    expect(wrapper.get('.ui-field__warning .fix-line').text()).toBe(
      `${en['fix.label']}: ${en['validation.addressTooLong.fix']}`,
    )
    expect(wrapper.get('input').attributes('aria-invalid')).toBeUndefined()
    const described = wrapper.get('input').attributes('aria-describedby') ?? ''
    expect(described.split(' ')).toContain(wrapper.get('.ui-field__warning').attributes('id'))
  })

  it('is an error for an unchanged address the write sends along', async () => {
    const wrapper = await mountSuspended(FieldSlug, {
      props: { field, name: 'slug', locale: 'en', modelValue: tooLong },
      ...sends(true),
    })

    expect(wrapper.get('.ui-field__error .ui-message-lines__message').text()).toBe(message)
  })

  it('does not bound a slug field inside a block or a row', async () => {
    const wrapper = await mountSuspended(FieldSlug, {
      props: { field, name: 'slug', locale: 'en', modelValue: tooLong },
      global: { provide: { [fieldScopeKey]: 'blocks' } },
    })

    expect(wrapper.find('.ui-field__error').exists()).toBe(false)
    expect(wrapper.find('.ui-field__counter').exists()).toBe(false)
  })

  it('counts the characters against the bound', async () => {
    const wrapper = await mountSuspended(FieldSlug, {
      props: { field, name: 'slug', locale: 'en', modelValue: 'about' },
    })

    expect(wrapper.get('.ui-field__counter').text()).toBe('5 / 255')
    expect(wrapper.get('.ui-field__counter').classes()).not.toContain('ui-field__counter--warning')
    expect(wrapper.find('.ui-field__error').exists()).toBe(false)
    expect(wrapper.find('.fix-line').exists()).toBe(false)
  })

  it('says nothing about the bound to a reader who cannot change the address', async () => {
    const wrapper = await mountSuspended(FieldSlug, {
      props: { field, name: 'slug', locale: 'en', modelValue: tooLong },
      global: { provide: { [viewOnlyKey]: ref(true) } },
    })

    expect(wrapper.find('.ui-field__error').exists()).toBe(false)
    expect(wrapper.find('.ui-field__warning').exists()).toBe(false)
    expect(wrapper.find('.ui-field__counter').exists()).toBe(false)
  })

  it.each([['reserved', 'media', 'field.slug.reserved.fix']] as const)(
    'gives the step for a %s address apart from its sentence',
    async (_name, slug, key) => {
      const wrapper = await mountSuspended(FieldSlug, {
        props: { field, name: 'slug', locale: 'en', modelValue: slug },
      })

      expect(wrapper.get('.fix-line').text()).toBe(`${en['fix.label']}: ${en[key]}`)
    },
  )
})
