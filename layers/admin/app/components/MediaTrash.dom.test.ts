import { mockNuxtImport, mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { createError, getQuery, getRequestHeader, readBody, setResponseStatus } from 'h3'
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import { computed, nextTick } from 'vue'
import type { VueWrapper } from '@vue/test-utils'
import { boundaryCast } from '#kestrel/cast'
import { en } from '#kestrel-admin/i18n/en'
import type { AdminSchema, MediaTrashItem } from '#kestrel-admin/types/api'
import { notifyMediaChanged } from '../composables/useMediaChanges'
import MediaTrash from './MediaTrash.vue'
import { useSchema } from '#kestrel-admin/composables/useSchema'
import { useToast } from '#kestrel-admin/composables/useToast'
import { spyOnTimer } from '../utils/__fixtures__/timers'
import { serveReadablePages } from '../utils/__fixtures__/readable-pages'

const capabilities: AdminSchema['capabilities'] = {
  listMediaTrash: { method: 'GET', path: '/media/trash' },
  restoreMedia: { method: 'POST', path: '/media/trash/restore' },
  purgeMedia: { method: 'POST', path: '/media/trash/purge' },
  emptyMediaTrash: { method: 'POST', path: '/media/trash/empty' },
}
const schema: AdminSchema = {
  locales: { all: ['en'], primary: 'en', prefixPrimary: false },
  collections: [],
  features: [],
  capabilities: { ...capabilities },
}
mockNuxtImport('useSchema', () => () => ({
  schema: computed(() => schema),
  error: computed(() => null),
  load: () => Promise.resolve('ok' as const),
  clear: () => {},
}))

const DAY = 86_400_000

function trashedItem(id: string, filename: string, folder = ''): MediaTrashItem {
  const trashedAt = Date.now() - DAY
  return {
    id,
    filename,
    folder,
    contentType: 'image/png',
    size: 2048,
    path: null,
    trashedAt,
    expiresAt: trashedAt + 30 * DAY,
    createdAt: 1,
    updatedAt: 1,
    provenance: { origin: 'human' },
    textOrigin: { alt: null, description: null, title: null },
    width: null,
    height: null,
    alt: null,
    title: null,
    description: null,
  }
}

const text = (key: keyof typeof en, params: Record<string, string | number> = {}) =>
  Object.entries(params).reduce<string>((s, [k, v]) => s.replace(`{${k}}`, String(v)), en[key])

const unregisterAll: (() => void)[] = []
const posted: { path: string; body: unknown }[] = []
let items: MediaTrashItem[] = []
let gate: Promise<void> | null = null

function post(path: string, answer: (ids: string[]) => unknown) {
  unregisterAll.push(
    registerEndpoint(`/api${path}`, {
      method: 'POST',
      handler: async (event) => {
        const body = boundaryCast<{ ids?: string[] }>(await readBody(event), 'json')
        posted.push({ path, body })
        if (gate) await gate
        return answer(body.ids ?? items.map((item) => item.id))
      },
    }),
  )
}

beforeEach(async () => {
  posted.length = 0
  gate = null
  items = [trashedItem('f1', 'a.png', 'docs'), trashedItem('f2', 'b.png')]
  useToast().clear()
  schema.capabilities = { ...capabilities }
  unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => schema }))
  unregisterAll.push(
    registerEndpoint('/api/media/trash', { method: 'GET', handler: () => ({ items, total: items.length }) }),
  )
  post('/media/trash/restore', (ids) => {
    items = items.filter((item) => !ids.includes(item.id))
    return { ids, skipped: [], renamed: [], unchanged: [], trashVersions: {} }
  })
  post('/media/trash/purge', (ids) => {
    const kept: string[] = ids.filter((id) => id === 'f2')
    items = items.filter((item) => !ids.includes(item.id) || kept.includes(item.id))
    return { ids: ids.filter((id) => !kept.includes(id)), skipped: kept.map((id) => ({ id, reason: 'referenced' })) }
  })
  post('/media/trash/empty', (ids) => {
    items = []
    return { ids, skipped: [] }
  })
  await useSchema().load()
})

afterEach(() => {
  unregisterAll.splice(0).forEach((unregister) => unregister())
})

async function mountTrash() {
  const wrapper = await mountSuspended(MediaTrash, { attachTo: document.body })
  onTestFinished(() => wrapper.unmount())
  await vi.waitFor(() => expect(wrapper.findAll('tbody tr')).toHaveLength(items.length))
  return wrapper
}

async function select(wrapper: VueWrapper, name: string) {
  const box = wrapper
    .findAll<HTMLInputElement>('tbody input[type="checkbox"]')
    .find((b) => b.attributes('aria-label') === text('media.selection.selectItem', { name }))
  await box?.setValue(true)
}

const button = (wrapper: VueWrapper, label: string) =>
  wrapper.findAll('button').find((b) => b.text() === label || b.attributes('aria-label') === label)
const dialog = () => document.body.querySelector('.ui-dialog__content')
const dialogButton = (label: string) =>
  Array.from(document.body.querySelectorAll<HTMLButtonElement>('.ui-dialog__content button')).find(
    (b) => b.textContent?.trim() === label,
  )

describe('MediaTrash', () => {
  it('lists each item with its folder and when it is deleted for good', async () => {
    const delays = spyOnTimer('setInterval')
    const wrapper = await mountTrash()
    expect(delays()).toContain(60000)
    const first = wrapper.findAll('tbody tr')[0]
    expect(first?.text()).toContain('a.png')
    expect(first?.text()).toContain('docs')
    expect(first?.find('time').text()).toBe(new Intl.RelativeTimeFormat('en', { numeric: 'auto' }).format(29, 'day'))
    expect(wrapper.findAll('tbody tr')[1]?.text()).toContain(en['media.topLevel'])
  })

  it('has no dates for an account that does not see them, and restores as usual', async () => {
    items = items.map(({ trashedAt: _trashedAt, expiresAt: _expiresAt, ...seen }) =>
      boundaryCast<MediaTrashItem>(seen, 'json'),
    )
    const wrapper = await mountTrash()

    expect(wrapper.findAll('thead th').map((cell) => cell.text())).toEqual([
      '',
      en['media.colName'],
      en['media.trash.colOrigin'],
      en['a11y.rowActions'],
    ])
    expect(wrapper.findAll('tbody tr').map((row) => row.findAll('td').length)).toEqual([4, 4])
    expect(wrapper.findAll('.media-trash-table__line').map((line) => line.text())).toEqual([
      `${en['media.trash.colOrigin']}: docs`,
      `${en['media.trash.colOrigin']}: ${en['media.topLevel']}`,
    ])
  })

  it('restores the selection at once', async () => {
    const wrapper = await mountTrash()
    await select(wrapper, 'a.png')
    await button(wrapper, en['media.trash.restore'])?.trigger('click')

    await vi.waitFor(() => expect(wrapper.findAll('tbody tr')).toHaveLength(1))
    expect(posted).toEqual([{ path: '/media/trash/restore', body: { ids: ['f1'] } }])
    expect(useToast().items.some((item) => item.message === en['media.trash.restored'])).toBe(true)
  })

  it('names an item the store could not restore as an error, leaves it in the trash and puts the focus back on a row', async () => {
    unregisterAll.push(
      registerEndpoint('/api/media/trash/restore', {
        method: 'POST',
        handler: async (event) => {
          const body = boundaryCast<{ ids: string[] }>(await readBody(event), 'json')
          posted.push({ path: '/media/trash/restore', body })
          items = items.filter((item) => item.id !== 'f1')
          return {
            ids: ['f1'],
            skipped: [],
            renamed: [],
            unchanged: [],
            trashVersions: {},
            failed: [{ id: 'f2', message: 'store refused' }],
          }
        },
      }),
    )
    const wrapper = await mountTrash()
    await select(wrapper, 'a.png')
    await select(wrapper, 'b.png')
    await button(wrapper, en['media.trash.restore'])?.trigger('click')

    await vi.waitFor(() => expect(wrapper.findAll('tbody tr')).toHaveLength(1))
    const toasts = useToast().items
    expect(toasts.some((item) => item.type === 'success' && item.message === en['media.trash.restored'])).toBe(true)
    expect(toasts.some((item) => item.type === 'error' && JSON.stringify(item.message).includes('b.png'))).toBe(true)
    await vi.waitFor(() => expect(document.activeElement?.closest('tbody')).not.toBeNull())
  })

  it('says a restored item is back but its public copy is not written, and writes the copy when the toast is retried', async () => {
    let copyBroken = true
    unregisterAll.push(
      registerEndpoint('/api/media/trash/restore', {
        method: 'POST',
        handler: async (event) => {
          const body = boundaryCast<{ ids: string[] }>(await readBody(event), 'json')
          posted.push({ path: '/media/trash/restore', body })
          items = items.filter((item) => !body.ids.includes(item.id))
          const copyFailed = copyBroken ? [{ id: 'f1', message: 'no copy' }] : []
          copyBroken = false
          return {
            ids: body.ids,
            skipped: [],
            renamed: [],
            unchanged: [],
            trashVersions: {},
            ...(copyFailed.length ? { copyFailed } : {}),
          }
        },
      }),
    )
    const wrapper = await mountTrash()
    await select(wrapper, 'a.png')
    await button(wrapper, en['media.trash.restore'])?.trigger('click')

    await vi.waitFor(() =>
      expect(useToast().items.some((item) => item.action?.label === en['media.trash.copyRetry'])).toBe(true),
    )
    const retry = useToast().items.find((item) => item.action?.label === en['media.trash.copyRetry'])
    expect(JSON.stringify(retry?.message)).toContain('a.png')
    void retry?.action?.run()
    await vi.waitFor(() => expect(posted.filter((p) => p.path === '/media/trash/restore')).toHaveLength(2))
    expect(posted[1]).toEqual({ path: '/media/trash/restore', body: { ids: ['f1'] } })
    await vi.waitFor(() =>
      expect(useToast().items.some((item) => item.message === en['media.trash.copyDone'])).toBe(true),
    )
  })

  it('deletes for good only after a dialog that starts on Cancel, and reports an item still in use as kept', async () => {
    const wrapper = await mountTrash()
    await select(wrapper, 'a.png')
    await select(wrapper, 'b.png')
    await button(wrapper, en['media.trash.purge'])?.trigger('click')

    await vi.waitFor(() =>
      expect(dialog()?.textContent).toContain(
        text('media.remove.title.purge', { what: text('media.remove.filesPlural', { n: 2 }) }),
      ),
    )
    expect(dialog()?.querySelector('img')).toBeNull()
    await vi.waitFor(() => expect(document.activeElement?.textContent?.trim()).toBe(en['common.cancel']))
    expect(posted).toEqual([])

    dialogButton(text('media.remove.confirm.purge', { what: text('media.remove.filesPlural', { n: 2 }) }))?.click()

    await vi.waitFor(() => expect(dialog()?.textContent).toContain(en['media.remove.title.partlyMoved']))
    expect(posted).toEqual([{ path: '/media/trash/purge', body: { ids: ['f1', 'f2'] } }])
    expect(dialog()?.textContent).toContain('b.png')
    expect(dialog()?.textContent).toContain(en['media.trash.reason.referenced'])
    await vi.waitFor(() => expect(wrapper.findAll('tbody tr')).toHaveLength(1))
  })

  it('clears the selection on Escape with focus nowhere, not from the title bar and not under an open dialog', async () => {
    const wrapper = await mountTrash()
    const ticked = () =>
      wrapper.findAll<HTMLInputElement>('tbody input[type="checkbox"]').filter((box) => box.element.checked).length
    const escape = async (target: Element) => {
      target.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
      await nextTick()
    }
    await select(wrapper, 'a.png')

    await escape(wrapper.get('.admin-bar').element)
    expect(ticked()).toBe(1)

    const overlay = document.body.appendChild(document.createElement('div'))
    overlay.setAttribute('role', 'dialog')
    onTestFinished(() => overlay.remove())
    await escape(document.body)
    expect(ticked()).toBe(1)

    overlay.remove()
    await escape(document.body)
    expect(ticked()).toBe(0)
  })

  it('keeps emptying above the list while files are ticked and offers restore and delete for good in the bar above the pager', async () => {
    const wrapper = await mountTrash()

    await select(wrapper, 'a.png')

    const top = wrapper.get('.media-trash__bar')
    expect(top.text()).toContain(en['media.trash.lede'])
    expect(top.element.lastElementChild).toBe(button(wrapper, en['media.trash.emptyAll'])?.element)
    const bar = wrapper.get('[role="toolbar"]')
    expect(bar.element.closest('.media-trash__bar')).toBeNull()
    expect(bar.element.nextElementSibling).toBe(wrapper.get('.list__pager').element)
    expect(bar.findAll('button').map((b) => b.text() || b.attributes('aria-label'))).toEqual([
      en['media.trash.restore'],
      en['media.trash.purge'],
      en['media.selection.clear'],
    ])
    expect(button(wrapper, en['media.trash.purge'])?.classes()).toContain('ui-button--danger')
  })

  it('empties the trash after a dialog', async () => {
    const wrapper = await mountTrash()
    await button(wrapper, en['media.trash.emptyAll'])?.trigger('click')
    await vi.waitFor(() => expect(dialog()?.textContent).toContain(en['media.remove.title.empty']))

    dialogButton(en['media.remove.confirm.empty'])?.click()

    await vi.waitFor(() => expect(wrapper.text()).toContain(en['media.trash.empty']))
    expect(wrapper.get('.media-trash__bar').text()).toBe(en['media.trash.lede'])
    expect(posted).toEqual([{ path: '/media/trash/empty', body: {} }])
  })

  it('shows neither restore nor delete to a role without them', async () => {
    schema.capabilities = { listMediaTrash: capabilities.listMediaTrash! }
    const wrapper = await mountTrash()
    await select(wrapper, 'a.png')
    expect(button(wrapper, en['media.trash.restore'])).toBeUndefined()
    expect(button(wrapper, en['media.trash.purge'])).toBeUndefined()
    expect(button(wrapper, text('media.trash.restoreItem', { name: 'a.png' }))).toBeUndefined()
  })

  it('moves focus to the next row after a row is restored, and to the heading once the trash is empty', async () => {
    const wrapper = await mountTrash()
    const restoreA = button(wrapper, text('media.trash.restoreItem', { name: 'a.png' }))
    boundaryCast<HTMLElement>(restoreA?.element, 'dom').focus()
    const delays = spyOnTimer('setTimeout', 'returnFocus')
    await restoreA?.trigger('click')

    await vi.waitFor(() => expect(wrapper.findAll('tbody tr')).toHaveLength(1))
    await vi.waitFor(() =>
      expect(document.activeElement?.getAttribute('aria-label')).toBe(
        text('media.selection.selectItem', { name: 'b.png' }),
      ),
    )
    expect(delays()).toContain(0)

    const restoreB = button(wrapper, text('media.trash.restoreItem', { name: 'b.png' }))
    boundaryCast<HTMLElement>(restoreB?.element, 'dom').focus()
    await restoreB?.trigger('click')
    await vi.waitFor(() => expect(document.activeElement?.textContent).toBe(en['media.trash.title']))
  })

  it('puts focus back on a row when a change made elsewhere removes the row that held it', async () => {
    const wrapper = await mountTrash()
    const boxA = wrapper
      .findAll<HTMLInputElement>('tbody input[type="checkbox"]')
      .find((b) => b.attributes('aria-label') === text('media.selection.selectItem', { name: 'a.png' }))
    boundaryCast<HTMLElement>(boxA?.element, 'dom').focus()

    items = items.filter((item) => item.id !== 'f1')
    await notifyMediaChanged({ restored: ['f1'] })

    await vi.waitFor(() => expect(wrapper.findAll('tbody tr')).toHaveLength(1))
    await vi.waitFor(() =>
      expect(document.activeElement?.getAttribute('aria-label')).toBe(
        text('media.selection.selectItem', { name: 'b.png' }),
      ),
    )
  })

  it('reports nothing for an item already gone when it is deleted for good', async () => {
    unregisterAll.splice(0).forEach((unregister) => unregister())
    unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => schema }))
    unregisterAll.push(
      registerEndpoint('/api/media/trash', { method: 'GET', handler: () => ({ items, total: items.length }) }),
    )
    post('/media/trash/purge', (ids) => {
      items = items.filter((item) => !ids.includes(item.id))
      return { ids: ids.filter((id) => id !== 'f2'), skipped: [{ id: 'f2', reason: 'not_found' }] }
    })
    const wrapper = await mountTrash()
    await select(wrapper, 'a.png')
    await select(wrapper, 'b.png')
    await button(wrapper, en['media.trash.purge'])?.trigger('click')
    await vi.waitFor(() => expect(dialog()).toBeTruthy())
    dialogButton(text('media.remove.confirm.purge', { what: text('media.remove.filesPlural', { n: 2 }) }))?.click()

    await vi.waitFor(() => expect(wrapper.findAll('tbody tr')).toHaveLength(0))
    await vi.waitFor(() => expect(dialog()).toBeNull())
  })

  it('announces the selection count in a status region that stays mounted', async () => {
    const wrapper = await mountTrash()
    const status = wrapper.get('.ui-live-status')

    await select(wrapper, 'a.png')
    expect(status.text()).toBe(en['selection.count'])
    await button(wrapper, en['media.selection.clear'])?.trigger('click')
    expect(wrapper.get('.ui-live-status').element).toBe(status.element)
    expect(status.text()).toBe(en['media.selection.cleared'])
  })

  it('drops the selection when another page shows', async () => {
    const many = Array.from({ length: 30 }, (_, i) => trashedItem(`t${i}`, `t${i}.png`))
    unregisterAll.push(
      registerEndpoint('/api/media/trash', {
        method: 'GET',
        handler: (event) => {
          const offset = Number(getQuery(event).offset ?? 0)
          return { items: many.slice(offset, offset + 25), total: many.length }
        },
      }),
    )
    const wrapper = await mountSuspended(MediaTrash, { attachTo: document.body })
    onTestFinished(() => wrapper.unmount())
    await vi.waitFor(() => expect(wrapper.findAll('tbody tr')).toHaveLength(25))
    await wrapper.get('thead input[type="checkbox"]').setValue(true)
    expect(wrapper.findAll('tbody input:checked')).toHaveLength(25)
    await button(wrapper, en['list.next'])?.trigger('click')
    await vi.waitFor(() => expect(wrapper.findAll('tbody tr')).toHaveLength(5))
    expect(wrapper.find('[role="toolbar"]').exists()).toBe(false)
    await button(wrapper, en['list.prev'])?.trigger('click')
    await vi.waitFor(() => expect(wrapper.findAll('tbody tr')).toHaveLength(25))
    expect(wrapper.findAll('tbody input:checked')).toHaveLength(0)
  })

  it('shows the page asked for last when an earlier page answers later', async () => {
    const many = Array.from({ length: 60 }, (_, i) => trashedItem(`t${i}`, `t${i}.png`))
    let releaseSecond = () => {}
    const second = new Promise<void>((resolve) => {
      releaseSecond = resolve
    })
    unregisterAll.push(
      registerEndpoint('/api/media/trash', {
        method: 'GET',
        handler: async (event) => {
          const offset = Number(getQuery(event).offset ?? 0)
          if (offset === 25) await second
          return { items: many.slice(offset, offset + 25), total: many.length }
        },
      }),
    )
    const wrapper = await mountSuspended(MediaTrash, { attachTo: document.body })
    onTestFinished(() => wrapper.unmount())
    await vi.waitFor(() => expect(wrapper.findAll('tbody tr')).toHaveLength(25))

    await button(wrapper, en['list.next'])?.trigger('click')
    await button(wrapper, en['list.next'])?.trigger('click')
    await vi.waitFor(() => expect(wrapper.text()).toContain('t50.png'))
    releaseSecond()
    await new Promise((resolve) => setTimeout(resolve, 20))

    expect(wrapper.text()).toContain('t50.png')
    expect(wrapper.text()).not.toContain('t25.png')
  })

  it('leads back to the folder the trash was opened from', async () => {
    const wrapper = await mountSuspended(MediaTrash, { attachTo: document.body, route: '/?trash=1&folder=events' })
    onTestFinished(() => wrapper.unmount())

    await vi.waitFor(() =>
      expect(wrapper.get('.record-title__back').attributes('href')).toBe('/admin/media?folder=events'),
    )
  })

  it('keeps Cancel, disabled, while a single request runs, since nothing is left to stop between requests', async () => {
    let release = () => {}
    gate = new Promise((resolve) => {
      release = resolve
    })
    const wrapper = await mountTrash()
    await button(wrapper, en['media.trash.emptyAll'])?.trigger('click')
    await vi.waitFor(() => expect(dialog()).toBeTruthy())
    dialogButton(en['media.remove.confirm.empty'])?.click()
    await vi.waitFor(() => expect(posted).toHaveLength(1))

    expect(dialogButton(en['media.remove.stop'])).toBeUndefined()
    const cancel = document.body.querySelector<HTMLButtonElement>('[data-test="remove-cancel"]')
    expect(cancel?.textContent?.trim()).toBe(en['common.cancel'])
    expect(cancel?.disabled).toBe(true)

    release()
    await vi.waitFor(() => expect(dialog()).toBeNull())
  })

  it('names a failed empty after the trash, not with an empty title', async () => {
    unregisterAll.push(
      registerEndpoint('/api/media/trash/empty', {
        method: 'POST',
        handler: () => {
          throw createError({ statusCode: 503, statusMessage: 'unavailable' })
        },
      }),
    )
    const wrapper = await mountTrash()
    await button(wrapper, en['media.trash.emptyAll'])?.trigger('click')
    dialogButton(en['media.remove.confirm.empty'])?.click()

    await vi.waitFor(() => expect(dialog()?.textContent).toContain(en['media.remove.title.none']))
    const titles = Array.from(dialog()?.querySelectorAll('.media-remove__problems .ui-progress-row__title') ?? []).map(
      (el) => el.textContent?.trim(),
    )
    expect(titles).toEqual([en['media.trash.title']])
    expect(
      dialog()?.querySelector('.media-remove__problems .ui-progress-row__leading svg')?.getAttribute('data-icon'),
    ).toBe('trash')
  })

  it('names what failed, the HTTP status and the error id when the trash cannot be loaded', async () => {
    let sent = ''
    unregisterAll.push(
      registerEndpoint('/api/media/trash', {
        method: 'GET',
        handler: (event) => {
          sent = getRequestHeader(event, 'x-request-id') ?? ''
          throw createError({ statusCode: 500, statusMessage: 'down' })
        },
      }),
    )
    const wrapper = await mountSuspended(MediaTrash, { attachTo: document.body })
    onTestFinished(() => wrapper.unmount())

    await vi.waitFor(() => expect(wrapper.find('.ui-alert').exists()).toBe(true))
    expect(sent).toMatch(/^[0-9a-f]{12}$/)
    expect(wrapper.get('.ui-alert .ui-message-lines__message').text()).toBe(
      `${en['media.trash.loadError'].replace(/:?$/, '').replace(/\.?$/, '.')} ${en['reason.serverError']}`,
    )
    expect(wrapper.get('.ui-alert .ui-message-lines__part--id').text()).toBe(text('error.idSegment', { id: sent }))
  })

  it('names what failed in a delete for good with the HTTP status and a copyable error id', async () => {
    let sent = ''
    unregisterAll.push(
      registerEndpoint('/api/media/trash/purge', {
        method: 'POST',
        handler: (event) => {
          sent = getRequestHeader(event, 'x-request-id') ?? ''
          throw createError({ statusCode: 500, statusMessage: 'down' })
        },
      }),
    )
    const wrapper = await mountTrash()
    await select(wrapper, 'a.png')
    await button(wrapper, en['media.trash.purge'])?.trigger('click')
    dialogButton(en['trash.purge'])?.click()

    await vi.waitFor(() =>
      expect(dialog()?.textContent).toContain(en['media.remove.title.notDeletedNamed'].replace('{name}', 'a.png')),
    )
    const problems = dialog()?.querySelector('.media-remove__problems')
    expect(problems?.textContent).toContain('a.png')
    expect(problems?.textContent).toContain(
      `${en['reason.serverError']}${en['fix.label']}: ${en['reason.details.editor']}${text('error.idSegment', { id: sent })}`,
    )
    expect(problems?.querySelector(`button[aria-label="${text('error.idCopy', { id: sent })}"]`)).not.toBeNull()
    expect(problems?.querySelector('.ui-progress-row__status')).toBeNull()
  })

  it.each([
    ['delete for good', '/api/media/trash/purge'],
    ['empty', '/api/media/trash/empty'],
  ] as const)('does not say that no file was deleted where a proxy timed out on a %s', async (run, path) => {
    unregisterAll.push(
      registerEndpoint(path, {
        method: 'POST',
        handler: (event) => {
          setResponseStatus(event, 504)
          return '<html>Gateway Time-out</html>'
        },
      }),
    )
    const wrapper = await mountTrash()
    if (run === 'empty') {
      await button(wrapper, en['media.trash.emptyAll'])?.trigger('click')
      dialogButton(en['media.remove.confirm.empty'])?.click()
    } else {
      await select(wrapper, 'a.png')
      await button(wrapper, en['media.trash.purge'])?.trigger('click')
      dialogButton(en['trash.purge'])?.click()
    }

    await vi.waitFor(() => expect(dialog()?.querySelector('.media-remove__problems')).not.toBeNull())
    expect(dialog()?.textContent).toContain(en['media.remove.title.partlyMoved'])
    expect(dialog()?.textContent).not.toContain(en['media.remove.title.none'])
  })

  it('marks the file a delete for good failed on where the other one went', async () => {
    unregisterAll.push(
      registerEndpoint('/api/media/trash/purge', {
        method: 'POST',
        handler: () => ({ ids: ['f1'], skipped: [], failed: [{ id: 'f2', message: 'store refused' }] }),
      }),
    )
    const wrapper = await mountTrash()
    await select(wrapper, 'a.png')
    await select(wrapper, 'b.png')
    await button(wrapper, en['media.trash.purge'])?.trigger('click')
    dialogButton(text('media.remove.confirm.purge', { what: text('media.remove.filesPlural', { n: 2 }) }))?.click()

    await vi.waitFor(() => expect(dialog()?.querySelector('.media-remove__problems')?.textContent).toContain('b.png'))
    expect(dialog()?.querySelector('.media-remove__problems .ui-progress-row__status')?.textContent).toContain(
      en['media.remove.failed'],
    )
  })

  it('names what failed in an empty with the HTTP status and the error id', async () => {
    let sent = ''
    unregisterAll.push(
      registerEndpoint('/api/media/trash/empty', {
        method: 'POST',
        handler: (event) => {
          sent = getRequestHeader(event, 'x-request-id') ?? ''
          throw createError({ statusCode: 503, statusMessage: 'unavailable' })
        },
      }),
    )
    const wrapper = await mountTrash()
    await button(wrapper, en['media.trash.emptyAll'])?.trigger('click')
    dialogButton(en['media.remove.confirm.empty'])?.click()

    await vi.waitFor(() => expect(dialog()?.textContent).toContain(en['media.remove.title.none']))
    expect(dialog()?.querySelector('.media-remove__problems')?.textContent).toContain(
      `${en['reason.serverError']}${en['fix.label']}: ${en['reason.details.editor']}${text('error.idSegment', { id: sent })}`,
    )
  })

  it('names the files, the HTTP status and the error id of a failed restore in a toast that stays', async () => {
    let sent = ''
    unregisterAll.push(
      registerEndpoint('/api/media/trash/restore', {
        method: 'POST',
        handler: (event) => {
          sent = getRequestHeader(event, 'x-request-id') ?? ''
          throw createError({ statusCode: 500, statusMessage: 'down' })
        },
      }),
    )
    vi.useFakeTimers({ shouldAdvanceTime: true })
    onTestFinished(() => {
      vi.useRealTimers()
    })
    const wrapper = await mountTrash()
    await select(wrapper, 'a.png')
    await button(wrapper, en['media.trash.restore'])?.trigger('click')

    const expected = () => ({
      message: text('error.detail', {
        lead: text('media.trash.restoreFailed', { names: 'a.png' }),
        detail: en['reason.serverError'],
      }),
      fix: en['reason.details.editor'],
      unworded: 'all',
      technical: [{ text: text('error.idSegment', { id: sent }), errorId: sent }],
    })
    await vi.waitFor(() => expect(useToast().items.map((item) => item.message)).toContainEqual(expected()))
    vi.advanceTimersByTime(60_000)
    expect(useToast().items.map((item) => item.message)).toContainEqual(expected())
  })

  it('names an item the empty kept by its file name, also when it is not on the page shown', async () => {
    items = Array.from({ length: 30 }, (_, i) => trashedItem(`t${i}`, `t${i}.png`))
    unregisterAll.push(
      registerEndpoint('/api/media/trash', {
        method: 'GET',
        handler: (event) => {
          const query = getQuery(event)
          const offset = Number(query.offset ?? 0)
          const limit = Number(query.limit ?? 25)
          return { items: items.slice(offset, offset + limit), total: items.length }
        },
      }),
    )
    unregisterAll.push(
      registerEndpoint('/api/media/trash/empty', {
        method: 'POST',
        handler: () => {
          const kept = items.filter((item) => item.id === 't29')
          const ids = items.filter((item) => item.id !== 't29').map((item) => item.id)
          items = [...items.slice(0, 26).filter((item) => item.id !== 't29'), ...kept]
          return { ids, skipped: kept.map((item) => ({ id: item.id, reason: 'referenced' })) }
        },
      }),
    )
    const wrapper = await mountSuspended(MediaTrash, { attachTo: document.body })
    onTestFinished(() => wrapper.unmount())
    await vi.waitFor(() => expect(wrapper.findAll('tbody tr')).toHaveLength(25))
    await button(wrapper, en['media.trash.emptyAll'])?.trigger('click')
    dialogButton(en['media.remove.confirm.empty'])?.click()

    await vi.waitFor(() => expect(dialog()?.textContent).toContain(en['media.remove.title.partlyMoved']))
    await vi.waitFor(() => expect(dialog()?.querySelector('.media-remove__problems')?.textContent).toContain('t29.png'))
  })

  it('says that an item is in use and still names its date, and that an expired one goes with the next cleanup', async () => {
    schema.capabilities.mediaReferrersMany = { method: 'GET', path: '/admin/references/to/media' }
    unregisterAll.push(
      registerEndpoint('/api/admin/references/to/media', {
        method: 'GET',
        handler: () => ({ referrers: { f2: [{ type: 'pages', fields: ['hero'], id: 'p1' }] } }),
      }),
    )
    items = [{ ...trashedItem('f1', 'a.png'), expiresAt: Date.now() - DAY }, trashedItem('f2', 'b.png')]
    const wrapper = await mountTrash()

    await vi.waitFor(() => expect(wrapper.findAll('tbody tr')[1]?.text()).toContain(en['media.trash.inUse']))
    expect(wrapper.findAll('tbody tr')[1]?.find('time').exists()).toBe(true)
    expect(wrapper.findAll('tbody tr')[0]?.text()).toContain(en['trash.expiresNext'])
    expect(wrapper.findAll('tbody tr')[0]?.text()).not.toContain(
      new Intl.RelativeTimeFormat('en', { numeric: 'auto' }).format(0, 'day'),
    )
  })
})

describe('MediaTrash with an item whose delete has begun', () => {
  it('offers no restore for it and says why and what to do', async () => {
    items = [{ ...trashedItem('f1', 'a.png'), deleteStarted: true }]
    const wrapper = await mountSuspended(MediaTrash)
    await vi.waitFor(() => expect(wrapper.text()).toContain('a.png'))

    expect(wrapper.text()).toContain(en['media.trash.deleteStarted'])
    expect(wrapper.text()).toContain(en['media.trash.deleteStarted.fix'])
    expect(wrapper.text()).toContain(en['trash.expiresNext'])
    expect(wrapper.findAll('tbody time').map((time) => time.attributes('datetime'))).not.toContain(
      new Date(items[0]!.expiresAt).toISOString(),
    )
    expect(wrapper.find(`[aria-label="${text('media.trash.restoreItem', { name: 'a.png' })}"]`).exists()).toBe(false)
    expect(wrapper.find(`[aria-label="${text('media.trash.purgeItem', { name: 'a.png' })}"]`).exists()).toBe(true)
  })
})

describe('MediaTrash final delete with files in use', () => {
  const use = (handler: () => unknown) => {
    schema.capabilities.mediaReferrersMany = { method: 'GET', path: '/admin/references/to/media' }
    unregisterAll.push(registerEndpoint('/api/admin/references/to/media', { method: 'GET', handler }))
  }
  const used = (...ids: string[]) => ({
    referrers: Object.fromEntries(ids.map((id) => [id, [{ type: 'pages', fields: ['hero'], id: 'p1' }]])),
    refusals: Object.fromEntries(
      ids.map((id) => [
        id,
        [{ reason: 'reference', step: 'references.guard:media', type: 'pages', id: 'p1', consent: 'breakReferences' }],
      ]),
    ),
    total: Object.fromEntries(ids.map((id) => [id, 3])),
    hidden: Object.fromEntries(ids.map((id) => [id, 2])),
  })

  it('sends every file, with the number of entries it was said to be used by', async () => {
    items = ['a', 'b', 'c', 'd', 'e'].map((name, n) => trashedItem(`f${n + 1}`, `${name}.png`))
    use(() => used('f2'))
    const wrapper = await mountTrash()
    await wrapper.find('thead input[type="checkbox"]').setValue(true)
    await button(wrapper, en['media.trash.purge'])?.trigger('click')

    await vi.waitFor(() =>
      expect(dialog()?.querySelector('.ui-dialog__title')?.textContent).toBe('Delete 5 files permanently?'),
    )
    await vi.waitFor(() => expect(dialog()?.textContent).toContain(en['media.remove.usedPurgePlural']))
    dialogButton('Delete 5 files permanently')?.click()

    await vi.waitFor(() =>
      expect(posted).toEqual([
        { path: '/media/trash/purge', body: { ids: ['f1', 'f2', 'f3', 'f4', 'f5'], breakReferences: { f2: 3 } } },
      ]),
    )
    await vi.waitFor(() => expect(dialogButton('Delete 1 file anyway')).toBeDefined())
  })

  it('names the page that uses a file, how many more the account may not read, and what is lost', async () => {
    onTestFinished(serveReadablePages(schema, 'p1', 'p2'))
    use(() => used('f1'))
    const wrapper = await mountTrash()
    await select(wrapper, 'a.png')
    await button(wrapper, en['media.trash.purge'])?.trigger('click')

    await vi.waitFor(() => expect(dialog()?.textContent).toContain(en['media.remove.usedPurge']))
    expect(dialog()?.querySelector('.media-removal-list__used a')?.getAttribute('href')).toBe('/admin/pages/p1')
    expect(dialog()?.textContent).toContain(text('list.deleteUsedHidden_other', { n: 2 }))
    expect(dialog()?.querySelector('[data-test="remove-confirm"]')).not.toBeNull()
  })

  it('names how many files stay when the trash is emptied, and offers exactly those for deleting', async () => {
    onTestFinished(serveReadablePages(schema, 'p1', 'p2'))
    use(() => used('f2'))
    unregisterAll.push(
      registerEndpoint('/api/media/trash/empty', {
        method: 'POST',
        handler: () => ({ ids: ['f1'], skipped: [{ id: 'f2', reason: 'referenced', total: 3 }] }),
      }),
    )
    const wrapper = await mountTrash()
    await button(wrapper, en['media.trash.emptyAll'])?.trigger('click')
    await vi.waitFor(() => expect(dialogButton(en['media.remove.confirm.empty'])).toBeDefined())
    dialogButton(en['media.remove.confirm.empty'])?.click()

    await vi.waitFor(() => expect(dialog()?.textContent).toContain(en['media.remove.keptInUse']))
    dialogButton('Delete 1 file anyway')?.click()
    await vi.waitFor(() => expect(dialog()?.textContent).toContain(en['media.remove.usedPurge']))
    expect(dialog()?.querySelector('.ui-dialog__title')?.textContent).toContain('b.png')
    dialogButton(en['trash.purge'])?.click()

    await vi.waitFor(() =>
      expect(posted.at(-1)).toEqual({ path: '/media/trash/purge', body: { ids: ['f2'], breakReferences: { f2: 3 } } }),
    )
  })

  it.each([
    { check: 'finds fewer', handler: () => ({ referrers: {}, refusals: {}, total: {}, hidden: {} }) },
    {
      check: 'fails',
      handler: () => {
        throw createError({ statusCode: 500, statusMessage: 'down' })
      },
    },
  ])(
    'shows the number the server names where the check $check, and sends it once that was seen',
    async ({ handler }) => {
      use(handler)
      unregisterAll.push(
        registerEndpoint('/api/media/trash/empty', {
          method: 'POST',
          handler: () => ({ ids: ['f1'], skipped: [{ id: 'f2', reason: 'referenced', total: 3 }] }),
        }),
      )
      const wrapper = await mountTrash()
      await button(wrapper, en['media.trash.emptyAll'])?.trigger('click')
      await vi.waitFor(() => expect(dialogButton(en['media.remove.confirm.empty'])).toBeDefined())
      dialogButton(en['media.remove.confirm.empty'])?.click()
      await vi.waitFor(() => expect(dialogButton('Delete 1 file anyway')).toBeDefined())
      expect(dialogButton(en['trash.omit.leave'])).toBeDefined()
      dialogButton('Delete 1 file anyway')?.click()

      await vi.waitFor(() => expect(dialogButton(en['trash.purge'])?.disabled).toBe(false))
      expect(document.activeElement).toBe(dialogButton(en['common.cancel']))
      expect(dialog()?.textContent).toContain(text('error.referenced_other', { n: 3 }))
      expect(dialog()?.textContent).toContain(en['media.remove.usedPurge'])
      dialogButton(en['trash.purge'])?.click()
      await vi.waitFor(() =>
        expect(posted.at(-1)).toEqual({
          path: '/media/trash/purge',
          body: { ids: ['f2'], breakReferences: { f2: 3 } },
        }),
      )
    },
  )

  it('does not delete while the use is checked, and drops an answer that comes after the dialog closed', async () => {
    let answer = () => {}
    const answered = new Promise<void>((resolve) => {
      answer = resolve
    })
    use(() => used())
    const wrapper = await mountTrash()
    await select(wrapper, 'a.png')
    use(async () => {
      await answered
      return used('f1')
    })
    await button(wrapper, en['media.trash.purge'])?.trigger('click')

    await vi.waitFor(() => expect(dialog()?.textContent).toContain(en['media.remove.checking']))
    expect(dialogButton(en['trash.purge'])?.disabled).toBe(true)
    dialogButton(en['common.cancel'])?.click()
    await vi.waitFor(() => expect(dialog()).toBeNull())
    answer()
    await new Promise((resolve) => {
      setTimeout(resolve, 50)
    })
    expect(dialog()).toBeNull()
  })

  it('says that the use could not be checked, and leaves the decision to the server', async () => {
    use(() => {
      throw createError({ statusCode: 500, statusMessage: 'down' })
    })
    const wrapper = await mountTrash()
    await select(wrapper, 'a.png')
    await select(wrapper, 'b.png')
    await button(wrapper, en['media.trash.purge'])?.trigger('click')

    await vi.waitFor(() =>
      expect(dialog()?.textContent).toContain(en['media.remove.unverifiedPlural'].replace(/\.$/, '')),
    )
    expect(dialog()?.textContent).toContain(en['media.remove.purgeHint'])
    dialogButton('Delete 2 files permanently')?.click()
    await vi.waitFor(() => expect(posted).toEqual([{ path: '/media/trash/purge', body: { ids: ['f1', 'f2'] } }]))
  })
})

describe('MediaTrash with a file in use whose delete has begun', () => {
  it('says to select the new upload again where the file is used', async () => {
    schema.capabilities.mediaReferrersMany = { method: 'GET', path: '/admin/references/to/media' }
    unregisterAll.push(
      registerEndpoint('/api/admin/references/to/media', {
        method: 'GET',
        handler: () => ({ referrers: { f1: [{ type: 'pages', fields: ['hero'], id: 'p1' }] } }),
      }),
    )
    items = [{ ...trashedItem('f1', 'a.png'), deleteStarted: true }]
    const wrapper = await mountTrash()

    await vi.waitFor(() => expect(wrapper.text()).toContain(en['media.trash.deleteStarted.fixInUse']))
    expect(wrapper.text()).toContain(en['media.trash.deleteBegun'])
    expect(wrapper.find('.trash-expiry--used').exists()).toBe(false)
  })
})

describe('MediaTrash bulk restore with an item whose delete has begun', () => {
  it('sends only what can be restored and says how many were left out, and keeps the slot of the restore icon', async () => {
    items = [{ ...trashedItem('f1', 'a.png'), deleteStarted: true }, trashedItem('f2', 'b.png')]
    const wrapper = await mountSuspended(MediaTrash)
    await vi.waitFor(() => expect(wrapper.text()).toContain('a.png'))
    expect(wrapper.findAll('.ui-table__action-gap')).toHaveLength(1)

    await wrapper.find('thead input[type="checkbox"]').setValue(true)
    await button(wrapper, en['media.trash.restore'])?.trigger('click')

    await vi.waitFor(() => expect(posted).toContainEqual({ path: '/media/trash/restore', body: { ids: ['f2'] } }))
    await vi.waitFor(() =>
      expect(useToast().items.map((item) => [item.type, item.message])).toContainEqual([
        'warning',
        en['media.trash.leftOut'],
      ]),
    )
  })

  it('offers to try again when the trash could not be loaded, and shows it once it can', async () => {
    let failing = true
    unregisterAll.push(
      registerEndpoint('/api/media/trash', {
        method: 'GET',
        handler: (event) => {
          if (!failing) return { items, total: items.length }
          event.node.res.statusCode = 500
          return { error: 'down', code: 'INTERNAL', retryable: false }
        },
      }),
    )
    const wrapper = await mountSuspended(MediaTrash, { attachTo: document.body })
    onTestFinished(() => wrapper.unmount())
    await vi.waitFor(() => expect(wrapper.find('.ui-alert--error .ui-alert__actions button').exists()).toBe(true))
    const retry = wrapper.get<HTMLButtonElement>('.ui-alert--error .ui-alert__actions button')
    expect(retry.text()).toBe(en['common.retry'])

    failing = false
    retry.element.focus()
    await retry.trigger('click')

    await vi.waitFor(() => expect(wrapper.text()).toContain('a.png'))
    expect(wrapper.find('.ui-alert--error').exists()).toBe(false)
  })

  it('keeps the focus on the retry button through a second failure', async () => {
    let asked = 0
    unregisterAll.push(
      registerEndpoint('/api/media/trash', {
        method: 'GET',
        handler: (event) => {
          asked += 1
          event.node.res.statusCode = 500
          return { error: 'down', code: 'INTERNAL', retryable: false }
        },
      }),
    )
    const wrapper = await mountSuspended(MediaTrash, { attachTo: document.body })
    onTestFinished(() => wrapper.unmount())
    await vi.waitFor(() => expect(wrapper.find('.ui-alert--error .ui-alert__actions button').exists()).toBe(true))
    const retry = wrapper.get<HTMLButtonElement>('.ui-alert--error .ui-alert__actions button')

    retry.element.focus()
    await retry.trigger('click')

    await vi.waitFor(() => expect(asked).toBe(2))
    await vi.waitFor(() => expect(retry.attributes('aria-disabled')).toBeUndefined())
    expect(document.activeElement).toBe(retry.element)
  })
})
