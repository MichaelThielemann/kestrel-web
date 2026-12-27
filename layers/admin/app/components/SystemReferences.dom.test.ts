import { mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { getRequestHeader, setResponseHeader, setResponseStatus } from 'h3'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { AdminReports, AdminSchema } from '#kestrel-admin/types/api'
import { en } from '#kestrel-admin/i18n/en'
import { de } from '#kestrel-admin/i18n/de'
import { useSchema } from '../composables/useSchema'
import SystemReferences from './SystemReferences.vue'

const schema: AdminSchema = {
  locales: { all: ['en'], primary: 'en', prefixPrimary: false },
  collections: [],
  features: [],
  capabilities: {
    brokenReferences: { method: 'GET', path: '/admin/references/broken' },
    brokenLinks: { method: 'GET', path: '/admin/links/broken' },
  },
}

const collection = (
  name: string,
  mode: 'multi' | 'single',
  placement: 'rail' | 'system',
): AdminSchema['collections'][number] => ({
  name,
  mode,
  translatable: mode === 'multi',
  routed: false,
  published: false,
  hasSlug: false,
  seo: false,
  status: false,
  layoutField: false,
  blocks: { enabled: false },
  editor: 'fields',
  nav: true,
  placement,
  fields: {},
  capabilities: {},
})

describe('SystemReferences', () => {
  const unregisterAll: (() => void)[] = []

  afterEach(() => {
    unregisterAll.splice(0).forEach((unregister) => unregister())
    useSchema().clear()
  })

  it('names the HTTP status and the error id of a report that failed to load', async () => {
    const sent: Record<string, string | undefined> = {}
    unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => schema }))
    unregisterAll.push(
      registerEndpoint('/api/admin/references/broken', {
        method: 'GET',
        handler: (event) => {
          sent.references = getRequestHeader(event, 'x-request-id')
          setResponseStatus(event, 500)
          setResponseHeader(event, 'x-kestrel-run-id', 'run-1')
          return { error: 'index unavailable', code: 'INTERNAL', retryable: false }
        },
      }),
    )
    unregisterAll.push(
      registerEndpoint('/api/admin/links/broken', {
        method: 'GET',
        handler: (event) => {
          sent.links = getRequestHeader(event, 'x-request-id')
          setResponseStatus(event, 502)
          setResponseHeader(event, 'content-type', 'text/html')
          return '<html>502 Bad Gateway</html>'
        },
      }),
    )
    await useSchema().load()

    const wrapper = await mountSuspended(SystemReferences)
    const text = wrapper.text()

    const id = (value: string | undefined) => en['error.idSegment'].replace('{id}', value ?? '')
    expect(text).toContain(
      `${en['refs.loadError']} ${en['reason.serverError']}${en['fix.label']}: ${en['reason.details.editor']}${id(sent.references)}`,
    )
    expect(text).toContain(`${en['references.links.loadError'].replace(/\.$/, '')}. ${en['error.unavailable']}`)
    expect(text).toContain(id(sent.links))
    wrapper.unmount()
  })

  it('names the cause and what to do about a report that could not be loaded', async () => {
    unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => schema }))
    unregisterAll.push(
      registerEndpoint('/api/admin/references/broken', {
        method: 'GET',
        handler: (event) => {
          setResponseStatus(event, 503)
          return {
            error: 'the disk is full',
            code: 'TRANSIENT',
            step: 'content.list',
            details: { reason: 'storage-full' },
          }
        },
      }),
    )
    unregisterAll.push(registerEndpoint('/api/admin/links/broken', { method: 'GET', handler: () => [] }))
    await useSchema().load()

    const wrapper = await mountSuspended(SystemReferences)

    expect(wrapper.get('.ui-alert--error .ui-message-lines__message').text()).toContain(
      en['reason.storage.storage-full'].replace(/\.$/, ''),
    )
    expect(wrapper.find('.ui-alert--error .fix-line').exists()).toBe(true)
    wrapper.unmount()
  })

  it.each([
    ['offers a new check after a report that failed for another reason', { reason: 'storage-full' }, true],
    [
      'offers none while a migration is missing',
      { reason: 'reference-index-migration-pending', migrations: ['0007'] },
      false,
    ],
  ])('%s', async (_case, details, offered) => {
    unregisterAll.push(
      registerEndpoint('/api/admin/schema', {
        method: 'GET',
        handler: () => ({
          ...schema,
          capabilities: {
            ...schema.capabilities,
            rebuildReferences: { method: 'POST', path: '/admin/references/rebuild' },
          },
        }),
      }),
    )
    unregisterAll.push(
      registerEndpoint('/api/admin/references/broken', {
        method: 'GET',
        handler: (event) => {
          setResponseStatus(event, 503)
          return { error: 'not ready', code: 'TRANSIENT', retryable: false, step: 'references.report', details }
        },
      }),
    )
    unregisterAll.push(registerEndpoint('/api/admin/links/broken', { method: 'GET', handler: () => [] }))
    await useSchema().load()

    const wrapper = await mountSuspended(SystemReferences)

    expect(wrapper.findAll('button').some((button) => button.text().includes(en['refs.rebuild']))).toBe(offered)
    wrapper.unmount()
  })

  it.each([
    ['en', en],
    ['de', de],
  ])('leads the failed load of the references with one clause in %s', (_lang, catalog) => {
    expect(catalog['refs.loadError']).not.toContain('—')
  })

  it('counts the broken entries of each report in the head of its panel, and says all is fine for an empty one', async () => {
    unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => schema }))
    unregisterAll.push(
      registerEndpoint('/api/admin/references/broken', {
        method: 'GET',
        handler: () => [
          { fromType: 'pages', fromId: 'p1', field: 'body', locale: null, toTarget: 'pages', toId: 'gone' },
          { fromType: 'pages', fromId: 'p2', field: 'body', locale: null, toTarget: 'pages', toId: 'gone' },
        ],
      }),
    )
    unregisterAll.push(registerEndpoint('/api/admin/links/broken', { method: 'GET', handler: () => [] }))
    await useSchema().load()

    const wrapper = await mountSuspended(SystemReferences)

    const pills = wrapper.findAll('.ui-panel__head .ui-badge')
    expect(pills.map((pill) => pill.text())).toEqual(['2 broken', en['refs.pillClean']])
    expect(pills.map((pill) => pill.attributes('data-variant'))).toEqual(['danger', 'success'])
    wrapper.unmount()
  })

  it('links every source of both reports to the document that holds it', async () => {
    const linked: AdminSchema = {
      ...schema,
      collections: [
        collection('news', 'multi', 'rail'),
        collection('settings', 'single', 'system'),
        collection('pages', 'multi', 'rail'),
      ],
    }
    unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => linked }))
    unregisterAll.push(
      registerEndpoint('/api/admin/references/broken', {
        method: 'GET',
        handler: () => [
          { fromType: 'news', fromId: 'n1', field: 'body', locale: 'en', toTarget: 'pages', toId: 'gone' },
          { fromType: 'settings', fromId: 'singleton', field: 'home', locale: '', toTarget: 'pages', toId: 'gone' },
          { fromType: 'pages', fromId: 'p1', field: 'body', locale: null, toTarget: 'pages', toId: 'gone' },
          { fromType: 'legacy', fromId: 'x1', field: 'body', locale: null, toTarget: 'pages', toId: 'gone' },
        ],
      }),
    )
    unregisterAll.push(
      registerEndpoint('/api/admin/links/broken', {
        method: 'GET',
        handler: () => [
          {
            fromType: 'news',
            fromId: 'n2',
            field: 'body',
            locale: 'en',
            url: 'https://example.invalid/a',
            ok: false,
            status: 404,
            error: null,
          },
          {
            fromType: 'settings',
            fromId: 'singleton',
            field: 'footer',
            locale: 'de',
            url: 'https://example.invalid/b',
            ok: false,
            status: 404,
            error: null,
          },
        ],
      }),
    )
    await useSchema().load()

    const wrapper = await mountSuspended(SystemReferences)
    const hrefs = wrapper.findAll('a.refs__link').map((a) => a.attributes('href'))

    expect(wrapper.findAll('a.refs__link').map((a) => a.text())).toEqual([
      'News',
      'Settings',
      'Pages',
      'Legacy',
      'News',
      'Settings',
    ])
    expect(hrefs).toEqual([
      '/admin/news/n1?locale=en',
      '/admin/settings',
      '/admin/pages/p1',
      '/admin/legacy/x1',
      '/admin/news/n2?locale=en',
      '/admin/settings?locale=de',
    ])
    wrapper.unmount()
  })

  it('shows no id and no HTTP code: the document by its name, the target and the problem in words', async () => {
    const uuid = '1ee97b58-eb56-457a-aef5-5f1b1a35f36a'
    unregisterAll.push(
      registerEndpoint('/api/admin/schema', {
        method: 'GET',
        handler: () => ({
          ...schema,
          collections: [collection('news', 'multi', 'rail'), collection('settings', 'single', 'system')],
        }),
      }),
    )
    unregisterAll.push(
      registerEndpoint('/api/admin/references/broken', {
        method: 'GET',
        handler: () => [
          { fromType: 'news', fromId: uuid, field: 'body', locale: null, toTarget: 'pages', toId: 'gone-1' },
          { fromType: 'settings', fromId: 'singleton', field: 'home', locale: null, toTarget: 'pages', toId: uuid },
        ],
      }),
    )
    unregisterAll.push(
      registerEndpoint('/api/admin/links/broken', {
        method: 'GET',
        handler: () => [
          {
            fromType: 'news',
            fromId: uuid,
            field: 'body',
            locale: null,
            url: 'https://example.invalid/a',
            ok: false,
            status: 404,
            error: null,
          },
          {
            fromType: 'news',
            fromId: uuid,
            field: 'body',
            locale: null,
            url: 'https://example.invalid/b',
            ok: false,
            status: 503,
            error: null,
          },
          {
            fromType: 'news',
            fromId: uuid,
            field: 'body',
            locale: null,
            url: 'https://example.invalid/c',
            ok: false,
            status: null,
            error: 'getaddrinfo ENOTFOUND',
          },
          {
            fromType: 'news',
            fromId: uuid,
            field: 'body',
            locale: null,
            url: 'https://example.invalid/d',
            ok: false,
            status: 429,
            error: null,
          },
        ],
      }),
    )
    await useSchema().load()

    const wrapper = await mountSuspended(SystemReferences)
    const text = wrapper.text()

    expect(text).not.toContain(uuid)
    expect(text).not.toContain('#Singleton')
    expect(text).not.toMatch(/\bbody\b|\bhome\b/)
    expect(text).not.toMatch(/\b(404|429|503)\b|ENOTFOUND/)
    expect(text).toContain(en['refs.targetGone'].replace('{collection}', 'Pages').replace('{name}', 'gone-1'))
    expect(text).toContain(en['refs.targetGoneUnnamed'].replace('{collection}', 'Pages'))
    expect(text).toContain(en['references.links.problem.notFound'])
    expect(text).toContain(en['references.links.problem.server'])
    expect(text).toContain(en['references.links.problem.unreachable'])
    expect(text).toContain(en['references.links.problem.limited'])
    const pills = wrapper.findAll('tbody .ui-badge').map((pill) => [pill.text(), pill.attributes('data-variant')])
    expect(pills).toEqual([
      [en['references.links.problem.notFound'], 'danger'],
      [en['references.links.problem.server'], 'danger'],
      [en['references.links.problem.unreachable'], 'danger'],
      [en['references.links.problem.limited'], 'warning'],
    ])
    wrapper.unmount()
  })

  it('names a missing file by a word of the admin, never by the key of the media library', async () => {
    const uuid = '1ee97b58-eb56-457a-aef5-5f1b1a35f36a'
    unregisterAll.push(
      registerEndpoint('/api/admin/schema', {
        method: 'GET',
        handler: () => ({ ...schema, collections: [collection('news', 'multi', 'rail')] }),
      }),
    )
    unregisterAll.push(
      registerEndpoint('/api/admin/references/broken', {
        method: 'GET',
        handler: () => [
          { fromType: 'news', fromId: 'n1', field: 'image', locale: null, toTarget: 'media', toId: 'harbour.jpg' },
          { fromType: 'news', fromId: 'n1', field: 'image', locale: null, toTarget: 'media', toId: uuid },
        ],
      }),
    )
    unregisterAll.push(registerEndpoint('/api/admin/links/broken', { method: 'GET', handler: () => [] }))
    await useSchema().load()

    const wrapper = await mountSuspended(SystemReferences)
    expect(wrapper.findAll('.refs__target').map((cell) => cell.text())).toEqual([
      en['refs.targetGone'].replace('{collection}', en['media.typeFile']).replace('{name}', 'harbour.jpg'),
      en['refs.targetFileGone'],
    ])
    wrapper.unmount()
  })

  it('names a target that still lies in the trash and says that it can be restored', async () => {
    const uuid = '1ee97b58-eb56-457a-aef5-5f1b1a35f36a'
    const news = {
      ...collection('news', 'multi', 'rail'),
      capabilities: { trash: { method: 'GET', path: '/admin/news/trash' } },
    }
    const capabilities = { ...schema.capabilities, listMediaTrash: { method: 'GET', path: '/media/trash' } }
    unregisterAll.push(
      registerEndpoint('/api/admin/schema', {
        method: 'GET',
        handler: () => ({ ...schema, capabilities, collections: [news] }),
      }),
    )
    unregisterAll.push(
      registerEndpoint('/api/admin/references/broken', {
        method: 'GET',
        handler: () => [
          { fromType: 'news', fromId: 'n1', field: 'image', locale: null, toTarget: 'media', toId: uuid },
          { fromType: 'news', fromId: 'n1', field: 'related', locale: null, toTarget: 'news', toId: uuid },
        ],
      }),
    )
    unregisterAll.push(registerEndpoint('/api/admin/links/broken', { method: 'GET', handler: () => [] }))
    unregisterAll.push(
      registerEndpoint('/api/media/trash', {
        method: 'GET',
        handler: () => ({ items: [{ id: uuid, filename: 'harbour.jpg' }], total: 1 }),
      }),
    )
    unregisterAll.push(
      registerEndpoint('/api/admin/news/trash', {
        method: 'GET',
        handler: () => ({
          items: [{ id: 't1', kind: 'document', documentId: uuid, fields: { title: 'Summer party' } }],
          total: 1,
        }),
      }),
    )
    await useSchema().load()

    const wrapper = await mountSuspended(SystemReferences)
    await vi.waitFor(() =>
      expect(wrapper.findAll('.refs__target').map((cell) => cell.text())).toEqual([
        'File “harbour.jpg” is still in the trash and can be restored',
        expect.stringMatching(/“Summer party” is still in the trash and can be restored$/),
      ]),
    )
    wrapper.unmount()
  })

  it.each<[AdminReports | undefined, readonly [keyof typeof en, keyof typeof en]]>([
    [{ references: true }, ['refs.empty.title.scoped', 'references.links.empty.title']],
    [{ links: true }, ['refs.empty.title', 'references.links.empty.title.scoped']],
    [{ links: true, references: true }, ['refs.empty.title.scoped', 'references.links.empty.title.scoped']],
    [undefined, ['refs.empty.title', 'references.links.empty.title']],
  ])(
    "says each list covers the caller's areas only when the schema scopes that report (%j)",
    async (reports, titles) => {
      unregisterAll.push(
        registerEndpoint('/api/admin/schema', {
          method: 'GET',
          handler: () => ({ ...schema, ...(reports === undefined ? {} : { reports }) }),
        }),
      )
      unregisterAll.push(registerEndpoint('/api/admin/references/broken', { method: 'GET', handler: () => [] }))
      unregisterAll.push(registerEndpoint('/api/admin/links/broken', { method: 'GET', handler: () => [] }))
      await useSchema().load()

      const wrapper = await mountSuspended(SystemReferences)
      const panels = wrapper.findAll('.ui-panel')
      expect(panels).toHaveLength(2)
      expect(panels[0]?.text()).toContain(en[titles[0]])
      expect(panels[1]?.text()).toContain(en[titles[1]])
      expect(panels[0]?.text().includes(en['refs.pillClean.scoped'])).toBe(reports?.references === true)
      expect(panels[1]?.text().includes(en['refs.pillClean.scoped'])).toBe(reports?.links === true)
      wrapper.unmount()
    },
  )

  it.each(['references', 'links'])(
    'offers to try again in the box of the %s report, which the rebuild button in the head does not do',
    async (failed) => {
      let asked = 0
      let down = true
      unregisterAll.push(
        registerEndpoint('/api/admin/schema', {
          method: 'GET',
          handler: () => ({
            ...schema,
            capabilities: {
              ...schema.capabilities,
              rebuildReferences: { method: 'POST', path: '/admin/references/rebuild' },
              rebuildLinks: { method: 'POST', path: '/admin/links/rebuild' },
            },
          }),
        }),
      )
      for (const report of ['references', 'links']) {
        unregisterAll.push(
          registerEndpoint(`/api/admin/${report}/broken`, {
            method: 'GET',
            handler: (event) => {
              if (report !== failed) return []
              asked += 1
              if (!down) return []
              setResponseStatus(event, 500)
              return { error: 'down', code: 'INTERNAL', retryable: false }
            },
          }),
        )
      }
      await useSchema().load()
      const wrapper = await mountSuspended(SystemReferences, { attachTo: document.body })
      const retry = wrapper.get<HTMLButtonElement>('.ui-alert--error .ui-alert__actions button')
      expect(retry.text()).toBe(en['common.retry'])

      retry.element.focus()
      await retry.trigger('click')
      await vi.waitFor(() => expect(asked).toBe(2))
      await vi.waitFor(() => expect(retry.attributes('aria-disabled')).toBeUndefined())
      expect(document.activeElement).toBe(retry.element)

      down = false
      await retry.trigger('click')
      await vi.waitFor(() => expect(wrapper.find('.ui-alert--error').exists()).toBe(false))
      await vi.waitFor(() => expect(document.activeElement?.classList.contains('ui-panel__title')).toBe(true))
      wrapper.unmount()
    },
  )
})
