import { mockNuxtImport, mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { getQuery } from 'h3'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { computed, defineComponent, h, ref } from 'vue'
import type { AdminSchema, ImagesFailedVariant } from '#kestrel-admin/types/api'
import { useSchema } from '#kestrel-admin/composables/useSchema'
import { boundaryCast } from '#kestrel/cast'
import { en } from '#kestrel-admin/i18n/en'
import SystemImagesFailures from './SystemImagesFailures.vue'

const schema: AdminSchema = {
  locales: { all: ['en'], primary: 'en', prefixPrimary: false },
  collections: [],
  features: [],
  capabilities: { listMedia: { method: 'GET', path: '/media' } },
}
mockNuxtImport('useSchema', () => () => ({
  schema: computed(() => schema),
  error: computed(() => null),
  load: () => Promise.resolve('ok' as const),
  clear: () => {},
}))

const recent: ImagesFailedVariant[] = [
  {
    mediaId: 'med-1',
    size: 'thumb',
    attempts: 3,
    error: 'render timed out after 30000ms',
    updatedAt: Date.UTC(2026, 8, 19, 10, 0, 0),
  },
  { mediaId: 'med-2', size: 'hero', attempts: 5, error: null, updatedAt: Date.UTC(2026, 8, 19, 9, 0, 0) },
]

describe('SystemImagesFailures', () => {
  it('renders the empty state when nothing failed', async () => {
    const wrapper = await mountSuspended(SystemImagesFailures, { props: { variants: 0, recent: [] } })

    expect(wrapper.text()).toContain(en['images.noFailures'])
    expect(wrapper.find('table').exists()).toBe(false)
  })

  describe('with the media list available', () => {
    const unregister: (() => void)[] = []

    beforeEach(async () => {
      unregister.push(
        registerEndpoint('/api/media', {
          method: 'GET',
          handler: (event) => {
            const ids = String(getQuery(event).ids ?? '').split(',')
            const known: Record<string, string> = { 'med-1': 'harbour.jpg' }
            return { items: ids.filter((id) => known[id]).map((id) => ({ id, filename: known[id] })), total: 1 }
          },
        }),
      )
      await useSchema().load()
    })

    afterEach(() => {
      delete schema.capabilities.eventsDeliveryStatus
      unregister.splice(0).forEach((fn) => fn())
    })

    it('stacks each failure into a card on a narrow screen, every value under its column name', async () => {
      const wrapper = await mountSuspended(SystemImagesFailures, { props: { variants: 2, recent } })

      expect(wrapper.get('table').classes()).toContain('ui-table--stack')
      expect(
        wrapper
          .findAll('tbody tr')[0]!
          .findAll('td')
          .map((td) => td.attributes('data-label')),
      ).toEqual([
        en['images.colMedia'],
        en['images.colSizeName'],
        en['images.colAttempts'],
        en['images.colError'],
        en['images.colWhen'],
      ])
    })

    it('lets a long file name break at its own separators', async () => {
      const wrapper = await mountSuspended(SystemImagesFailures, { props: { variants: 2, recent } })
      await vi.waitFor(() => expect(wrapper.find('a').exists()).toBe(true))

      expect(wrapper.get('a').findAll('wbr').length).toBeGreaterThan(0)
    })

    it('names the file, links to it, translates the error and keeps the raw text behind a disclosure', async () => {
      schema.capabilities.eventsDeliveryStatus = { method: 'GET', path: '/admin/events/delivery' }
      const wrapper = await mountSuspended(SystemImagesFailures, { props: { variants: 7, recent } })
      await vi.waitFor(() => expect(wrapper.find('a').exists()).toBe(true))

      const rows = wrapper.findAll('tbody tr')
      expect(rows).toHaveLength(2)

      const link = rows[0]!.get('a')
      expect(link.text()).toBe('harbour.jpg')
      expect(link.attributes('href')).toBe('/admin/media?file=med-1')
      expect(rows[0]!.text()).toContain('thumb')
      expect(rows[0]!.get('[data-numeric]').text()).toBe('3')
      expect(rows[0]!.get('.images-failures__error').text()).toContain(en['reason.seeServerMessage'])
      expect(rows[0]!.get('.images-failures__error details code').text()).toBe('render timed out after 30000ms')
      expect(rows[0]!.get('.images-failures__error summary').attributes('aria-label')).toBe(
        `${en['reason.serverMessage']}: ${en['images.colError']}`,
      )
      expect(rows[0]!.get('.images-failures__when time').attributes('tabindex')).toBe('0')
      expect(rows[0]!.find('[title]').exists()).toBe(false)

      expect(rows[1]!.find('a').exists()).toBe(false)
      expect(rows[1]!.get('.images-failures__media').text()).toContain(en['field.media.notFound'])
      expect(rows[1]!.get('.images-failures__media details code').text()).toBe('med-2')
      expect(rows[1]!.get('.images-failures__error').text()).toBe('—no value')
    })

    it('names each failure by its code and keeps the generic message for unknown, a missing and an unfamiliar code', async () => {
      const coded: ImagesFailedVariant[] = [
        { ...recent[0]!, size: 'a', code: 'render-timeout' },
        { ...recent[0]!, size: 'b', code: 'undecodable', error: 'Input image exceeds pixel limit' },
        { ...recent[0]!, size: 'c', code: 'storage-write-failed', error: null },
        { ...recent[0]!, size: 'd', code: 'unknown' },
        { ...recent[0]!, size: 'e' },
        boundaryCast<ImagesFailedVariant>({ ...recent[0]!, size: 'f', code: 'disk-full' }, 'json'),
      ]
      const wrapper = await mountSuspended(SystemImagesFailures, { props: { variants: 6, recent: coded } })
      await vi.waitFor(() => expect(wrapper.find('a').exists()).toBe(true))

      const cells = wrapper.findAll('tbody tr .images-failures__error')
      expect(cells.map((cell) => cell.get('.ui-failure-lines__cause').text())).toEqual([
        en['images.failure.render-timeout'],
        en['images.failure.undecodable'],
        en['images.failure.storage-write-failed'],
        en['images.failureGeneric'],
        en['images.failureGeneric'],
        en['images.failureGeneric'],
      ])
      expect(cells.map((cell) => (cell.find('.fix-line').exists() ? cell.get('.fix-line').text() : ''))).toEqual([
        `${en['fix.label']}: ${en['images.fixEditor.render-timeout']}`,
        `${en['fix.label']}: ${en['images.fixEditor.undecodable']}`,
        `${en['fix.label']}: ${en['images.fixAsk']}`,
        `${en['fix.label']}: ${en['images.fixUpload']}`,
        `${en['fix.label']}: ${en['images.fixUpload']}`,
        `${en['fix.label']}: ${en['images.fixUpload']}`,
      ])
      expect(cells.map((cell) => cell.find('details').exists())).toEqual([false, false, false, false, false, false])
      expect(wrapper.text()).not.toContain('disk-full')
    })

    it('says to who may change the system that the server names no known reason', async () => {
      schema.capabilities.eventsDeliveryStatus = { method: 'GET', path: '/admin/events/delivery' }
      const wrapper = await mountSuspended(SystemImagesFailures, { props: { variants: 1, recent: [recent[0]!] } })

      const cell = wrapper.get('.images-failures__error')
      expect(cell.get('.ui-failure-lines__cause').text()).toBe(en['reason.seeServerMessage'])
      expect(cell.get('.server-message code').text()).toBe('render timed out after 30000ms')
      delete schema.capabilities.eventsDeliveryStatus
    })

    it('keeps the text of the server from who may not change the system, who is told what to do', async () => {
      const wrapper = await mountSuspended(SystemImagesFailures, { props: { variants: 1, recent: [recent[0]!] } })

      const cell = wrapper.get('.images-failures__error')
      expect(cell.text()).toBe(`${en['images.failureGeneric']}${en['fix.label']}: ${en['images.fixUpload']}`)
      expect(wrapper.text()).not.toContain('30000ms')
    })

    it('counts a single shown failure in the singular', async () => {
      const wrapper = await mountSuspended(SystemImagesFailures, { props: { variants: 7, recent: [recent[0]!] } })

      expect(wrapper.get('.images-failures__count').text()).toBe(
        (en['images.failedCountNewest'] ?? '—').replace('{variants}', '7'),
      )
    })

    it('gives the two disclosures of one row different accessible names', async () => {
      schema.capabilities.eventsDeliveryStatus = { method: 'GET', path: '/admin/events/delivery' }
      const wrapper = await mountSuspended(SystemImagesFailures, {
        props: { variants: 7, recent: [{ ...recent[0]!, mediaId: 'med-2' }] },
      })
      await vi.waitFor(() => expect(wrapper.find('.images-failures__media details').exists()).toBe(true))

      const labels = wrapper.findAll('tbody tr summary').map((summary) => summary.attributes('aria-label'))
      expect(labels).toHaveLength(2)
      expect(new Set(labels).size).toBe(2)
      expect(labels.map((label) => label?.split(':')[0]).toSorted()).toEqual(
        [en['reason.serverMessage'], en['replication.noteDetails']].toSorted(),
      )
    })

    it('keeps an opened disclosure open when a poll delivers the same rows again or one more', async () => {
      schema.capabilities.eventsDeliveryStatus = { method: 'GET', path: '/admin/events/delivery' }
      unregister.push(
        registerEndpoint('/api/media', {
          method: 'GET',
          handler: () => ({ items: [{ id: 'med-1', filename: 'harbour.jpg' }], total: 1 }),
        }),
      )
      const rowsProp = ref<ImagesFailedVariant[]>(recent.map((row) => ({ ...row })))
      const wrapper = await mountSuspended(
        defineComponent({ setup: () => () => h(SystemImagesFailures, { variants: 3, recent: rowsProp.value }) }),
        { attachTo: document.body },
      )
      await vi.waitFor(() => expect(wrapper.find('a').exists()).toBe(true))
      const opened = () =>
        wrapper
          .findAll('tbody tr')
          .slice(0, 2)
          .map((row) => row.findAll('details').map((d) => (d.element as HTMLDetailsElement).open))

      await wrapper.findAll('tbody tr')[0]!.get('summary').trigger('click')
      await wrapper.findAll('tbody tr')[1]!.get('summary').trigger('click')
      expect(opened()).toEqual([[true], [true]])

      rowsProp.value = recent.map((row) => ({ ...row, updatedAt: row.updatedAt + 1 }))
      await new Promise((resolve) => setTimeout(resolve, 80))
      expect(opened()).toEqual([[true], [true]])

      rowsProp.value = [
        ...recent.map((row) => ({ ...row })),
        { mediaId: 'med-9', size: 'card', attempts: 1, error: 'x', updatedAt: 1 },
      ]
      await new Promise((resolve) => setTimeout(resolve, 80))
      expect(wrapper.findAll('tbody tr')).toHaveLength(3)
      expect(opened()).toEqual([[true], [true]])
      wrapper.unmount()
    })

    it('shows the pending placeholder, not the not-found label, for a row that arrives after the first answer', async () => {
      const rowsProp = ref<ImagesFailedVariant[]>([recent[0]!])
      let release: () => void = () => undefined
      const gate = new Promise<void>((resolve) => {
        release = resolve
      })
      unregister.push(
        registerEndpoint('/api/media', {
          method: 'GET',
          handler: async (event) => {
            const ids = String(getQuery(event).ids ?? '').split(',')
            if (ids.includes('med-3')) await gate
            return {
              items: ids.filter((id) => id === 'med-1').map((id) => ({ id, filename: 'harbour.jpg' })),
              total: 1,
            }
          },
        }),
      )
      const wrapper = await mountSuspended(
        defineComponent({ setup: () => () => h(SystemImagesFailures, { variants: 2, recent: rowsProp.value }) }),
      )
      await vi.waitFor(() => expect(wrapper.find('a').exists()).toBe(true))

      rowsProp.value = [recent[0]!, { ...recent[1]!, mediaId: 'med-3' }]
      await vi.waitFor(() => expect(wrapper.findAll('tbody tr')).toHaveLength(2))

      const second = wrapper.findAll('tbody tr')[1]!
      expect(second.find('[data-test="name-pending"]').exists()).toBe(true)
      expect(second.text()).not.toContain(en['field.media.notFound'])
      release()
      await vi.waitFor(() => expect(second.text()).toContain(en['field.media.notFound']))
    })

    it('reserves the name cell without showing the id while the lookup is pending', async () => {
      let release: () => void = () => undefined
      const gate = new Promise<void>((resolve) => {
        release = resolve
      })
      unregister.push(
        registerEndpoint('/api/media', {
          method: 'GET',
          handler: async () => {
            await gate
            return { items: [], total: 0 }
          },
        }),
      )

      const wrapper = await mountSuspended(SystemImagesFailures, { props: { variants: 7, recent } })

      const pending = wrapper.get('[data-test="name-pending"]')
      expect(pending.text()).toBe(en['media.loading'])
      expect(wrapper.text()).not.toContain('med-1')
      release()
      await vi.waitFor(() => expect(wrapper.find('[data-test="name-pending"]').exists()).toBe(false))
    })
  })

  describe('without the media list', () => {
    afterEach(() => {
      schema.capabilities.listMedia = { method: 'GET', path: '/media' }
    })

    it('labels the file neutrally and keeps the id in the technical details', async () => {
      delete schema.capabilities.listMedia
      const wrapper = await mountSuspended(SystemImagesFailures, { props: { variants: 7, recent } })

      const cell = wrapper.findAll('tbody tr')[0]!.get('.images-failures__media')
      expect(cell.text()).toContain(en['images.fileUnknown'])
      expect(cell.get('details code').text()).toBe('med-1')
      expect(cell.find('a').exists()).toBe(false)
    })
  })

  it('reports the total next to the sample size', async () => {
    const wrapper = await mountSuspended(SystemImagesFailures, { props: { variants: 7, recent } })

    expect(wrapper.get('.images-failures__count').text()).toBe(
      (en['images.failedCount_other'] ?? '').replace('{variants}', '7').replace('{shown}', '2'),
    )
  })

  describe('failure texts', () => {
    const failure = (code: ImagesFailedVariant['code'], size: string): ImagesFailedVariant => ({
      mediaId: 'med-1',
      size,
      attempts: 3,
      error: 'the render process went over memoryLimitMb (150 MB)',
      code,
      updatedAt: 1,
    })
    const plain = (text: string) => text.replaceAll('`', '')

    afterEach(() => {
      delete schema.capabilities.eventsDeliveryStatus
    })

    it('starts with the cause, the size standing in its own column, and ends with the fix for who may change the system', async () => {
      schema.capabilities.eventsDeliveryStatus = { method: 'GET', path: '/admin/events/delivery' }
      const wrapper = await mountSuspended(SystemImagesFailures, {
        props: { variants: 1, recent: [failure('render-over-memory', 'large')] },
      })

      expect(wrapper.get('.ui-failure-lines__cause').text()).toBe(en['images.failure.render-over-memory'])
      expect(wrapper.get('.fix-line').text()).toBe(`${en['fix.label']}: ${plain(en['images.fix.render-over-memory'])}`)
      expect(wrapper.get('.fix-line code').text()).toBe('isolation.memoryLimitMb')
    })

    it('says to everybody else how to replace the file', async () => {
      const wrapper = await mountSuspended(SystemImagesFailures, {
        props: { variants: 1, recent: [failure('render-over-memory', 'large')] },
      })

      const fix = wrapper.get('.fix-line').text()
      expect(fix).toContain(en['images.fixEditor.render-over-memory'])
      expect(fix).not.toContain('memoryLimitMb')
    })
  })
})
