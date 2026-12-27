import { flushPromises } from '@vue/test-utils'
import { mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import type { AdminSchema, AutoRedirect } from '#kestrel-admin/types/api'
import { en } from '#kestrel-admin/i18n/en'
import { useSchema } from '../composables/useSchema'
import RedirectsAuto from './RedirectsAuto.vue'

const rules = (
  capabilities: AdminSchema['collections'][number]['capabilities'],
): AdminSchema['collections'][number] => ({
  name: 'redirects',
  mode: 'single',
  translatable: false,
  routed: false,
  published: false,
  hasSlug: false,
  seo: false,
  status: false,
  layoutField: false,
  blocks: { enabled: false },
  editor: 'fields',
  nav: true,
  placement: 'system',
  fields: {},
  fieldLayout: [],
  capabilities,
})

const schema: AdminSchema = {
  locales: { all: ['de', 'en'], primary: 'de', prefixPrimary: false },
  collections: [rules({ get: { method: 'GET', path: '/redirects' }, set: { method: 'PUT', path: '/redirects' } })],
  features: ['redirects'],
  capabilities: {
    listAutoRedirects: { method: 'GET', path: '/admin/redirects/auto' },
    removeAutoRedirect: { method: 'DELETE', path: '/admin/redirects/auto/*path' },
  },
}

const moved: AutoRedirect = { from: '/ueber-uns/team', to: '/team', type: 'pages', docId: 'p2', locale: 'de', seq: 4 }

describe('RedirectsAuto', () => {
  const unregisterAll: (() => void)[] = []

  afterEach(() => {
    unregisterAll.splice(0).forEach((unregister) => unregister())
    useSchema().clear()
  })

  it('reads the redirects again with the reload of its head, and puts no second button in the box of a failed load', async () => {
    let failing = true
    unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => schema }))
    unregisterAll.push(
      registerEndpoint('/api/admin/redirects/auto', {
        method: 'GET',
        handler: (event) => {
          if (!failing) return [moved]
          event.node.res.statusCode = 500
          return { error: 'boom', code: 'INTERNAL', retryable: false }
        },
      }),
    )
    await useSchema().load()

    const wrapper = await mountSuspended(RedirectsAuto)
    await vi.waitFor(() => expect(wrapper.find('.ui-alert--error').exists()).toBe(true))
    expect(wrapper.find('.ui-alert--error button.ui-button--secondary').exists()).toBe(false)
    expect(wrapper.find('.ui-alert--error .ui-alert__actions').exists()).toBe(false)
    failing = false
    await wrapper.get('.ui-panel__aside button').trigger('click')

    await vi.waitFor(() => expect(wrapper.findAll('tbody td').length).toBeGreaterThan(0))
    expect(wrapper.find('.ui-alert--error').exists()).toBe(false)
    wrapper.unmount()
  })

  it('says that nothing has moved in the empty box of the other lists', async () => {
    unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => schema }))
    unregisterAll.push(registerEndpoint('/api/admin/redirects/auto', { method: 'GET', handler: () => [] }))
    await useSchema().load()

    const wrapper = await mountSuspended(RedirectsAuto)
    await vi.waitFor(() => expect(wrapper.find('.ui-empty').exists()).toBe(true))
    expect(wrapper.get('.ui-empty__title').text()).toBe(en['redirects.auto.empty'])
    expect(wrapper.find('.ui-empty__icon').exists()).toBe(true)
    wrapper.unmount()
  })

  it('labels its reload button with a visible word, not only an icon', async () => {
    unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => schema }))
    unregisterAll.push(registerEndpoint('/api/admin/redirects/auto', { method: 'GET', handler: () => [moved] }))
    await useSchema().load()

    const wrapper = await mountSuspended(RedirectsAuto)
    await vi.waitFor(() => expect(wrapper.findAll('tbody td').length).toBeGreaterThan(0))
    const reload = wrapper.get('.ui-panel__aside button')
    expect(reload.text()).toBe(en['redirects.auto.reload'])
    expect(reload.get('.ui-button__icon').attributes('data-icon')).toBe('rotate-cw')
    wrapper.unmount()
  })

  it('is a panel with its title in the head and the explanation behind the info button', async () => {
    unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => schema }))
    unregisterAll.push(registerEndpoint('/api/admin/redirects/auto', { method: 'GET', handler: () => [moved] }))
    await useSchema().load()

    const wrapper = await mountSuspended(RedirectsAuto)
    await vi.waitFor(() => expect(wrapper.findAll('tbody td').length).toBeGreaterThan(0))

    expect(wrapper.get('.ui-panel__head h2').text()).toBe(en['redirects.auto.title'])
    expect(wrapper.find('.ui-panel__head .ui-field-help').exists()).toBe(true)
    expect(wrapper.text()).not.toContain(en['redirects.auto.desc'])
    wrapper.unmount()
  })

  it("lists each moved page's old address with its current one", async () => {
    unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => schema }))
    unregisterAll.push(registerEndpoint('/api/admin/redirects/auto', { method: 'GET', handler: () => [moved] }))
    await useSchema().load()

    const wrapper = await mountSuspended(RedirectsAuto)
    await vi.waitFor(() => expect(wrapper.findAll('tbody td').length).toBeGreaterThan(0))

    const cells = wrapper.findAll('tbody td').map((cell) => cell.text())
    expect(cells.slice(0, 2)).toEqual(['/ueber-uns/team', '/team'])
    expect(wrapper.get('tbody button').attributes('aria-label')).toBe('Delete the redirect from /ueber-uns/team')
    wrapper.unmount()
  })

  it('says below the target why a redirect is not published, in the colour of a loss only where the old address leads nowhere', async () => {
    const listed: AutoRedirect[] = [
      { ...moved, from: '/a', waiting: 'not-delivered' },
      { ...moved, from: '/b', waiting: 'still-answered' },
      { ...moved, from: '/c', waiting: 'target-redirected' },
      { ...moved, from: '/d', leadsTo: '/group' },
      { ...moved, from: '/e*', leftOut: 'wildcard' },
      { ...moved, from: '/admin/f', leftOut: 'reserved-path' },
      { ...moved, from: '/g', leftOut: 'rule-on-from', rule: '/*' },
      { ...moved, from: '/h', leftOut: 'rule-on-to', rule: '/team' },
      { ...moved, from: '/i' },
    ]
    unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => schema }))
    unregisterAll.push(registerEndpoint('/api/admin/redirects/auto', { method: 'GET', handler: () => listed }))
    await useSchema().load()

    const wrapper = await mountSuspended(RedirectsAuto)
    onTestFinished(() => wrapper.unmount())
    await vi.waitFor(() => expect(wrapper.findAll('tbody tr')).toHaveLength(listed.length))
    const notes = wrapper.findAll('tbody tr').map((row) => {
      const note = row.find('td:nth-child(2) .ui-note-line')
      return note.exists()
        ? [
            note.attributes('data-tone'),
            note.find('.ui-message-lines__message').text(),
            note.find('.fix-line').exists() ? note.get('.fix-line').text() : null,
          ]
        : null
    })
    expect(notes).toEqual([
      ['info', 'Not published yet: the page is not delivered until its new address is rendered.', null],
      [
        'info',
        'Not published yet: the old address shows the last version of the page until the new address is rendered.',
        null,
      ],
      ['info', 'Not published yet: the new address is not rendered yet and the previous one is redirected.', null],
      ['info', 'Still leads to /group until the new address is rendered.', null],
      ['warning', 'Not published: the old address contains “*”. In static delivery, it answers “not found”.', null],
      ['info', 'Not published: the old address is at a reserved path the server answers itself.', null],
      ['info', 'Not published: the rule “/*” redirects the old address.', null],
      [
        'warning',
        'Not published: the rule “/team” redirects the new address. The old address answers “not found”.',
        'Fix: Change the rule so that it does not redirect /team.',
      ],
      null,
    ])
    const badge = wrapper.get('.ui-panel__head .ui-badge')
    expect([badge.text(), badge.attributes('data-variant')]).toEqual(['7 not published', 'warning'])
  })

  it('says of a reason it has no words for that the redirect is not published', async () => {
    unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => schema }))
    unregisterAll.push(
      registerEndpoint('/api/admin/redirects/auto', {
        method: 'GET',
        handler: () => [
          { ...moved, leftOut: 'later' },
          { ...moved, from: '/b', waiting: 'later' },
        ],
      }),
    )
    await useSchema().load()

    const wrapper = await mountSuspended(RedirectsAuto)
    onTestFinished(() => wrapper.unmount())
    await vi.waitFor(() =>
      expect(wrapper.findAll('tbody .ui-note-line').map((note) => note.text())).toEqual([
        'Not published.',
        'Not published.',
      ]),
    )
  })

  it('reads the redirects again after a save of the rules, which may put one of them out of the published list', async () => {
    let listed: AutoRedirect[] = [moved]
    unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => schema }))
    unregisterAll.push(registerEndpoint('/api/admin/redirects/auto', { method: 'GET', handler: () => listed }))
    await useSchema().load()

    const wrapper = await mountSuspended(RedirectsAuto, { props: { ruleSaves: 0 } })
    onTestFinished(() => wrapper.unmount())
    await vi.waitFor(() => expect(wrapper.findAll('tbody tr')).toHaveLength(1))
    expect(wrapper.find('tbody .ui-note-line').exists()).toBe(false)
    expect(wrapper.find('.ui-panel__head .ui-badge').exists()).toBe(false)
    listed = [{ ...moved, leftOut: 'rule-on-to', rule: '/team' }]
    await wrapper.setProps({ ruleSaves: 1 })
    await vi.waitFor(() => expect(wrapper.find('tbody .ui-note-line').exists()).toBe(true))
    expect(wrapper.get('[role="status"]').text()).toBe('Automatic redirects: 1 not published.')
    listed = [moved]
    await wrapper.setProps({ ruleSaves: 2 })
    await vi.waitFor(() => expect(wrapper.get('[role="status"]').text()).toBe('Automatic redirects: 0 not published.'))
  })

  it('counts only redirects that wait in the colour of a note, and says nothing about a count that a save left as it was', async () => {
    let listed: AutoRedirect[] = [{ ...moved, waiting: 'still-answered' }]
    unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => schema }))
    unregisterAll.push(registerEndpoint('/api/admin/redirects/auto', { method: 'GET', handler: () => listed }))
    await useSchema().load()

    const wrapper = await mountSuspended(RedirectsAuto)
    onTestFinished(() => wrapper.unmount())
    await vi.waitFor(() => expect(wrapper.find('.ui-panel__head .ui-badge').exists()).toBe(true))
    expect(wrapper.get('.ui-panel__head .ui-badge').attributes('data-variant')).toBe('info')
    listed = [{ ...moved, from: '/b', waiting: 'still-answered' }]
    await wrapper.setProps({ ruleSaves: 1 })
    await vi.waitFor(() => expect(wrapper.get('tbody td').text()).toBe('/b'))
    expect(wrapper.get('[role="status"]').text()).toBe('')
  })

  it('keeps the list of the last load when an earlier one answers after it', async () => {
    const answers: ((listed: AutoRedirect[]) => void)[] = []
    unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => schema }))
    unregisterAll.push(
      registerEndpoint('/api/admin/redirects/auto', {
        method: 'GET',
        handler: () => new Promise<AutoRedirect[]>((resolve) => answers.push(resolve)),
      }),
    )
    await useSchema().load()

    const wrapper = await mountSuspended(RedirectsAuto, { props: { ruleSaves: 0 } })
    onTestFinished(() => wrapper.unmount())
    await vi.waitFor(() => expect(answers).toHaveLength(1))
    await wrapper.setProps({ ruleSaves: 1 })
    await vi.waitFor(() => expect(answers).toHaveLength(2))
    answers[1]?.([{ ...moved, leftOut: 'rule-on-to', rule: '/team' }])
    await vi.waitFor(() => expect(wrapper.find('tbody .ui-note-line').exists()).toBe(true))
    answers[0]?.([moved])
    await new Promise((resolve) => setTimeout(resolve, 50))
    await flushPromises()
    expect(wrapper.find('tbody .ui-note-line').exists()).toBe(true)
  })

  it('names no fix to an account that may not change the rules', async () => {
    unregisterAll.push(
      registerEndpoint('/api/admin/schema', {
        method: 'GET',
        handler: () => ({ ...schema, collections: [rules({ get: { method: 'GET', path: '/redirects' } })] }),
      }),
    )
    unregisterAll.push(
      registerEndpoint('/api/admin/redirects/auto', {
        method: 'GET',
        handler: () => [{ ...moved, leftOut: 'rule-on-to', rule: '/team' }],
      }),
    )
    await useSchema().load()

    const wrapper = await mountSuspended(RedirectsAuto)
    onTestFinished(() => wrapper.unmount())
    await vi.waitFor(() => expect(wrapper.find('tbody .ui-note-line').exists()).toBe(true))
    expect(wrapper.find('tbody .fix-line').exists()).toBe(false)
  })

  it.each([
    [
      { waiting: 'still-answered' },
      'The redirect from /ueber-uns/team to /team will then not be published later either. /ueber-uns/team answers “not found” as soon as the new address is rendered. A deleted',
    ],
    [
      { waiting: 'not-delivered' },
      'The redirect from /ueber-uns/team to /team will then not be published later either. /ueber-uns/team keeps answering “not found”. A deleted',
    ],
    [
      { waiting: 'reason-of-a-later-server' },
      'The redirect from /ueber-uns/team to /team will then not be published later either. A deleted',
    ],
    [
      { leftOut: 'rule-on-from', rule: '/ueber-uns/*' },
      'The redirect from /ueber-uns/team to /team will then not be published later either. A deleted',
    ],
    [{ leadsTo: '/group' }, '/ueber-uns/team stops redirecting'],
  ] as const)('asks before it removes a redirect with %o what that changes', async (state, question) => {
    unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => schema }))
    unregisterAll.push(
      registerEndpoint('/api/admin/redirects/auto', { method: 'GET', handler: () => [{ ...moved, ...state }] }),
    )
    await useSchema().load()

    const wrapper = await mountSuspended(RedirectsAuto, { attachTo: document.body })
    onTestFinished(() => wrapper.unmount())
    await vi.waitFor(() => expect(wrapper.find('tbody button').exists()).toBe(true))
    await wrapper.get('tbody button').trigger('click')
    await vi.waitFor(() =>
      expect(document.body.querySelector('[role="dialog"], [role="alertdialog"]')?.textContent).toContain(question),
    )
  })

  it('removes a redirect by its old address and reloads the list', async () => {
    let listed: AutoRedirect[] = [moved]
    const removed: string[] = []
    unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => schema }))
    unregisterAll.push(registerEndpoint('/api/admin/redirects/auto', { method: 'GET', handler: () => listed }))
    unregisterAll.push(
      registerEndpoint('/api/admin/redirects/auto/ueber-uns/team', {
        method: 'DELETE',
        handler: () => {
          removed.push('/ueber-uns/team')
          listed = []
          return {}
        },
      }),
    )
    await useSchema().load()

    const wrapper = await mountSuspended(RedirectsAuto, { attachTo: document.body })
    await vi.waitFor(() => expect(wrapper.find('tbody button').exists()).toBe(true))
    await wrapper.get('tbody button').trigger('click')
    expect(removed).toEqual([])
    await vi.waitFor(() => expect(document.body.textContent).toContain('/ueber-uns/team stops redirecting'))
    const confirm = [...document.body.querySelectorAll('button')].find(
      (button) => button.textContent?.trim() === 'Delete redirect',
    )
    confirm?.click()
    await vi.waitFor(() => expect(wrapper.find('.redirects-auto__empty').exists()).toBe(true))

    expect(removed).toEqual(['/ueber-uns/team'])
    wrapper.unmount()
  })

  it('renders nothing to list without the capability', async () => {
    unregisterAll.push(
      registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => ({ ...schema, capabilities: {} }) }),
    )
    await useSchema().load()
    const wrapper = await mountSuspended(RedirectsAuto)
    await flushPromises()
    expect(wrapper.find('tbody').exists()).toBe(false)
    wrapper.unmount()
  })
})
