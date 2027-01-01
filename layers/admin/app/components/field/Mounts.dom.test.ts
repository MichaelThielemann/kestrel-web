import { mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { setResponseStatus, type H3Event } from 'h3'
import { h, provide, ref } from 'vue'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { boundaryCast } from '#kestrel/cast'
import type { AdminSchema } from '#kestrel-admin/types/api'
import type { FieldDef } from '#kestrel-admin/types/kestrel'
import { useSchema } from '../../composables/useSchema'
import { en } from '#kestrel-admin/i18n/en'
import { viewOnlyKey } from '../../composables/useViewOnly'
import { chooseOption, selectOptionLabels } from '../../utils/__fixtures__/select'
import FieldMounts from './Mounts.vue'

const field = boundaryCast<FieldDef>(
  { type: 'mounts', label: 'Collection addresses', options: { collections: ['blog'] } },
  'json',
)

function collection(name: string, plural: string) {
  return {
    name,
    mode: 'multi' as const,
    translatable: true,
    routed: true,
    published: true,
    hasSlug: true,
    seo: false,
    status: true,
    layoutField: false,
    blocks: { enabled: false },
    editor: 'fields',
    nav: true,
    placement: 'rail' as const,
    fields: {},
    label: { plural },
    capabilities: { listAll: { method: 'GET' as const, path: `/admin/${name}` } },
  }
}

const schema: AdminSchema = {
  locales: { all: ['de', 'en'], primary: 'de', prefixPrimary: false },
  collections: [collection('pages', 'Pages'), collection('blog', 'Blog')],
  features: [],
  capabilities: {},
  maxCascade: 1000,
}

describe('field/Mounts', () => {
  const unregisterAll: (() => void)[] = []

  afterEach(() => {
    unregisterAll.splice(0).forEach((unregister) => unregister())
    useSchema().clear()
  })

  async function mounted(value: Record<string, string | null> | null, entries = 12) {
    unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => schema }))
    unregisterAll.push(
      registerEndpoint('/api/admin/pages', {
        method: 'GET',
        handler: () => ({
          items: [
            { id: 'home', title: 'Startseite', createdAt: 0, updatedAt: 0, _paths: { de: '/', en: '/en' } },
            { id: 'p1', title: 'Journal', createdAt: 0, updatedAt: 0, _paths: { de: '/journal', en: '/en/journal' } },
          ],
          total: 2,
        }),
      }),
    )
    unregisterAll.push(
      registerEndpoint('/api/admin/blog', { method: 'GET', handler: () => ({ items: [], total: entries }) }),
    )
    await useSchema().load()
    const wrapper = await mountSuspended(FieldMounts, {
      props: { field, name: 'Collection addresses', locale: 'de', modelValue: value },
    })
    await vi.waitFor(() => expect(wrapper.find('[role="combobox"]').exists()).toBe(true))
    await vi.waitFor(() => expect(wrapper.find('.field-mounts__path').exists()).toBe(true))
    return wrapper
  }

  it('offers the top level and every page but the home page with its path, and shows an example address and how many addresses a change moves', async () => {
    const wrapper = await mounted({ blog: 'p1' })
    expect(await selectOptionLabels(wrapper.get('[role="combobox"]').element)).toEqual([
      'Top level (no page)',
      'Journal (/journal)',
    ])
    expect(wrapper.get('label').text()).toBe('Blog')
    expect(wrapper.get('.field-mounts__path').text()).toBe('Addresses like /journal/entry-title')
    await vi.waitFor(() => expect(wrapper.get('.ui-field__hint').text()).toBe('A change moves 24 addresses.'))
    expect(wrapper.text()).not.toContain('1000')
    expect(wrapper.find('.ui-field__warning').exists()).toBe(false)
    wrapper.unmount()
  })

  it('says that the assigned page is deleted, what follows and what to do, and still offers the other pages', async () => {
    const wrapper = await mounted({ blog: 'trashed' })
    await vi.waitFor(() => expect(wrapper.get('.ui-field__warning').text()).toContain(en['field.mounts.goneWarning']))
    expect(wrapper.get('.ui-field__warning').text()).toContain(en['field.mounts.goneWarning.fix'])
    expect(wrapper.get('[role="combobox"]').text()).toContain(en['field.mounts.gone'])
    expect(wrapper.get('.field-mounts__path').text()).toBe(en['field.mounts.noPath'])
    expect(wrapper.find('.ui-field__hint').exists()).toBe(false)
    await chooseOption(wrapper.get('[role="combobox"]').element, 'Journal (/journal)')
    expect(wrapper.emitted('update:modelValue')?.at(-1)).toEqual([{ blog: 'p1' }])
    wrapper.unmount()
  })

  it('marks each select with the error of the field and names it there', async () => {
    const wrapper = await mounted({ blog: 'p1' })
    expect(wrapper.get('[role="combobox"]').attributes('aria-invalid')).toBeUndefined()
    await wrapper.setProps({ error: 'Not a page.' })
    const select = wrapper.get('[role="combobox"]')
    expect(select.attributes('aria-invalid')).toBe('true')
    expect(
      (select.attributes('aria-describedby') ?? '')
        .split(' ')
        .map((id) => wrapper.find(`[id="${id}"]`).exists() && wrapper.get(`[id="${id}"]`).text()),
    ).toContain('Not a page.')
    wrapper.unmount()
  })

  it('puts the instruction under the legend, then the select, the example address and the count, in that order', async () => {
    const wrapper = await mounted({ blog: 'p1' })
    await vi.waitFor(() => expect(wrapper.find('.ui-field__hint').exists()).toBe(true))
    const order = ['.field-mounts__intro', '[role="combobox"]', '.field-mounts__path', '.ui-field__hint'].map(
      (selector) => wrapper.get(selector).element,
    )
    for (let i = 1; i < order.length; i++)
      expect(order[i - 1]!.compareDocumentPosition(order[i]!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(wrapper.get('.field-mounts__intro').text()).toBe(en['field.mounts.hint'])
    const described = wrapper.get('[role="combobox"]').attributes('aria-describedby')?.split(' ') ?? []
    expect(described).toEqual(
      expect.arrayContaining([
        wrapper.get('.field-mounts__intro').attributes('id'),
        wrapper.get('.field-mounts__path').attributes('id'),
        wrapper.get('.ui-field__hint').attributes('id'),
      ]),
    )
    wrapper.unmount()
  })

  it('warns of the save limit once a change would move nearly as many addresses as one save may', async () => {
    const wrapper = await mounted({ blog: 'p1' }, 450)
    await vi.waitFor(() => expect(wrapper.get('.ui-field__hint').text()).toBe('A change moves 900 addresses.'))
    expect(wrapper.get('.ui-field__warning').text()).toBe('One save may move at most 1000 addresses.')
    wrapper.unmount()
  })

  it('assigns a page, and the top level as null', async () => {
    const wrapper = await mounted(null)
    expect(wrapper.get('.field-mounts__path').text()).toBe('Addresses like /entry-title')
    await chooseOption(wrapper.get('[role="combobox"]').element, 'Journal (/journal)')
    expect(wrapper.emitted('update:modelValue')?.at(-1)).toEqual([{ blog: 'p1' }])
    await chooseOption(wrapper.get('[role="combobox"]').element, 'Top level (no page)')
    expect(wrapper.emitted('update:modelValue')?.at(-1)).toEqual([{ blog: null }])
    wrapper.unmount()
  })

  it('shows the assigned page as read-only text to a reader who may not write', async () => {
    unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => schema }))
    unregisterAll.push(
      registerEndpoint('/api/admin/pages', {
        method: 'GET',
        handler: () => ({
          items: [
            { id: 'p1', title: 'Journal', createdAt: 0, updatedAt: 0, _paths: { de: '/journal', en: '/en/journal' } },
          ],
          total: 1,
        }),
      }),
    )
    unregisterAll.push(registerEndpoint('/api/admin/blog', { method: 'GET', handler: () => ({ items: [], total: 0 }) }))
    await useSchema().load()
    const Host = {
      setup() {
        provide(viewOnlyKey, ref(true))
        return () => h(FieldMounts, { field, name: 'Collection addresses', locale: 'de', modelValue: { blog: 'p1' } })
      },
    }
    const wrapper = await mountSuspended(Host)
    await vi.waitFor(() => expect(wrapper.get('input').element.value).toBe('Journal (/journal)'))
    expect(wrapper.get('input').attributes('readonly')).toBeDefined()
    expect(wrapper.find('[role="combobox"]').exists()).toBe(false)
    expect(wrapper.text()).not.toContain(en['field.mounts.hint'])
    expect(wrapper.text()).not.toContain(en['field.mounts.movesAll'])
    wrapper.unmount()
  })

  async function unlisted(
    pages: (event: H3Event) => unknown,
    value: Record<string, string | null> | null = { blog: 'p1' },
    offered: AdminSchema = schema,
  ) {
    unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => offered }))
    unregisterAll.push(registerEndpoint('/api/admin/pages', { method: 'GET', handler: pages }))
    unregisterAll.push(
      registerEndpoint('/api/admin/blog', { method: 'GET', handler: () => ({ items: [], total: 12 }) }),
    )
    await useSchema().load()
    return mountSuspended(FieldMounts, {
      props: { field, name: 'Collection addresses', locale: 'de', modelValue: value },
      attachTo: document.body,
    })
  }

  const journal = {
    items: [{ id: 'p1', title: 'Journal', createdAt: 0, updatedAt: 0, _paths: { de: '/journal', en: '/en/journal' } }],
    total: 1,
  }

  const broken = (event: H3Event) => {
    setResponseStatus(event, 500)
    return { error: 'internal error', code: 'INTERNAL' }
  }

  const locked = (wrapper: Awaited<ReturnType<typeof unlisted>>) =>
    wrapper.get('[role="combobox"]').attributes('disabled') !== undefined

  it('locks the choice and names no address while the pages are loading', async () => {
    let answer: (list: typeof journal) => void = () => {}
    const wrapper = await unlisted(
      () =>
        new Promise<typeof journal>((resolve) => {
          answer = resolve
        }),
    )
    expect(locked(wrapper)).toBe(true)
    expect(wrapper.get('[role="combobox"]').text()).toBe(en['combobox.loading'])
    expect(wrapper.get('.ui-loading-text').text()).toBe(`${en['combobox.loading']} ${en['field.mounts.kept']}`)
    expect(wrapper.find('.field-mounts__path').exists()).toBe(false)

    await vi.waitFor(() => expect(answer).toBeDefined())
    await new Promise((resolve) => setTimeout(resolve, 50))
    answer(journal)
    await vi.waitFor(() => expect(locked(wrapper)).toBe(false))
    expect(wrapper.find('.ui-loading-text').exists()).toBe(false)
    expect(wrapper.get('.field-mounts__path').text()).toBe('Addresses like /journal/entry-title')
    wrapper.unmount()
  })

  it('says why the pages are missing and what to do, keeps the stored assignment and names no address', async () => {
    const wrapper = await unlisted(broken)
    await vi.waitFor(() => expect(wrapper.find('[role="alert"]').exists()).toBe(true))

    const alert = wrapper.get('[role="alert"]')
    expect(alert.text()).toContain(en['field.mounts.loadFailed'].replace(/\.$/, ''))
    expect(alert.get('.fix-line').text()).toContain(en['fix.label'])
    expect(alert.get('.fix-line').text()).toContain(en['field.mounts.kept'])
    expect(locked(wrapper)).toBe(true)
    expect(wrapper.get('[role="combobox"]').text()).toBe(en['combobox.not_loaded'])
    expect(wrapper.get('[role="combobox"]').attributes('aria-describedby')?.split(' ')).toContain(
      alert.attributes('id'),
    )
    expect(wrapper.find('.field-mounts__path').exists()).toBe(false)
    expect(wrapper.find('.ui-field__warning').exists()).toBe(false)
    expect(wrapper.find('.ui-field__hint').exists()).toBe(false)
    expect(wrapper.emitted('update:modelValue')).toBeUndefined()
    wrapper.unmount()
  })

  it('shows the top level as chosen where the stored assignment is none', async () => {
    const wrapper = await unlisted(broken, { blog: null })
    await vi.waitFor(() => expect(wrapper.find('[role="alert"]').exists()).toBe(true))
    expect(wrapper.get('[role="combobox"]').text()).toBe(en['field.mounts.topLevel'])
    expect(wrapper.find('.field-mounts__path').exists()).toBe(false)
    wrapper.unmount()
  })

  it('loads the pages again on request, frees the choice and moves the focus to it', async () => {
    let answers = false
    const wrapper = await unlisted((event) => (answers ? journal : broken(event)))
    await vi.waitFor(() => expect(wrapper.find('[role="alert"]').exists()).toBe(true))

    answers = true
    const retry = wrapper
      .findAll<HTMLButtonElement>('[role="alert"] button')
      .find((b) => b.text() === en['common.retry'])
    if (!retry) throw new Error('no retry button')
    retry.element.focus()
    await retry.trigger('click')

    await vi.waitFor(() => expect(wrapper.find('[role="alert"]').exists()).toBe(false))
    expect(locked(wrapper)).toBe(false)
    expect(wrapper.get('.field-mounts__path').text()).toBe('Addresses like /journal/entry-title')
    await vi.waitFor(() => expect(document.activeElement).toBe(wrapper.get('[role="combobox"]').element))
    expect(wrapper.get('.ui-live-status').text()).toBe(en['common.reloaded'])
    wrapper.unmount()
  })

  it('locks the choice for an account that may not list the pages, and says so', async () => {
    const offered: AdminSchema = {
      ...schema,
      collections: [{ ...collection('pages', 'Pages'), capabilities: {} }, collection('blog', 'Blog')],
    }
    const wrapper = await unlisted(broken, { blog: 'p1' }, offered)
    expect(wrapper.get('[role="alert"]').text()).toContain(en['field.mounts.noRight'])
    expect(wrapper.get('[role="alert"]').text()).toContain(en['field.mounts.noRight.fix'])
    expect(wrapper.find('[role="alert"] button').exists()).toBe(false)
    expect(wrapper.get('[role="alert"]').text()).toContain(en['field.mounts.kept'])
    expect(wrapper.get('[role="combobox"]').text()).toBe(en['field.mounts.notVisible'])
    expect(locked(wrapper)).toBe(true)
    expect(wrapper.find('.field-mounts__path').exists()).toBe(false)
    wrapper.unmount()
  })

  it('offers no retry for a refused page list and names the right as the remedy', async () => {
    const wrapper = await unlisted((event) => {
      setResponseStatus(event, 403)
      return { error: 'forbidden', code: 'FORBIDDEN' }
    })
    await vi.waitFor(() => expect(wrapper.find('[role="alert"]').exists()).toBe(true))
    const alert = wrapper.get('[role="alert"]')
    expect(alert.text()).toContain(en['list.forbidden.fix'])
    expect(alert.text()).toContain(en['field.mounts.kept'])
    expect(wrapper.find('[role="alert"] button').exists()).toBe(false)
    expect(wrapper.get('[role="combobox"]').text()).toBe(en['field.mounts.notVisible'])
    wrapper.unmount()
  })

  const withoutPages: AdminSchema = {
    ...schema,
    collections: [{ ...collection('pages', 'Pages'), capabilities: {} }, collection('blog', 'Blog')],
  }

  async function offer(offered: AdminSchema): Promise<void> {
    unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => offered }))
    useSchema().clear()
    await useSchema().load()
  }

  it('loads the pages once the right to list them is given while the field is open', async () => {
    const wrapper = await unlisted(() => journal, { blog: 'p1' }, withoutPages)
    expect(locked(wrapper)).toBe(true)

    await offer(schema)

    await vi.waitFor(() => expect(wrapper.find('.field-mounts__path').exists()).toBe(true))
    expect(locked(wrapper)).toBe(false)
    expect(wrapper.find('[role="alert"]').exists()).toBe(false)
    wrapper.unmount()
  })

  it('locks the choice once the right to list the pages is withdrawn while the field is open', async () => {
    const wrapper = await unlisted(() => journal)
    await vi.waitFor(() => expect(locked(wrapper)).toBe(false))

    await offer(withoutPages)

    await vi.waitFor(() => expect(wrapper.find('[role="alert"]').exists()).toBe(true))
    expect(locked(wrapper)).toBe(true)
    expect(wrapper.get('[role="combobox"]').text()).toBe(en['field.mounts.notVisible'])
    expect(wrapper.find('.field-mounts__path').exists()).toBe(false)
    expect(wrapper.find('.ui-field__warning').exists()).toBe(false)
    wrapper.unmount()
  })
})
