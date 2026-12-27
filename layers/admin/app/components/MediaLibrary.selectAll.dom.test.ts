import { mockNuxtImport, mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { getQuery, readBody, setResponseStatus } from 'h3'
import { afterEach, beforeEach, describe, expect, it, onTestFinished } from 'vitest'
import { computed, nextTick, reactive } from 'vue'
import { boundaryCast } from '#kestrel/cast'
import { en } from '#kestrel-admin/i18n/en'
import type { AdminSchema, BulkJob, MediaItem, ReferenceTo } from '#kestrel-admin/types/api'
import { chooseOption } from '../utils/__fixtures__/select'
import { clearBulkJobs, useBulkJobs } from '../composables/useBulkJobs'
import { useToast } from '../composables/useToast'
import { holdSystemManager } from '../utils/reason-text'
import MediaLibrary from './MediaLibrary.vue'

const capabilities: AdminSchema['capabilities'] = {
  listMediaFolders: { method: 'GET', path: '/media/folders' },
  listMedia: { method: 'GET', path: '/media', maxLimit: 200 },
  updateMedia: { method: 'PATCH', path: '/media/:id' },
  renameMediaFolder: { method: 'PATCH', path: '/media/folders/*path' },
  deleteMedia: { method: 'DELETE', path: '/media/:id' },
  deleteMediaFolder: { method: 'DELETE', path: '/media/folders/*path' },
  trashMedia: { method: 'POST', path: '/media/trash' },
  trashMediaFolder: { method: 'POST', path: '/media/trash/folders/*path' },
  listBulkJobs: { method: 'GET', path: '/admin/bulk-jobs' },
  mediaReferrersMany: { method: 'GET', path: '/admin/references/to/media' },
}
const jobs = {
  move: { method: 'POST' as const, path: '/admin/media/bulk/move' },
  delete: { method: 'POST' as const, path: '/admin/media/bulk/delete' },
}
const schema = reactive<AdminSchema>({
  locales: { all: ['en'], primary: 'en', prefixPrimary: false },
  collections: [],
  features: ['bulk', 'references'],
  capabilities,
  mediaTrash: true,
  mediaBulk: jobs,
  bulkMaxEntries: 1000,
})
mockNuxtImport('useSchema', () => () => ({
  schema: computed(() => schema),
  error: computed(() => null),
  load: () => Promise.resolve('ok' as const),
  refresh: () => Promise.resolve('ok' as const),
  clear: () => {},
}))

const media = (n: number, folder = ''): MediaItem => ({
  id: `f${String(n).padStart(4, '0')}`,
  filename: `picture-${n}.jpg`,
  folder,
  contentType: 'image/jpeg',
  size: 10,
  path: `/media/f${n}/picture.jpg`,
  available: true,
  createdAt: n,
  updatedAt: 1000 + n,
  provenance: { origin: 'human' },
  textOrigin: { alt: null, description: null, title: null },
  width: null,
  height: null,
  alt: null,
  title: null,
  description: null,
  variants: [],
  variantCounts: { done: 0, pending: 0, error: 0, failed: 0 },
  focus: null,
  framing: { focus: null, crops: {}, width: null, height: null, ratios: [] },
})
const running = (over: Partial<BulkJob>): BulkJob => ({
  id: 'j1',
  action: 'move',
  collection: 'media',
  body: {},
  query: {},
  total: 480,
  done: 0,
  failed: 0,
  open: 480,
  retryable: 0,
  state: 'running',
  ...over,
})
const page: ReferenceTo = { type: 'pages', id: 'p1', fields: ['hero'] }
const text = (key: keyof typeof en, params: Record<string, string | number> = {}) =>
  Object.entries(params).reduce<string>((s, [k, v]) => s.replace(`{${k}}`, String(v)), en[key])

describe('choosing every file of the media library', () => {
  let count = 480
  let growing = 0
  let lost = 0
  let inFolder = 30
  let queries: Record<string, unknown>[] = []
  let sent: { path: string; body: Record<string, unknown> }[] = []
  let gates: Promise<void>[] = []
  let failing: (offset: number) => boolean
  let used: (id: string) => boolean
  let lookups = 0
  let lookupFails: () => boolean
  let held: Promise<void> | null = null
  let refuse: string | null = null

  beforeEach(async () => {
    count = 480
    growing = 0
    lost = 0
    inFolder = 30
    queries = []
    sent = []
    gates = []
    failing = () => false
    used = () => false
    lookups = 0
    lookupFails = () => false
    held = null
    refuse = null
    Object.assign(schema, { mediaBulk: jobs, bulkMaxEntries: 1000, mediaTrash: true, capabilities })
    useToast().clear()
    localStorage.removeItem('kestrel-media-view')
    await useRouter().replace({ query: {} })
    const boom = { error: 'boom', code: 'INTERNAL', retryable: false }
    const receive = (path: string, answer: (body: Record<string, unknown>) => unknown) => {
      onTestFinished(
        registerEndpoint(`/api${path}`, {
          method: 'POST',
          handler: async (event) => {
            const body = boundaryCast<Record<string, unknown>>(await readBody(event), 'json')
            sent.push({ path, body })
            if (refuse === null) return answer(body)
            setResponseStatus(event, 409)
            return { error: 'raw', code: 'CONFLICT', retryable: false, step: 'bulk.start', details: { reason: refuse } }
          },
        }),
      )
    }
    onTestFinished(registerEndpoint('/api/limits', { method: 'GET', handler: () => ({ maxUploadBytes: null }) }))
    onTestFinished(
      registerEndpoint('/api/media/folders', {
        method: 'GET',
        handler: () => [
          { folder: 'travel', count: 30 },
          { folder: 'press', count: 0 },
        ],
      }),
    )
    onTestFinished(
      registerEndpoint('/api/media', {
        method: 'GET',
        handler: async (event) => {
          const query = getQuery(event)
          const { offset = 0, limit = 25, folder = '', sort } = query
          queries.push(query)
          if (sort === 'createdAt') await gates.shift()
          if (failing(Number(offset))) {
            setResponseStatus(event, 500)
            return boom
          }
          const total =
            folder === '' ? count + (sort === 'createdAt' ? growing : 0) : folder === 'travel' ? inFolder : 0
          return {
            items: Array.from(
              {
                length: Math.max(
                  0,
                  Math.min(Number(limit), total - (sort === 'createdAt' ? lost : 0) - Number(offset)),
                ),
              },
              (_, n) => media(Number(offset) + n + (folder === '' ? 0 : 5000), String(folder)),
            ),
            total,
          }
        },
      }),
    )
    onTestFinished(
      registerEndpoint('/api/admin/references/to/media', {
        method: 'GET',
        handler: async (event) => {
          lookups++
          await held
          if (lookupFails()) {
            setResponseStatus(event, 500)
            return boom
          }
          const ids = String(getQuery(event).ids ?? '')
            .split(',')
            .filter(Boolean)
          return {
            referrers: Object.fromEntries(ids.filter(used).map((id) => [id, [page]])),
            refusals: Object.fromEntries(
              ids.map((id) => [
                id,
                used(id) ? [{ reason: 'reference', step: 'references.guard:media', type: 'pages', id: 'p1' }] : [],
              ]),
            ),
          }
        },
      }),
    )
    receive('/media/trash', ({ ids }) => ({ ids, skipped: [], unchanged: [], trashVersions: {} }))
    receive('/admin/media/bulk/move', () => running({ action: 'move', body: { folder: 'travel' } }))
    receive('/admin/media/bulk/delete', () => running({ action: 'delete' }))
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

  async function mounted(props: Record<string, unknown> = {}) {
    const wrapper = await mountSuspended(MediaLibrary, { props, attachTo: document.body })
    onTestFinished(() => wrapper.unmount())
    await expect.poll(() => wrapper.findAll('[data-test^="file-"]').length).toBe(25)
    const spoken: string[] = []
    const region = wrapper.get<HTMLElement>(
      '.media-library__main > .ui-live-status, .media-library__main > [role="status"]',
    ).element
    const watching = new MutationObserver(() => {
      spoken.push(region.textContent ?? '')
    })
    watching.observe(region, { childList: true, characterData: true, subtree: true })
    onTestFinished(() => watching.disconnect())
    const bar = () => wrapper.find('[data-test="media-selection-bar"]')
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
    const box = (name: string) =>
      wrapper
        .findAll<HTMLInputElement>('input[type="checkbox"]')
        .find((node) => node.attributes('aria-label') === text('media.selection.selectItem', { name }))
    return {
      wrapper,
      spoken,
      bar,
      button,
      press,
      tick: async (name: string, on = true) => {
        const node = box(name)
        expect(node, `a checkbox for ${name}`).toBeDefined()
        await node?.setValue(on)
      },
      chosen: () => bar().find('.ui-selection-count').text(),
      ticked: () =>
        wrapper.findAll<HTMLInputElement>('input[data-item-check]').filter((node) => node.element.checked).length,
      next: async () => {
        await wrapper.findAll('.list__pager button')[1]?.trigger('click')
        await expect.poll(() => wrapper.find('[data-test="file-f0025"]').exists()).toBe(true)
      },
      dialog: () => document.body.querySelector('.ui-dialog__content'),
      choose: (label: string) => {
        Array.from(document.body.querySelectorAll<HTMLButtonElement>('.ui-dialog__content button'))
          .find((node) => node.textContent?.trim() === label)
          ?.click()
      },
      escape: async () => {
        document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
        await nextTick()
      },
    }
  }

  const all = 'Select all 480 files'

  it('reads the files that are not shown, as the list is filtered, says how far it is, and chooses all of them', async () => {
    const { bar, button, press, tick, chosen, spoken, ticked } = await mounted()
    await tick('picture-0.jpg')
    expect(bar().get('.ui-bulkbar__head').text()).toBe(`1 selected${all}`)
    gate()()
    const third = gate()
    queries = []
    await press(all)
    await expect.poll(() => button(/of 480/)?.text()).toBe('200 of 480')
    expect(button('Delete')?.attributes('disabled')).toBeDefined()
    third()
    await expect.poll(chosen).toBe('480 selected, 455 not on this page')

    expect(
      queries.map(({ offset, limit, sort, folder, locale }) => [Number(offset), Number(limit), sort, folder, locale]),
    ).toEqual([
      [0, 200, 'createdAt', '', 'en'],
      [199, 200, 'createdAt', '', 'en'],
      [398, 200, 'createdAt', '', 'en'],
    ])
    expect(ticked()).toBe(25)
    expect(button(/files/)).toBeUndefined()
    expect(bar().element.contains(document.activeElement)).toBe(true)
    expect(spoken).toEqual(['1 selected', '480 selected, 455 not on this page'])
  }, 15_000)

  it('keeps the choice while the pages, their size and the order change', async () => {
    const { wrapper, tick, next, chosen, ticked } = await mounted()
    await tick('picture-0.jpg')
    await tick('picture-1.jpg')
    await next()
    expect([chosen(), ticked()]).toEqual(['2 selected, not on this page', 0])
    await tick('picture-30.jpg')
    expect(chosen()).toBe('3 selected, 2 not on this page')
    await wrapper.findAll('.list__pager button')[0]?.trigger('click')
    await expect.poll(ticked).toBe(2)
    expect(chosen()).toBe('3 selected, 1 not on this page')
  }, 15_000)

  it('lets go of the choice when the folder, the search or a filter changes, and says so', async () => {
    const { wrapper, tick, bar, spoken } = await mounted()
    await tick('picture-0.jpg')
    await wrapper.get('input[type="search"]').setValue('picture')
    await expect.poll(() => bar().exists()).toBe(false)
    expect(spoken.at(-1)).toBe(en['media.selection.cleared'])
    await wrapper.get('input[type="search"]').setValue('')
    await expect
      .poll(
        () => wrapper.find('[data-test="folder-travel"]').exists() && wrapper.find('[data-test="file-f0001"]').exists(),
      )
      .toBe(true)

    await tick('picture-1.jpg')
    await useRouter().push({ query: { folder: 'travel' } })
    await expect.poll(() => wrapper.find('[data-test="file-f5000"]').exists()).toBe(true)
    expect(bar().exists()).toBe(false)
  }, 15_000)

  it('stops reading on Escape and leaves the choice as it was', async () => {
    const { press, button, tick, chosen, escape, spoken } = await mounted()
    await tick('picture-0.jpg')
    await tick('picture-1.jpg')
    const open = gate()
    await press(all)
    await expect.poll(() => button(/of 480/)).toBeDefined()
    await escape()
    open()
    expect(button(all)).toBeDefined()
    expect(chosen()).toBe('2 selected')
    expect(spoken.at(-1)).toBe('Selecting stopped. 2 selected')
  }, 15_000)

  it.each([
    [
      'the folder is let go of',
      async ({ tick }: Awaited<ReturnType<typeof mounted>>) => {
        await tick('travel', false)
      },
    ],
    [
      'another folder is opened',
      async () => {
        await useRouter().push({ query: { folder: 'travel' } })
      },
    ],
    [
      'a search begins',
      async ({ wrapper }: Awaited<ReturnType<typeof mounted>>) => {
        await wrapper.get('input[type="search"]').setValue('picture')
      },
    ],
  ])(
    'stops reading for a choice of a folder alone once %s',
    async (_, leave) => {
      const view = await mounted()
      await view.tick('travel')
      const open = gate()
      await view.press(all)
      await expect.poll(() => view.button(/of 480/)).toBeDefined()
      const read = () => queries.filter(({ sort }) => sort === 'createdAt').length
      await leave(view)
      expect(view.bar().exists()).toBe(false)
      open()
      await new Promise((resolve) => {
        setTimeout(resolve, 300)
      })
      expect(view.bar().exists()).toBe(false)
      expect(read()).toBe(1)
    },
    15_000,
  )

  it('adds the files to a chosen folder, and stops for a file and a folder alike when another folder opens', async () => {
    const { tick, press, chosen, button, bar } = await mounted()
    await tick('travel')
    await press(all)
    await expect.poll(chosen).toBe('481 selected, 455 not on this page')
    await tick('picture-0.jpg', false)
    const open = gate()
    await press(all)
    await expect.poll(() => button(/of 480/)).toBeDefined()
    await useRouter().push({ query: { folder: 'travel' } })
    open()
    await new Promise((resolve) => {
      setTimeout(resolve, 300)
    })
    expect(bar().exists()).toBe(false)
  }, 15_000)

  it('says that the choice stays when only a folder is chosen and the files cannot be read', async () => {
    const { wrapper, press, tick, chosen } = await mounted()
    await tick('travel')
    failing = (offset) => offset === 398
    await press(all)
    await expect.poll(() => wrapper.find('[data-test="media-select-notice"]').exists()).toBe(true)
    expect(wrapper.get('[data-test="media-select-notice"]').text()).toContain(
      'The remaining files could not be loaded. The selection stays as it was.',
    )
    expect(chosen()).toBe('1 selected')
  }, 15_000)

  it('keeps the choice and says why when the files cannot be read, and reads them again', async () => {
    const { wrapper, press, tick, chosen } = await mounted()
    await tick('picture-0.jpg')
    failing = (offset) => offset === 398
    await press(all)
    const alert = () => wrapper.find('[data-test="media-select-notice"]')
    await expect.poll(() => alert().exists()).toBe(true)
    expect(alert().text()).toContain(en['reason.mediaSelection.read-failed'])
    expect(chosen()).toBe('1 selected')
    failing = () => false
    await alert()
      .findAll('button')
      .find((node) => node.text() === en['common.retry'])
      ?.trigger('click')
    await expect.poll(chosen).toBe('480 selected, 455 not on this page')
    expect(alert().exists()).toBe(false)
  }, 15_000)

  it('offers it only where moving or deleting runs as a job, and the server names its limit', async () => {
    const { tick, button } = await mounted()
    await tick('picture-0.jpg')
    expect(button(all)).toBeDefined()
    schema.bulkMaxEntries = undefined
    await nextTick()
    expect(button(all)).toBeUndefined()
    Object.assign(schema, { bulkMaxEntries: 1000, mediaBulk: { move: jobs.move } })
    await nextTick()
    expect(button(all)).toBeDefined()
    schema.mediaBulk = undefined
    await nextTick()
    expect(button(all)).toBeUndefined()
  }, 15_000)

  it('names the limit and what to do where the list has more files than a job takes', async () => {
    schema.bulkMaxEntries = 300
    const { tick, bar, button } = await mounted()
    await tick('picture-0.jpg')
    expect(button(all)).toBeUndefined()
    expect(bar().text()).toContain(text('reason.mediaSelection.too-many-hits', { hits: 480, most: 300 }))
    expect(bar().text()).toContain(text('reason.mediaSelection.too-many-hits.fix', { most: 300 }))
  }, 15_000)

  it('checks the use of every file where only the unused ones are listed, and chooses those', async () => {
    used = (id) => Number(id.slice(1)) % 10 !== 0
    const { wrapper, tick, press, chosen, button } = await mounted()
    await chooseOption(wrapper.get('[data-test="media-usage-filter"]').element, en['media.usage.filterUnused'])
    await tick('picture-0.jpg')
    lookups = 0
    await press(en['media.selection.selectAllUnused'])
    await expect.poll(chosen).toBe('48 selected, 45 not on this page')
    expect(lookups).toBe(3)
    expect(button(/Select all/)?.text()).not.toBe(en['media.selection.selectAllUnused'])
  }, 15_000)

  it('keeps the button it names where the list lost files while a filter by use was applied to all of them', async () => {
    const { wrapper, tick, press, button } = await mounted()
    await chooseOption(wrapper.get('[data-test="media-usage-filter"]').element, en['media.usage.filterUnused'])
    await tick('picture-0.jpg')
    lost = 10
    await press(en['media.selection.selectAllUnused'])
    await expect.poll(() => wrapper.find('[data-test="media-select-notice"]').exists()).toBe(true)
    expect(wrapper.get('[data-test="media-select-notice"]').text()).toContain(en['media.selection.selectAllUnused'])
    expect(button(en['media.selection.selectAllUnused'])).toBeDefined()
  }, 15_000)

  it.each([
    ['', () => 'reason.mediaSelection.too-many-hits' as const, all],
    ['unused', () => 'reason.mediaSelection.too-many-sifted' as const, en['media.selection.selectAllUnused']],
  ])(
    'says why it stopped where the list passes the limit while it is read, filter by use "%s"',
    async (filter, reason, label) => {
      schema.bulkMaxEntries = 500
      const { wrapper, tick, press, bar, button, chosen, spoken } = await mounted()
      if (filter !== '')
        await chooseOption(wrapper.get('[data-test="media-usage-filter"]').element, en['media.usage.filterUnused'])
      await tick('picture-0.jpg')
      growing = 21
      await press(label)
      const message = text(reason(), { hits: 501, most: 500 })
      await expect.poll(() => bar().text()).toContain(message)
      expect(bar().text()).toContain(text(`${reason()}.fix`, { most: 500 }))
      expect(button(label)).toBeUndefined()
      expect(chosen()).toBe('1 selected')
      expect(spoken.at(-1)).toBe(`Selecting stopped. 1 selected. ${message}`)
    },
    15_000,
  )

  it('chooses nothing by a use it could not check', async () => {
    const { wrapper, tick, press, chosen } = await mounted()
    await chooseOption(wrapper.get('[data-test="media-usage-filter"]').element, en['media.usage.filterUnused'])
    await tick('picture-0.jpg')
    lookupFails = () => true
    await press(en['media.selection.selectAllUnused'])
    await expect.poll(() => wrapper.find('[data-test="media-select-notice"]').exists()).toBe(true)
    expect(chosen()).toBe('1 selected')
  }, 15_000)

  it('asks before files of other pages go to the trash, says how many they are, and moves exactly those', async () => {
    used = (id) => id === 'f0003' || id === 'f0401'
    const { tick, press, chosen, dialog, choose, bar } = await mounted()
    await tick('picture-0.jpg')
    await press(all)
    await expect.poll(chosen).toBe('480 selected, 455 not on this page')
    await tick('picture-2.jpg', false)
    await press('Delete')
    await expect.poll(() => dialog()?.textContent).toContain('Delete 479 files?')
    expect(dialog()?.textContent).toContain(text('media.facts.elsewhere_other', { n: 455, total: 479 }))
    await expect.poll(() => dialog()?.textContent).toContain(text('media.facts.used_other', { n: 2, total: 479 }))
    choose('Delete 479 files')
    await expect.poll(() => sent.length).toBe(3)
    const ids = sent.flatMap(({ body }) => boundaryCast<string[]>(body.ids, 'json'))
    expect(new Set(ids).size).toBe(479)
    expect(ids).not.toContain('f0002')
    await expect.poll(() => bar().exists()).toBe(false)
  }, 20_000)

  it('opens the dialog at once where files of other pages go to the trash, and waits with the button for the check', async () => {
    const { tick, press, chosen, dialog } = await mounted()
    await tick('picture-0.jpg')
    await press(all)
    await expect.poll(chosen).toBe('480 selected, 455 not on this page')
    let answer = (): void => {}
    held = new Promise((resolve) => {
      answer = resolve
    })
    await press('Delete')
    await expect.poll(() => dialog()?.textContent).toContain(en['media.remove.checking'])
    const confirm = () => dialog()?.querySelector<HTMLButtonElement>('[data-test="remove-confirm"]')
    expect(confirm()?.disabled).toBe(true)
    answer()
    await expect.poll(() => confirm()?.disabled).toBe(false)
    expect(sent).toEqual([])
  }, 20_000)

  it('counts the files whose use could not be checked as possibly affected', async () => {
    const { tick, press, chosen, dialog } = await mounted()
    await tick('picture-0.jpg')
    await press(all)
    await expect.poll(chosen).toBe('480 selected, 455 not on this page')
    const from = lookups
    lookupFails = () => lookups - from === 3
    await press('Delete')
    await expect
      .poll(() => dialog()?.textContent)
      .toContain(text('media.remove.unverifiedCountPlural', { n: 80 }).slice(0, -1))
  }, 20_000)

  it('deletes for good as one job where there is no trash, without the files that are in use', async () => {
    schema.mediaTrash = undefined
    used = (id) => id === 'f0003'
    const { tick, press, chosen, dialog, choose, bar } = await mounted()
    await tick('picture-0.jpg')
    await press(all)
    await expect.poll(chosen).toBe('480 selected, 455 not on this page')
    await press('Delete')
    await expect.poll(() => dialog()?.textContent).toContain(text('media.remove.someInUseOne', { total: 480 }))
    expect(dialog()?.textContent).toContain(en['media.deleteHint'])
    expect(dialog()?.querySelector('.ui-dialog__title')?.textContent).toBe('Delete 479 unused files permanently?')
    choose('Delete 479 unused files permanently')
    await expect.poll(() => sent.map(({ path }) => path)).toEqual(['/admin/media/bulk/delete'])
    const { entries } = boundaryCast<{ entries: { id: string }[] }>(sent[0]?.body.selection, 'json')
    expect(entries).toHaveLength(479)
    expect(entries.map(({ id }) => id)).not.toContain('f0003')
    await expect.poll(() => bar().exists()).toBe(false)
    expect(dialog()).toBeNull()
    expect(useBulkJobs().origin('j1')?.names).toMatchObject({ f0479: 'picture-479.jpg' })
  }, 20_000)

  it('starts no job where a chosen folder holds more than the dialog counted, and asks again', async () => {
    schema.mediaTrash = undefined
    const { tick, press, chosen, dialog, choose } = await mounted()
    await tick('picture-0.jpg')
    await press(all)
    await expect.poll(chosen).toBe('480 selected, 455 not on this page')
    await press('Add 2 folders to the selection')
    await press('Delete')
    const label = () => dialog()?.querySelector('.media-remove__recursive')?.textContent?.trim()
    await expect.poll(label).toBe('Also delete the contents of the folder “travel” (30\u00a0files)')
    inFolder = 31
    choose('Delete 480 files and 1 folder permanently')
    await expect.poll(label).toBe('Also delete the contents of the folder “travel” (31\u00a0files)')
    expect(dialog()?.textContent).toContain(en['media.remove.changedPlural'])
    expect(sent).toEqual([])
    choose('Delete 480 files and 1 folder permanently')
    await expect.poll(() => sent.map(({ path }) => path)).toEqual(['/admin/media/bulk/delete'])
  }, 20_000)

  it('says in the dialog why the server does not start the deletion, and keeps the choice', async () => {
    schema.mediaTrash = undefined
    refuse = 'too-many-jobs'
    const { tick, press, chosen, dialog, choose } = await mounted()
    await tick('picture-0.jpg')
    await press(all)
    await expect.poll(chosen).toBe('480 selected, 455 not on this page')
    await press('Delete')
    await expect
      .poll(() => dialog()?.querySelector<HTMLButtonElement>('[data-test="remove-confirm"]')?.disabled)
      .toBe(false)
    choose('Delete 480 files permanently')
    await expect.poll(() => dialog()?.textContent).toContain(en['reason.bulk.too-many-jobs'])
    expect(chosen()).toBe('480 selected, 455 not on this page')
  }, 20_000)

  it('blocks what takes fewer files than are chosen, says why, and leaves the trash open', async () => {
    schema.mediaBulk = { move: jobs.move }
    schema.mediaTrash = undefined
    const { tick, press, chosen, button, bar } = await mounted()
    await tick('picture-0.jpg')
    await press(all)
    await expect.poll(chosen).toBe('480 selected, 455 not on this page')
    expect([button('Move')?.attributes('disabled'), button('Delete')?.attributes('disabled')]).toEqual([undefined, ''])
    expect(bar().text()).toContain(
      text('reason.mediaSelection.too-many-here', { actions: '“Delete”', most: 200, n: 480 }),
    )
    schema.bulkMaxEntries = 300
    schema.mediaTrash = true
    await nextTick()
    expect([button('Move')?.attributes('disabled'), button('Delete')?.attributes('disabled')]).toEqual(['', undefined])
    expect(bar().text()).toContain(text('reason.mediaSelection.too-many-chosen', { most: 300, n: 480 }))
    expect(bar().text()).toContain(text('reason.mediaSelection.too-many-chosen.fix', { over: 180 }))
  }, 20_000)

  it('shows the bar beside the details of a single file only where more files can be chosen than the page shows', async () => {
    const narrow = window.matchMedia
    onTestFinished(() => {
      window.matchMedia = narrow
    })
    window.matchMedia = (media: string): MediaQueryList => ({
      matches: true,
      media,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false,
    })
    const { wrapper, tick, bar, button } = await mounted()
    await tick('picture-0.jpg')
    await expect.poll(() => wrapper.find('.media-detail').exists()).toBe(true)
    expect(button(all)).toBeDefined()
    schema.bulkMaxEntries = 300
    await nextTick()
    expect(bar().text()).toContain(text('reason.mediaSelection.too-many-hits', { hits: 480, most: 300 }))
    schema.mediaBulk = undefined
    await nextTick()
    expect(bar().exists()).toBe(false)
  }, 15_000)

  it('offers the folders by their number once every file of the page is chosen', async () => {
    const { tick, press, chosen, button } = await mounted()
    await tick('picture-0.jpg')
    expect(button('Select all 27 on this page')).toBeDefined()
    await press(all)
    await expect.poll(chosen).toBe('480 selected, 455 not on this page')
    expect(button(/on this page/)).toBeUndefined()
    await press('Add 2 folders to the selection')
    expect(chosen()).toBe('482 selected, 455 not on this page')
    expect(button(/folder/)).toBeUndefined()
    await tick('travel', false)
    expect(button('Add 1 folder to the selection')).toBeDefined()
  }, 15_000)

  it('leaves a picker as it is: no choice of all, and only the picks of the page act', async () => {
    const { tick, button, chosen, next, bar } = await mounted({ pick: true, multiple: true })
    await tick('picture-0.jpg')
    expect(button(all)).toBeUndefined()
    expect(chosen()).toBe(en['selection.countHere'])
    await next()
    expect(bar().exists()).toBe(false)
  }, 15_000)
})
