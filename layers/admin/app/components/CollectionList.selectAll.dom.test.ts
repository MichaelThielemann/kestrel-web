import { computed, nextTick, reactive } from 'vue'
import { mockNuxtImport, mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { createError, getHeader, getQuery, readBody, setResponseStatus } from 'h3'
import { afterEach, beforeEach, describe, expect, it, onTestFinished } from 'vitest'
import type { AdminSchema, BulkJob, ListPage } from '#kestrel-admin/types/api'
import type { AdminCollection } from '#kestrel-admin/types/kestrel'
import { en } from '#kestrel-admin/i18n/en'
import { clearBulkJobs, useBulkJobs } from '../composables/useBulkJobs'
import { holdSystemManager } from '../utils/reason-text'
import CollectionList from './CollectionList.vue'

const start = (action: string) => ({ method: 'POST' as const, path: `/admin/notes/bulk/${action}` })
const jobs = { publish: start('publish'), unpublish: start('unpublish'), delete: start('delete') }
const notes: AdminCollection = {
  name: 'notes',
  mode: 'multi',
  translatable: false,
  routed: false,
  published: false,
  hasSlug: false,
  seo: false,
  status: true,
  layoutField: false,
  blocks: { enabled: false },
  editor: 'fields',
  nav: true,
  placement: 'rail',
  fields: {
    title: { type: 'text', required: true, unique: false, localized: false, label: 'Title' },
    status: {
      type: 'select',
      required: true,
      unique: false,
      localized: false,
      label: 'Status',
      options: {
        choices: [
          { value: 'draft', label: 'Draft' },
          { value: 'published', label: 'Live' },
        ],
      },
    },
  },
  fieldLayout: [{ kind: 'row', fields: ['title'], tracks: [1] }],
  workflow: { field: 'status', draft: 'draft', live: 'published' },
  capabilities: {
    listAll: { method: 'GET', path: '/admin/notes', maxLimit: 200 },
    list: { method: 'GET', path: '/notes', maxLimit: 200 },
    listWorkingCopies: { method: 'GET', path: '/admin/notes/working-copies', maxLimit: 100 },
    readAny: { method: 'GET', path: '/admin/notes/:id' },
    update: { method: 'PATCH', path: '/notes/:id' },
    delete: { method: 'DELETE', path: '/notes/:id' },
  },
  bulk: jobs,
}
const schema = reactive<AdminSchema>({
  locales: { all: ['en'], primary: 'en', prefixPrimary: false },
  bulkMaxEntries: 1000,
  collections: [notes],
  features: ['bulk'],
  capabilities: { listBulkJobs: { method: 'GET', path: '/admin/bulk-jobs' } },
})
mockNuxtImport('useSchema', () => () => ({
  schema: computed(() => schema),
  error: computed(() => null),
  load: () => Promise.resolve('ok' as const),
  refresh: () => Promise.resolve('ok' as const),
  clear: () => {},
}))

const row = (n: number) => ({
  id: `n${String(n).padStart(4, '0')}`,
  title: `Note ${n}`,
  status: 'draft',
  updatedAt: 1000 + n,
})
const LOST = 57
const COUNT_DOWN = 479
interface Read {
  offset: number
  limit: number
  sort: unknown
  locale: unknown
  background: string | undefined
}

describe('choosing every entry of a list', () => {
  let count = 480
  let reads: Read[] = []
  let gates: Promise<void>[] = []
  let failing: (offset: number) => boolean
  let items: (offset: number, limit: number) => Record<string, unknown>[]

  beforeEach(async () => {
    count = 480
    reads = []
    gates = []
    failing = () => false
    items = (offset, limit) =>
      Array.from({ length: Math.max(0, Math.min(limit, count - offset)) }, (_, n) => row(offset + n))
    schema.bulkMaxEntries = 1000
    schema.collections = [notes]
    schema.locales = { all: ['en'], primary: 'en', prefixPrimary: false }
    await useRouter().replace({ query: {} })
    const slice = (event: Parameters<typeof getQuery>[0]) => {
      const { offset, limit } = getQuery(event)
      return { offset: Number(offset ?? 0), limit: Number(limit ?? 25) }
    }
    onTestFinished(
      registerEndpoint('/api/admin/notes', {
        method: 'GET',
        handler: async (event): Promise<ListPage<unknown> | { error: string; code: string; retryable: boolean }> => {
          const { offset, limit } = slice(event)
          const { sort, locale } = getQuery(event)
          reads.push({ offset, limit, sort, locale, background: getHeader(event, 'x-kestrel-background') })
          if (sort === 'id') await gates.shift()
          if (failing(offset)) {
            setResponseStatus(event, 500)
            return { error: 'boom', code: 'INTERNAL', retryable: false }
          }
          return { items: items(offset, limit), total: count }
        },
      }),
    )
    onTestFinished(
      registerEndpoint('/api/admin/notes/working-copies', {
        method: 'GET',
        handler: (event): ListPage<unknown> => {
          const { offset, limit } = slice(event)
          return {
            items: Array.from({ length: 130 }, (_, n) => n)
              .slice(offset, offset + limit)
              .filter((n) => n !== LOST)
              .map((n) => ({ ...row(n), _workingCopy: true })),
            total: 130,
          }
        },
      }),
    )
  })
  afterEach(() => {
    clearBulkJobs()
    holdSystemManager(false)
  })

  function gate() {
    let open = () => {}
    gates.push(
      new Promise<void>((resolve) => {
        open = resolve
      }),
    )
    return () => {
      open()
    }
  }

  async function mounted(locale?: string) {
    const wrapper = await mountSuspended(CollectionList, {
      props: { schema: notes, ...(locale === undefined ? {} : { locale }) },
      attachTo: document.body,
    })
    onTestFinished(() => wrapper.unmount())
    const spoken: string[] = []
    const region = wrapper.get<HTMLElement>('.list__sr-status').element
    const watching = new MutationObserver(() => {
      spoken.push(region.textContent ?? '')
    })
    watching.observe(region, { childList: true, characterData: true, subtree: true })
    onTestFinished(() => watching.disconnect())
    const bar = () => wrapper.find('[role="toolbar"]')
    const button = (name: string | RegExp) =>
      bar()
        .findAll('button')
        .find((node) => (typeof name === 'string' ? node.text() === name : name.test(node.text())))
    const press = async (name: string) => {
      const node = button(name)
      expect(node?.text(), `the bar has "${name}"`).toBe(name)
      node?.element.focus()
      await node?.trigger('click')
    }
    return {
      wrapper,
      spoken,
      bar,
      button,
      press,
      tick: async (n: number, on = true) => {
        await wrapper.get(`tbody tr:nth-child(${n}) input[type="checkbox"]`).setValue(on)
      },
      head: () => wrapper.get<HTMLInputElement>('thead input[type="checkbox"]'),
      next: async () => {
        const at = wrapper.findAll('tbody .record-name')[0]?.text()
        await wrapper.findAll('.list__pager button')[1]?.trigger('click')
        await expect.poll(() => wrapper.findAll('tbody .record-name')[0]?.text()).not.toBe(at)
      },
      names: () => wrapper.findAll('tbody .record-name').map((name) => name.text()),
      chosen: () => bar().find('.ui-selection-count').text(),
      ticked: () => wrapper.findAll('tbody input:checked').length,
      alert: () => wrapper.find('.list__error'),
      escape: async () => {
        document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
        await nextTick()
      },
    }
  }

  it('reads the entries that are not shown, says how far it is, and chooses all of them', async () => {
    const { bar, button, press, tick, chosen, spoken, ticked } = await mounted()
    await tick(1)
    expect(bar().get('.ui-bulkbar__head').text()).toBe('1 selectedSelect all 480')
    const second = gate()
    second()
    const third = gate()
    reads = []
    await press('Select all 480')
    await expect.poll(() => button(/of 480/)?.text()).toBe('200 of 480')
    expect(button('Delete')?.attributes('disabled')).toBeDefined()
    third()
    await expect.poll(chosen).toBe('480 selected, 455 not on this page')

    expect(reads.map(({ offset, limit, sort }) => [offset, limit, sort])).toEqual([
      [0, 200, 'id'],
      [199, 200, 'id'],
      [398, 200, 'id'],
    ])
    expect(ticked()).toBe(25)
    expect(button(/Select all/)).toBeUndefined()
    expect(bar().element.contains(document.activeElement)).toBe(true)
    expect(document.activeElement?.textContent).toBe(en['list.bulkPublish'])
    expect(spoken).toEqual(['1 selected', '480 selected'])
  }, 30_000)

  it('keeps the choice while the pages, their size and the order change', async () => {
    const { wrapper, head, next, tick, chosen, ticked } = await mounted()
    await head().setValue(true)
    expect(chosen()).toBe('25 selected')
    await next()
    expect([chosen(), ticked(), head().element.checked, head().element.indeterminate]).toEqual([
      '25 selected, not on this page',
      0,
      false,
      false,
    ])
    await tick(3)
    expect([chosen(), head().element.indeterminate]).toEqual(['26 selected, 25 not on this page', true])
    await head().setValue(true)
    expect(chosen()).toBe('50 selected, 25 not on this page')
    await head().setValue(false)
    expect(chosen()).toBe('25 selected, not on this page')

    await useRouter().replace({ query: { perPage: 50 } })
    await expect.poll(ticked).toBe(25)
    expect(chosen()).toBe('25 selected')
    reads = []
    await wrapper.get('thead button').trigger('click')
    await expect.poll(() => reads.length).toBe(1)
    await expect.poll(chosen).toBe('25 selected')
  }, 30_000)

  it('takes single entries out again, also on another page', async () => {
    const { button, press, tick, next, chosen } = await mounted()
    await tick(1)
    await press('Select all 480')
    await expect.poll(chosen).toBe('480 selected, 455 not on this page')
    await tick(2, false)
    await next()
    await tick(4, false)
    expect(chosen()).toBe('478 selected, 454 not on this page')
    expect(button('Select all 480')).toBeDefined()
  }, 30_000)

  it('puts them in the order of their names, whatever their ids are', async () => {
    const all = items
    items = (offset, limit) =>
      all(offset, limit).map((entry) => ({ ...entry, title: `Note ${COUNT_DOWN - Number(String(entry.id).slice(1))}` }))
    const { press, tick, chosen } = await mounted()
    await tick(3)
    await press('Select all 480')
    await expect.poll(chosen).toBe('480 selected, 455 not on this page')
    await press('Publish')
    const listed = () =>
      [...document.querySelectorAll('.collection-publish__list .ui-reference-list__label')]
        .slice(0, 5)
        .map((node) => node.textContent)
    await expect.poll(listed).toEqual(['Note 477', 'Note 0', 'Note 1', 'Note 2', 'Note 3'])
  }, 30_000)

  it('stops reading on Escape and leaves the choice as it was', async () => {
    const { press, button, tick, chosen, escape, spoken } = await mounted()
    await tick(1)
    await tick(2)
    const open = gate()
    await press('Select all 480')
    await expect.poll(() => button(/of 480/)).toBeDefined()
    await escape()
    open()
    expect(button('Select all 480')).toBeDefined()
    expect(chosen()).toBe('2 selected')
    expect(spoken.at(-1)).toBe('Selecting stopped. 2 selected')
    await new Promise((resolve) => setTimeout(resolve, 60))
    expect(chosen()).toBe('2 selected')
  }, 30_000)

  it('stops reading when the choice is cleared, and chooses nothing afterwards', async () => {
    const { press, button, bar, tick, spoken } = await mounted()
    await tick(1)
    const open = gate()
    await press('Select all 480')
    await expect.poll(() => button(/of 480/)).toBeDefined()
    await bar().get('.ui-bulkbar__clear').trigger('click')
    open()
    await new Promise((resolve) => setTimeout(resolve, 60))
    expect(bar().exists()).toBe(false)
    expect(spoken).not.toContain('480 selected')
  }, 30_000)

  it('leaves out what was unticked while it read', async () => {
    const { press, button, tick, chosen } = await mounted()
    await tick(1)
    await tick(2)
    const open = gate()
    await press('Select all 480')
    await expect.poll(() => button(/of 480/)).toBeDefined()
    await tick(2, false)
    open()
    await expect.poll(chosen).toBe('479 selected, 455 not on this page')
  }, 30_000)

  it('keeps the choice when reading fails, says why, and reads again on request', async () => {
    const { press, tick, chosen, alert } = await mounted()
    await tick(1)
    failing = (offset) => offset === 199
    await press('Select all 480')
    await expect.poll(() => alert().exists()).toBe(true)
    expect(alert().text()).toContain(
      'The remaining entries could not be loaded. The one selected before stays selected.',
    )
    expect(chosen()).toBe('1 selected')

    failing = () => false
    expect(alert().text()).toContain(en['reason.serverError'])
    expect(alert().text()).toContain(`Fix: ${en['reason.details.editor']}`)
    await alert()
      .findAll('button')
      .find((node) => node.text() === en['common.retry'])
      ?.trigger('click')
    await expect.poll(chosen).toBe('480 selected, 455 not on this page')
    expect(alert().exists()).toBe(false)
  }, 30_000)

  it('puts focus back on the row ticked last when the message with its button goes', async () => {
    const { wrapper, press, tick, alert } = await mounted()
    await tick(3)
    items = (offset, limit) => {
      if (limit === 200) throw createError({ statusCode: 500 })
      return Array.from({ length: limit }, (_, n) => row(offset + n))
    }
    await press('Select all 480')
    await expect.poll(() => alert().exists()).toBe(true)
    gate()
    const retry = alert()
      .findAll('button')
      .find((node) => node.text() === en['common.retry'])
    retry?.element.focus()
    await retry?.trigger('click')
    await expect
      .poll(() => document.activeElement === wrapper.get('tbody tr:nth-child(3) input[type="checkbox"]').element)
      .toBe(true)
  }, 30_000)

  it('says how many entries it chose when the list kept changing under it', async () => {
    const { press, tick, chosen, alert } = await mounted()
    await tick(1)
    items = (offset, limit) =>
      Array.from({ length: Math.max(0, Math.min(limit, count - offset)) }, (_, n) =>
        row(Math.max(offset === 0 ? 0 : offset - 2, 0) + n),
      )
    await press('Select all 480')
    await expect.poll(() => alert().exists()).toBe(true)
    expect(alert().text()).toContain(
      'The list changed while its entries were being selected. 478 of 480 entries were selected.',
    )
    expect(alert().text()).toContain('Fix: Choose “Select all 480” again.')
    expect(chosen()).toBe('478 selected, 453 not on this page')
  }, 30_000)

  it('names the limit instead of offering what a job would refuse', async () => {
    count = 2300
    const { bar, button, tick } = await mounted()
    await tick(1)
    expect(button(/Select all/)).toBeUndefined()
    expect(bar().get('.ui-bulkbar__note').text()).toBe(
      '“Select all” is not possible: the list has 2,300 entries, a job takes at most 1,000.Fix: Narrow the list with the search, or work in parts of at most 1,000 entries.',
    )
    holdSystemManager(true)
    await tick(2)
    expect(bar().get('.ui-bulkbar__note').text()).toContain('or raise maxEntries of bulk-default')
  }, 30_000)

  it('goes by the limit of the site and stops as soon as the list turns out to be longer', async () => {
    schema.bulkMaxEntries = 480
    const { bar, press, button, tick, chosen } = await mounted()
    await tick(1)
    count = 481
    await press('Select all 480')
    await expect.poll(() => bar().find('.ui-bulkbar__note').exists()).toBe(true)
    expect(bar().get('.ui-bulkbar__note').text()).toContain('the list has 481 entries, a job takes at most 480.')
    expect(button(/Select all/)).toBeUndefined()
    expect(chosen()).toBe('1 selected')
    expect(reads.filter(({ sort }) => sort === 'id')).toHaveLength(1)
  }, 30_000)

  it.each([
    [
      'the server states no limit',
      () => {
        schema.bulkMaxEntries = undefined
      },
    ],
    [
      'no action runs as a job',
      () => {
        schema.collections = [{ ...notes, bulk: {} }]
      },
    ],
    [
      'only the trash starts jobs',
      () => {
        schema.collections = [{ ...notes, bulk: { restore: start('restore') } }]
      },
    ],
  ])(
    'offers nothing where %s',
    async (_, arrange) => {
      arrange()
      const { bar, button, tick } = await mounted()
      await tick(1)
      expect(button(en['list.bulkDelete'])).toBeDefined()
      expect(button(/Select all/)).toBeUndefined()
      expect(bar().find('.ui-bulkbar__note').exists()).toBe(false)
    },
    30_000,
  )

  it('goes by the start route of each step where the collection has a workflow, also of one named like another action', async () => {
    const step = (name: string, bulk?: ReturnType<typeof start>) => ({
      name,
      from: ['draft'],
      to: 'published',
      comment: 'none' as const,
      run: { method: 'POST' as const, path: `/admin/notes/:id/transitions/${name}` },
      ...(bulk === undefined ? {} : { bulk }),
    })
    schema.collections = [
      {
        ...notes,
        transitions: [step('approve', start('transition-approve')), step('delete')],
        bulk: { delete: jobs.delete },
      },
    ]
    const { bar, button, press, tick, chosen } = await mounted()
    await tick(1)
    await press('Select all 480')
    await expect.poll(chosen).toBe('480 selected, 455 not on this page')
    const disabled = () =>
      bar()
        .findAll('[data-bulk-key]')
        .filter((node) => node.attributes('disabled') !== undefined)
        .map((node) => node.attributes('data-bulk-key'))
    expect(disabled()).toEqual(['step:delete'])

    schema.collections = [{ ...notes, transitions: [step('approve', start('transition-approve'))], bulk: undefined }]
    await nextTick()
    expect(disabled()).toEqual(['delete'])
    await tick(1, false)
    expect(button(/Select all/)).toBeDefined()
  }, 30_000)

  it('takes no more entries into an action that runs in the tab than the largest page holds', async () => {
    schema.collections = [{ ...notes, bulk: { publish: jobs.publish, unpublish: jobs.unpublish } }]
    const { bar, button, head, next, tick, names } = await mounted()
    await useRouter().replace({ query: { perPage: 200 } })
    await expect.poll(() => names().length, { timeout: 5000 }).toBe(200)
    await head().setValue(true)
    expect(bar().find('.ui-bulkbar__note').exists()).toBe(false)
    await next()
    await tick(1)
    expect(bar().get('.ui-bulkbar__note').text()).toBe(
      'At most 200 entries at once are possible for “Delete”, because the action runs in this tab. 201 are selected.Fix: Select fewer entries.',
    )
    expect(button('Delete')?.attributes('disabled')).toBeDefined()
    expect(button('Publish')?.attributes('disabled')).toBeUndefined()
  }, 30_000)

  it('starts no job for more than one job takes, and says how many to take out', async () => {
    schema.bulkMaxEntries = 40
    schema.collections = [{ ...notes, bulk: { publish: jobs.publish, unpublish: jobs.unpublish } }]
    const { bar, button, head, next, tick } = await mounted()
    await head().setValue(true)
    expect(bar().get('.ui-bulkbar__note').text()).toContain('“Select all” is not possible')
    await next()
    await head().setValue(true)
    expect(bar().get('.ui-bulkbar__note').text()).toBe(
      'A job takes at most 40 entries. 50 are selected.Fix: Take out at least 10 and handle them in another job.',
    )
    expect(
      ['Publish', 'Unpublish', 'Delete'].map((name) => button(name)?.attributes('disabled') === undefined),
    ).toEqual([false, false, true])
    for (let n = 1; n <= 10; n += 1) await tick(n, false)
    expect(button('Publish')?.attributes('disabled')).toBeUndefined()
  }, 30_000)

  it('counts the entries a list of working copies leaves out as no change of it', async () => {
    const { wrapper, press, tick, chosen, button, alert } = await mounted()
    await wrapper.get('[data-test="working-copy-filter"]').trigger('click')
    await expect.poll(() => wrapper.get('.list__page').text()).toContain('130 total')
    await tick(1)
    await press('Select all 130')
    await expect.poll(chosen).toBe('129 selected, 104 not on this page')
    expect(button(/Select all/)).toBeUndefined()
    expect(alert().exists()).toBe(false)
  }, 30_000)

  it('has nothing to add once a search shows every match, and drops a reading the search overtakes', async () => {
    const { wrapper, press, button, bar, tick, chosen } = await mounted()
    await tick(1)
    const open = gate()
    await press('Select all 480')
    await expect.poll(() => button(/of 480/)).toBeDefined()
    await wrapper.get('input[type="search"]').setValue('note 1')
    open()
    await expect
      .poll(() => wrapper.get('.list__sr-status').text(), { timeout: 5000 })
      .toBe('111 matches across all pages')
    expect(bar().exists()).toBe(false)
    await tick(1)
    expect(chosen()).toBe('1 selected')
    expect(button(/Select all/)).toBeUndefined()
  }, 30_000)

  it('starts the job with the version and the name each entry was read with', async () => {
    schema.locales = { all: ['en', 'de'], primary: 'en', prefixPrimary: false }
    const all = items
    items = (offset, limit) =>
      all(offset, limit).map((entry) =>
        reads.at(-1)?.locale === 'de' && entry.id === 'n0300' ? { ...entry, title: null } : entry,
      )
    let sent: { selection: { entries: { id: string; updatedAt: number }[] } } | undefined
    const job: BulkJob = {
      id: 'j1',
      action: 'delete',
      collection: 'notes',
      body: {},
      query: {},
      total: 480,
      done: 0,
      failed: 0,
      open: 480,
      retryable: 0,
      state: 'running',
    }
    onTestFinished(
      registerEndpoint('/api/admin/notes/bulk/publish', {
        method: 'POST',
        handler: async (event) => {
          sent = await readBody(event)
          return job
        },
      }),
    )
    onTestFinished(registerEndpoint('/api/admin/notes/n0300', { method: 'GET', handler: () => row(300) }))
    const { bar, press, tick, chosen } = await mounted('de')
    await tick(1)
    await press('Select all 480')
    await expect.poll(chosen).toBe('480 selected, 455 not on this page')
    await press('Publish')
    await expect.poll(() => document.querySelector('[role="dialog"]')?.textContent ?? '').toContain('Note 99')
    const confirm = [...document.querySelectorAll<HTMLButtonElement>('[role="dialog"] button')].find((node) =>
      node.textContent?.trim().startsWith('Publish'),
    )
    confirm?.click()
    await expect.poll(() => sent?.selection.entries.length).toBe(480)
    expect(sent?.selection.entries[300]).toEqual({ id: 'n0300', updatedAt: 1300 })
    expect(useBulkJobs().origin('j1')?.names).toMatchObject({ n0300: 'Note 300' })
    await expect.poll(() => bar().exists()).toBe(false)
  }, 20_000)
})
