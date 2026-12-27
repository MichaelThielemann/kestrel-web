import { flushPromises } from '@vue/test-utils'
import { mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { en } from '#kestrel-admin/i18n/en'
import type { AdminSchema, ImagesStatus } from '#kestrel-admin/types/api'
import { useSchema } from '../composables/useSchema'
import SystemImages from './SystemImages.vue'
import { spyOnTimer } from '../utils/__fixtures__/timers'

async function settle() {
  await new Promise((resolve) => setTimeout(resolve, 50))
  await flushPromises()
}

const schema: AdminSchema = {
  locales: { all: ['en'], primary: 'en', prefixPrimary: false },
  collections: [],
  features: [],
  capabilities: {
    imagesStatus: { method: 'GET', path: '/admin/images/status' },
    retryFailedImages: { method: 'POST', path: '/admin/images/retry-failed' },
  },
}

const status: ImagesStatus = {
  sizes: [],
  job: null,
  failed: {
    variants: 28,
    recent: [
      {
        mediaId: 'med-1',
        size: 'thumb',
        code: 'undecodable',
        attempts: 3,
        error: 'cannot decode',
        updatedAt: Date.UTC(2026, 8, 19, 10, 0, 0),
      },
    ],
  },
  orphaned: { sizes: [], variants: 0 },
  registrySeen: true,
}

const runningJob: NonNullable<ImagesStatus['job']> = {
  id: 'job-1',
  state: 'running',
  done: 3,
  total: 9,
  failed: 0,
  cursor: '',
  error: null,
  startedAt: Date.UTC(2026, 8, 19, 10, 0, 0),
  updatedAt: Date.UTC(2026, 8, 19, 10, 0, 5),
  finishedAt: null,
}

describe('SystemImages retry of failed variants', () => {
  const unregisterAll: (() => void)[] = []

  afterEach(() => {
    unregisterAll.splice(0).forEach((unregister) => unregister())
    useSchema().clear()
    vi.useRealTimers()
  })

  it('asks without promising that every failed variant is put back to pending', async () => {
    unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => schema }))
    unregisterAll.push(registerEndpoint('/api/admin/images/status', { method: 'GET', handler: () => status }))
    await useSchema().load()

    const wrapper = await mountSuspended(SystemImages, { attachTo: document.body })
    const retry = wrapper.findAll('button').find((button) => button.text() === en['images.retryFailedShort'])
    if (!retry) throw new Error('expected the retry button')
    expect(retry.attributes('aria-label')).toBe('Retry: failed variants')
    await retry.trigger('click')

    await vi.waitFor(() => expect(document.querySelector('.ui-dialog__content')).not.toBeNull())
    const text = document.querySelector('.ui-dialog__content')?.textContent ?? ''
    expect(text).toContain(en['images.retryFailedConfirm'].replace('{variants}', '28'))
    expect(text).not.toContain('Put 28 failed variant(s) back to pending')
    expect(document.querySelector('.ui-dialog__footer button:last-child')?.textContent?.trim()).toBe(
      'Generate 28 variants again',
    )
    wrapper.unmount()
  })

  it('keeps the same error region across polls while a failure persists and hides the stale job in between', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['setInterval', 'clearInterval'] })
    const running: ImagesStatus = { ...status, job: runningJob }
    const calls = { status: 0 }
    unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => schema }))
    unregisterAll.push(
      registerEndpoint('/api/admin/images/status', {
        method: 'GET',
        handler: (event) => {
          calls.status += 1
          if (calls.status === 1) return running
          event.node.res.statusCode = 500
          return { error: 'boom', code: 'INTERNAL', retryable: false }
        },
      }),
    )
    await useSchema().load()

    const wrapper = await mountSuspended(SystemImages)
    expect(wrapper.text()).toContain('3 of 9 processed')
    await vi.advanceTimersByTimeAsync(3000)
    await vi.waitFor(() => expect(wrapper.find('[role="alert"]').exists()).toBe(true))
    const firstAlert = wrapper.get('[role="alert"]').element
    expect(wrapper.text()).not.toContain('3 of 9 processed')
    await vi.advanceTimersByTimeAsync(3000)
    await vi.waitFor(() => expect(calls.status).toBeGreaterThanOrEqual(3))
    await settle()
    expect(wrapper.get('[role="alert"]').element).toBe(firstAlert)
    expect(wrapper.text()).not.toContain('3 of 9 processed')
    wrapper.unmount()
  })

  it('polls a running job as background requests after an ordinary first load', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['setInterval', 'clearInterval'] })
    const running: ImagesStatus = { ...status, job: runningJob }
    const marks: (string | undefined)[] = []
    unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => schema }))
    unregisterAll.push(
      registerEndpoint('/api/admin/images/status', {
        method: 'GET',
        handler: (event) => {
          const mark = event.node.req.headers['x-kestrel-background']
          marks.push(Array.isArray(mark) ? mark[0] : mark)
          return running
        },
      }),
    )
    await useSchema().load()

    const delays = spyOnTimer('setInterval')
    const wrapper = await mountSuspended(SystemImages)
    expect(delays()).toContain(3000)
    await vi.advanceTimersByTimeAsync(3000)
    await vi.waitFor(() => expect(marks).toHaveLength(2))
    expect(marks).toEqual([undefined, '1'])
    wrapper.unmount()
  })

  it('removes the error region once a poll succeeds again', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['setInterval', 'clearInterval'] })
    const running: ImagesStatus = { ...status, job: runningJob }
    const calls = { status: 0 }
    unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => schema }))
    unregisterAll.push(
      registerEndpoint('/api/admin/images/status', {
        method: 'GET',
        handler: (event) => {
          calls.status += 1
          if (calls.status === 2) {
            event.node.res.statusCode = 500
            return { error: 'boom', code: 'INTERNAL', retryable: false }
          }
          return running
        },
      }),
    )
    await useSchema().load()

    const wrapper = await mountSuspended(SystemImages)
    await vi.advanceTimersByTimeAsync(3000)
    await vi.waitFor(() => expect(wrapper.find('[role="alert"]').exists()).toBe(true))
    await vi.advanceTimersByTimeAsync(3000)
    await vi.waitFor(() => expect(wrapper.find('[role="alert"]').exists()).toBe(false))
    expect(wrapper.text()).toContain('3 of 9 processed')
    wrapper.unmount()
  })

  it('starts polling after a failed first load and recovers on its own once the server answers', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['setInterval', 'clearInterval'] })
    const calls = { status: 0 }
    unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => schema }))
    unregisterAll.push(
      registerEndpoint('/api/admin/images/status', {
        method: 'GET',
        handler: (event) => {
          calls.status += 1
          if (calls.status === 1) {
            event.node.res.statusCode = 500
            return { error: 'boom', code: 'INTERNAL', retryable: false }
          }
          return status
        },
      }),
    )
    await useSchema().load()

    const wrapper = await mountSuspended(SystemImages)
    expect(wrapper.find('[role="alert"]').exists()).toBe(true)
    await vi.advanceTimersByTimeAsync(3000)
    await vi.waitFor(() => expect(wrapper.find('[role="alert"]').exists()).toBe(false))
    expect(wrapper.text()).toContain(en['images.failedTitle'])
    const settled = calls.status
    await vi.advanceTimersByTimeAsync(9000)
    await settle()
    expect(calls.status).toBe(settled)
    wrapper.unmount()
  })

  it('keeps polling while the failure lasts and offers a retry that loads the status again', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['setInterval', 'clearInterval'] })
    const calls = { status: 0 }
    const answering = { on: false }
    unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => schema }))
    unregisterAll.push(
      registerEndpoint('/api/admin/images/status', {
        method: 'GET',
        handler: (event) => {
          calls.status += 1
          if (answering.on) return status
          event.node.res.statusCode = 500
          return { error: 'boom', code: 'INTERNAL', retryable: false }
        },
      }),
    )
    await useSchema().load()

    const wrapper = await mountSuspended(SystemImages, { attachTo: document.body })
    await vi.advanceTimersByTimeAsync(6000)
    await vi.waitFor(() => expect(calls.status).toBeGreaterThanOrEqual(3))
    expect(wrapper.find('[role="alert"]').exists()).toBe(true)
    const retry = wrapper.get('.ui-alert__actions [data-test="images-retry"]')
    expect(retry.text()).toBe(en['common.retry'])
    answering.on = true
    await retry.trigger('click')
    await vi.waitFor(() => expect(wrapper.find('[role="alert"]').exists()).toBe(false))
    expect(wrapper.text()).toContain(en['images.failedTitle'])
    await vi.waitFor(() => expect(document.activeElement).toBe(wrapper.get('.ui-panel__title').element))
    expect(wrapper.get('.ui-live-status').text()).toBe(en['common.reloaded'])
    wrapper.unmount()
  })

  it('moves focus to the panel heading after a retry even while a job is running', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['setInterval', 'clearInterval'] })
    const running: ImagesStatus = { ...status, job: runningJob }
    const answering = { on: false }
    unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => schema }))
    unregisterAll.push(
      registerEndpoint('/api/admin/images/status', {
        method: 'GET',
        handler: (event) => {
          if (answering.on) return running
          event.node.res.statusCode = 500
          return { error: 'boom', code: 'INTERNAL', retryable: false }
        },
      }),
    )
    await useSchema().load()

    const wrapper = await mountSuspended(SystemImages, { attachTo: document.body })
    answering.on = true
    await wrapper.get('[data-test="images-retry"]').trigger('click')
    await vi.waitFor(() => expect(wrapper.text()).toContain('3 of 9 processed'))
    await vi.waitFor(() => expect(document.activeElement).toBe(wrapper.get('.ui-panel__title').element))
    wrapper.unmount()
  })

  it('keeps the retry button and its place when the retry fails again', async () => {
    unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => schema }))
    unregisterAll.push(
      registerEndpoint('/api/admin/images/status', {
        method: 'GET',
        handler: (event) => {
          event.node.res.statusCode = 500
          return { error: 'boom', code: 'INTERNAL', retryable: false }
        },
      }),
    )
    await useSchema().load()

    const wrapper = await mountSuspended(SystemImages, { attachTo: document.body })
    const retry = wrapper.get('[data-test="images-retry"]').element
    await wrapper.get('[data-test="images-retry"]').trigger('click')
    await settle()
    expect(wrapper.get('[data-test="images-retry"]').element).toBe(retry)
    expect(wrapper.find('.ui-live-status').text()).toBe('')
    wrapper.unmount()
  })

  it('writes the width and height of a size so that they do not break apart', async () => {
    const sized: ImagesStatus = {
      ...status,
      sizes: [
        {
          name: 'banner',
          width: 800,
          height: 200,
          fit: 'cover',
          source: 'registered',
          format: 'webp',
          quality: 80,
          updatedAt: 0,
          used: true,
          variants: { done: 4, pending: 0, error: 0, failed: 0 },
        },
      ],
    }
    unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => schema }))
    unregisterAll.push(registerEndpoint('/api/admin/images/status', { method: 'GET', handler: () => sized }))
    await useSchema().load()

    const wrapper = await mountSuspended(SystemImages)
    await vi.waitFor(() => expect(wrapper.get('tbody').text()).toContain('800\u00a0×\u00a0200'))
    wrapper.unmount()
  })

  it('names the warning icon of an orphaned size without placeholders, and keeps the counted hint above the table', async () => {
    const orphaned: ImagesStatus = {
      ...status,
      sizes: [
        {
          name: 'banner-old',
          width: 800,
          height: 200,
          fit: 'cover',
          source: 'registered',
          format: 'webp',
          quality: 80,
          updatedAt: 0,
          used: false,
          variants: { done: 4, pending: 0, error: 0, failed: 0 },
        },
      ],
      orphaned: { sizes: ['banner-old'], variants: 4 },
    }
    unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => schema }))
    unregisterAll.push(registerEndpoint('/api/admin/images/status', { method: 'GET', handler: () => orphaned }))
    await useSchema().load()

    const wrapper = await mountSuspended(SystemImages)
    const icon = wrapper.get('tbody tr.images__row--orphaned [role="img"]')
    expect(icon.attributes('aria-label')).toBe(en['images.orphanedSize'])
    expect(icon.attributes('aria-label')).not.toContain('{')
    expect(wrapper.get('.images__orphan-hint').text()).toBe('1 orphaned size, 4 variant files.')
    wrapper.unmount()
  })

  it('asks about the orphaned sizes as the dialog description and warns that published pages lose those image versions', async () => {
    const orphaned: ImagesStatus = { ...status, orphaned: { sizes: ['banner-old'], variants: 4 } }
    const prunable: AdminSchema = {
      ...schema,
      capabilities: { ...schema.capabilities, pruneImages: { method: 'POST', path: '/admin/images/prune' } },
    }
    unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => prunable }))
    unregisterAll.push(registerEndpoint('/api/admin/images/status', { method: 'GET', handler: () => orphaned }))
    await useSchema().load()

    const wrapper = await mountSuspended(SystemImages, { attachTo: document.body })
    const remove = wrapper.findAll('button').find((button) => button.text() === en['images.pruneOrphans'])
    if (!remove) throw new Error('expected the remove button')
    await remove.trigger('click')

    await vi.waitFor(() => expect(document.querySelector('.ui-dialog__content')).not.toBeNull())
    const dialog = document.querySelector('.ui-dialog__content')
    const describedBy = dialog?.getAttribute('aria-describedby') ?? ''
    expect(document.getElementById(describedBy)?.textContent).toBe(
      `${en['images.pruneConfirm_one'].replace('{variants}', '4')} ${en['common.irreversible']}`,
    )
    expect(dialog?.querySelector('.prune-dialog__sizes')?.textContent?.replace(/\s+/g, ' ').trim()).toBe(
      'Size: banner-old',
    )
    expect(dialog?.querySelector('[role="note"]')?.textContent).toContain(en['images.prunePublishedLoss'])
    wrapper.unmount()
  })

  it('names every orphaned size, each as a unit of its own, when there are many', async () => {
    const sizes = ['a-1', 'a-2', 'a-3', 'a-4', 'a-5', 'a-6', 'a-7', 'a-8']
    const orphaned: ImagesStatus = { ...status, orphaned: { sizes, variants: 30 } }
    const prunable: AdminSchema = {
      ...schema,
      capabilities: { ...schema.capabilities, pruneImages: { method: 'POST', path: '/admin/images/prune' } },
    }
    unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => prunable }))
    unregisterAll.push(registerEndpoint('/api/admin/images/status', { method: 'GET', handler: () => orphaned }))
    await useSchema().load()

    const wrapper = await mountSuspended(SystemImages, { attachTo: document.body })
    const remove = wrapper.findAll('button').find((button) => button.text() === en['images.pruneOrphans'])
    if (!remove) throw new Error('expected the remove button')
    await remove.trigger('click')

    await vi.waitFor(() => expect(document.querySelector('.prune-dialog__sizes')).not.toBeNull())
    expect(document.querySelector('.prune-dialog__sizes')?.textContent?.replace(/\s+/g, ' ').trim()).toBe(
      'Sizes: a-1, a-2, a-3, a-4, a-5, a-6, a-7, a-8',
    )
    expect(
      [...document.querySelectorAll('.prune-dialog__size')].map((size) => size.textContent?.replace(/,$/, '')),
    ).toEqual(sizes)
    wrapper.unmount()
  })

  it('shows whether a size is in use as a pill with a dot in every row', async () => {
    const row = {
      width: 800,
      height: 200,
      fit: 'cover',
      source: 'registered',
      format: 'webp',
      quality: 80,
      updatedAt: 0,
      variants: { done: 4, pending: 0, error: 0, failed: 0 },
    } as const
    const sized: ImagesStatus = {
      ...status,
      sizes: [
        { ...row, name: 'banner', used: true },
        { ...row, name: 'banner-old', used: false },
      ],
    }
    unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => schema }))
    unregisterAll.push(registerEndpoint('/api/admin/images/status', { method: 'GET', handler: () => sized }))
    await useSchema().load()

    const wrapper = await mountSuspended(SystemImages)
    expect(wrapper.findAll('.ui-table-scroll .images__table tbody .ui-clipped').map((name) => name.text())).toEqual([
      'banner',
      'banner-old',
    ])
    const pills = wrapper.findAll('tbody .ui-badge').map((pill) => [pill.text(), pill.attributes('data-variant')])
    expect(pills).toEqual([
      [en['images.usedYes'], 'success'],
      [en['images.usedNo'], 'muted'],
    ])
    expect(wrapper.findAll('tbody .ui-badge__dot')).toHaveLength(2)
    wrapper.unmount()
  })

  describe('after an action', () => {
    const acting: AdminSchema = {
      ...schema,
      capabilities: {
        ...schema.capabilities,
        registerImageSizes: { method: 'POST', path: '/admin/images/sizes' },
        syncImages: { method: 'POST', path: '/admin/images/sync' },
        pruneImages: { method: 'POST', path: '/admin/images/prune' },
      },
    }

    async function mountActing() {
      const reads = { foreground: 0, acted: false }
      unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => acting }))
      unregisterAll.push(
        registerEndpoint('/api/admin/images/status', {
          method: 'GET',
          handler: (event) => {
            if (event.node.req.headers['x-kestrel-background'] === undefined) reads.foreground++
            return reads.acted
              ? { ...status, failed: { variants: 0, recent: [] } }
              : { ...status, orphaned: { sizes: ['banner-old'], variants: 4 } }
          },
        }),
      )
      unregisterAll.push(
        registerEndpoint('/api/admin/images/retry-failed', {
          method: 'POST',
          handler: () => {
            reads.acted = true
            return { variants: 28, media: 1 }
          },
        }),
      )
      unregisterAll.push(registerEndpoint('/api/admin/images/sizes', { method: 'POST', handler: () => ({}) }))
      unregisterAll.push(
        registerEndpoint('/api/admin/images/sync', {
          method: 'POST',
          handler: () => {
            reads.acted = true
            return runningJob
          },
        }),
      )
      unregisterAll.push(
        registerEndpoint('/api/admin/images/prune', {
          method: 'POST',
          handler: () => {
            reads.acted = true
            return {}
          },
        }),
      )
      await useSchema().load()
      const wrapper = await mountSuspended(SystemImages, { attachTo: document.body })
      const click = async (label: string) =>
        wrapper
          .findAll('button')
          .find((button) => button.text() === label)
          ?.trigger('click')
      return { wrapper, reads, click }
    }

    it('reads the status again at once after retrying the failed variants', async () => {
      const { wrapper, reads, click } = await mountActing()
      await click(en['images.retryFailedShort'])
      await vi.waitFor(() => expect(document.querySelector('.ui-dialog__content')).not.toBeNull())
      const confirm = [...document.querySelectorAll<HTMLButtonElement>('.ui-dialog__footer button')].at(-1)
      confirm?.click()

      await vi.waitFor(() => expect(reads.foreground).toBe(2), { timeout: 2000 })
      await vi.waitFor(() => expect(wrapper.text()).not.toContain(en['images.pillFailed'].replace('{n}', '28')))
      wrapper.unmount()
    })

    it('reads the status again at once after removing the orphaned sizes', async () => {
      const { wrapper, reads, click } = await mountActing()
      await click(en['images.pruneOrphans'])
      await vi.waitFor(() => expect(document.querySelector('.ui-dialog__content')).not.toBeNull())
      const before = reads.foreground
      const confirm = [...document.querySelectorAll<HTMLButtonElement>('.ui-dialog__footer button')].at(-1)
      confirm?.click()

      await vi.waitFor(() => expect(reads.foreground).toBe(before + 1), { timeout: 2000 })
      await vi.waitFor(() => expect(wrapper.text()).not.toContain('banner-old'))
      wrapper.unmount()
    })

    it('reads the status again at once after a sync', async () => {
      const { wrapper, reads, click } = await mountActing()
      await click(en['images.sync'])

      await vi.waitFor(() => expect(reads.foreground).toBe(2), { timeout: 2000 })
      await vi.waitFor(() => expect(wrapper.text()).not.toContain(en['images.pillFailed'].replace('{n}', '28')))
      wrapper.unmount()
    })
  })

  describe('pills and busy states', () => {
    const full: AdminSchema = {
      ...schema,
      capabilities: {
        ...schema.capabilities,
        registerImageSizes: { method: 'POST', path: '/admin/images/sizes' },
        syncImages: { method: 'POST', path: '/admin/images/sync' },
        pruneImages: { method: 'POST', path: '/admin/images/prune' },
      },
    }

    async function mountStatus(next: ImagesStatus) {
      unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => full }))
      unregisterAll.push(registerEndpoint('/api/admin/images/status', { method: 'GET', handler: () => next }))
      await useSchema().load()
      return mountSuspended(SystemImages)
    }

    it('shows failed variants as a danger pill and a clean registry as success', async () => {
      const wrapper = await mountStatus(status)
      const pills = wrapper
        .findAll('.ui-panel__head .ui-badge')
        .map((pill) => [pill.text(), pill.attributes('data-variant')])
      expect(pills.slice(0, 2)).toEqual([
        [en['images.pillCurrent'], 'success'],
        [en['images.pillFailed'].replace('{n}', '28'), 'danger'],
      ])
      wrapper.unmount()
    })

    it('disables the sync and prune buttons while a job runs', async () => {
      const wrapper = await mountStatus({ ...status, job: runningJob, orphaned: { sizes: ['old'], variants: 2 } })
      const head = wrapper.get('.ui-panel__head')
      const labelled = (label: string) => head.findAll('button').find((button) => button.text() === label)
      expect(labelled(en['images.sync'])?.attributes('disabled')).toBeDefined()
      expect(labelled(en['images.pruneOrphans'])?.attributes('disabled')).toBeDefined()
      expect(head.get('.ui-badge').text()).toBe(en['images.pillOrphaned'].replace('{n}', '1'))
      wrapper.unmount()
    })

    it('words a failed job without the library text and reads it as a danger pill', async () => {
      const wrapper = await mountStatus({
        ...status,
        job: { ...runningJob, state: 'error', error: 'sharp: Input buffer contains unsupported image format' },
      })
      expect(wrapper.text()).toContain(en['images.jobFailed'])
      expect(wrapper.text()).not.toContain('sharp:')
      expect(wrapper.get('.ui-panel__head .ui-badge').attributes('data-variant')).toBe('danger')
      wrapper.unmount()
    })

    it('says why a job stopped where the server names a reason of the storage', async () => {
      const wrapper = await mountStatus({
        ...status,
        job: { ...runningJob, state: 'error', error: 'put failed', reason: 'storage-full' },
      })
      expect(wrapper.text()).toContain(en['reason.storage.storage-full'])
      expect(wrapper.text()).not.toContain(en['images.jobFailedHint'])
      wrapper.unmount()
    })
  })
})
