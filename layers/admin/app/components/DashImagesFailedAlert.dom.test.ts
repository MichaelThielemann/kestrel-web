import { computed } from 'vue'
import { boundaryCast } from '#kestrel/cast'
import { mockNuxtImport, mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { AdminSchema, ImagesStatus } from '#kestrel-admin/types/api'
import { de } from '#kestrel-admin/i18n/de'
import { en } from '#kestrel-admin/i18n/en'
import DashImagesFailedAlert from './DashImagesFailedAlert.vue'

const state = vi.hoisted((): { capabilities: Record<string, { method: string; path: string }> } => ({
  capabilities: {},
}))

mockNuxtImport('useSchema', () => () => ({
  schema: computed((): AdminSchema => ({
    locales: { all: ['en'], primary: 'en', prefixPrimary: false },
    collections: [],
    features: [],
    capabilities: boundaryCast<AdminSchema['capabilities']>(state.capabilities, 'json'),
  })),
  error: computed(() => null),
  load: () => Promise.resolve('ok' as const),
  clear: () => {},
}))

const IMAGES = { imagesStatus: { method: 'GET', path: '/admin/images/status' } }
const MANAGE = { eventsDeliveryStatus: { method: 'GET', path: '/admin/events/delivery' } }

type Failed = ImagesStatus['failed']['recent'][number]

const failed = (code: Failed['code'], size: string): Failed => ({
  mediaId: 'med-1',
  size,
  attempts: 3,
  error: 'x',
  code,
  updatedAt: 1,
})

const status = (variants: number, recent: Failed[]): ImagesStatus => ({
  sizes: [],
  job: null,
  orphaned: { sizes: [], variants: 0 },
  registrySeen: true,
  failed: { variants, recent },
})

const plain = (text: string) => text.replaceAll('`', '')

describe('DashImagesFailedAlert', () => {
  it('names the variants in the words of the list it links to', () => {
    expect(en['images.dashFailed_other']).toBe('{n} failed variants – review')
    expect(de['images.dashFailed_other']).toBe('{n} fehlgeschlagene Varianten – prüfen')
  })

  const unregisterAll: (() => void)[] = []

  function answer(body: ImagesStatus, onRequest = () => {}) {
    unregisterAll.push(
      registerEndpoint('/api/admin/images/status', {
        method: 'GET',
        handler: () => {
          onRequest()
          return body
        },
      }),
    )
  }

  afterEach(() => {
    unregisterAll.splice(0).forEach((unregister) => unregister())
    clearNuxtState(['kestrel-admin-system-answers', 'kestrel-admin-system-order'])
  })

  it('links the count to System › Images and names the most frequent cause with its fix for who may change the system', async () => {
    state.capabilities = { ...IMAGES, ...MANAGE }
    answer(
      status(30, [failed('render-timeout', 'a'), failed('render-over-memory', 'b'), failed('render-over-memory', 'c')]),
    )

    const wrapper = await mountSuspended(DashImagesFailedAlert)
    const link = wrapper.get('a')
    expect(link.attributes('href')).toBe('/admin/system?tab=images')
    expect(link.text()).toBe(en['images.dashFailed_other'].replace('{n}', '30'))
    const detail = wrapper.get(`[id="${link.attributes('aria-describedby') ?? 'missing'}"]`)
    expect(detail.text()).toContain(plain(en['images.failure.render-over-memory']))
    expect(detail.text()).toContain(plain(en['images.fix.render-over-memory']))
    expect(detail.text()).not.toContain('`')
    expect(wrapper.get('svg').attributes('data-icon')).toBe('triangle-alert')
    wrapper.unmount()
  })

  it('tells everybody else to replace the file, without the setting name', async () => {
    state.capabilities = IMAGES
    answer(status(1, [failed('render-over-memory', 'b')]))

    const wrapper = await mountSuspended(DashImagesFailedAlert)
    expect(wrapper.get('a').text()).toBe(en['images.dashFailed_one'])
    expect(wrapper.text()).toContain(en['images.fixEditor.render-over-memory'])
    expect(wrapper.text()).not.toContain('memoryLimitMb')
    wrapper.unmount()
  })

  it('tells who may change the system where to look when the most frequent cause is unknown', async () => {
    state.capabilities = { ...IMAGES, ...MANAGE }
    answer(status(2, [failed('unknown', 'a'), failed('unknown', 'b')]))

    const wrapper = await mountSuspended(DashImagesFailedAlert)
    expect(wrapper.get('.dash-images__cause').text()).toBe(en['images.dashCauseUnknown'])
    expect(wrapper.get('.fix-line').text()).toBe(`${en['fix.label']}: ${en['error.serverLog.fix']}`)
    wrapper.unmount()
  })

  it.each([
    [
      'all of them among the newest',
      2,
      ['render-crashed', 'render-crashed'] as const,
      () => en['images.dashCause'].replace('{text}', `${en['images.failureEditor.render-crashed']}`),
    ],
    [
      'more failed than were sent',
      30,
      ['render-crashed', 'render-crashed'] as const,
      () =>
        en['images.dashCauseRecent']
          .replace('{n}', '2')
          .replace('{text}', `${en['images.failureEditor.render-crashed']}`),
    ],
    [
      'one recent entry of several',
      30,
      ['render-crashed'] as const,
      () => en['images.dashCauseNewest'].replace('{text}', `${en['images.failureEditor.render-crashed']}`),
    ],
    ['one unknown entry of several', 30, ['unknown'] as const, () => en['images.dashCauseNewestUnknown']],
    ['an unknown cause', 2, ['unknown', 'unknown'] as const, () => en['images.dashCauseUnknown']],
    [
      'an unknown cause among more than were sent',
      30,
      ['unknown', 'unknown'] as const,
      () => en['images.dashCauseUnknownRecent'].replace('{n}', '2'),
    ],
  ])('says what the most frequent cause was counted over: %s', async (_name, variants, codes, sentence) => {
    state.capabilities = IMAGES
    answer(
      status(
        variants,
        codes.map((code, i) => failed(code, String(i))),
      ),
    )

    const wrapper = await mountSuspended(DashImagesFailedAlert)
    expect(wrapper.get('.dash-images__cause').text()).toBe(sentence())
    expect(wrapper.find('.fix-line').exists() ? wrapper.get('.fix-line').text() : '').toBe(
      `${en['fix.label']}: ${codes[0] === 'unknown' ? en['images.fixUpload'] : en['images.fixAsk']}`,
    )
    wrapper.unmount()
  })

  it('renders nothing when nothing failed', async () => {
    state.capabilities = IMAGES
    answer(status(0, []))

    const wrapper = await mountSuspended(DashImagesFailedAlert)
    expect(wrapper.find('a').exists()).toBe(false)
    expect(wrapper.find('p').exists()).toBe(false)
    wrapper.unmount()
  })

  it('sends no request without the right to open the images of the system area', async () => {
    state.capabilities = {}
    let requests = 0
    answer(status(3, [failed('render-crashed', 'a')]), () => {
      requests += 1
    })

    const wrapper = await mountSuspended(DashImagesFailedAlert)
    expect(requests).toBe(0)
    expect(wrapper.find('a').exists()).toBe(false)
    wrapper.unmount()
  })

  it.each([
    [404, false],
    [500, true],
  ])('answers a %s with an alert: %s', async (code, shown) => {
    state.capabilities = IMAGES
    unregisterAll.push(
      registerEndpoint('/api/admin/images/status', {
        method: 'GET',
        handler: (event) => {
          event.node.res.statusCode = code
          return { error: 'x', code: code === 404 ? 'NOT_FOUND' : 'INTERNAL', retryable: false }
        },
      }),
    )

    const wrapper = await mountSuspended(DashImagesFailedAlert)
    expect(wrapper.find('[role="alert"]').exists()).toBe(shown)
    if (shown)
      expect(wrapper.get('[role="alert"]').classes()).toEqual(
        expect.arrayContaining(['ui-alert--error', 'ui-alert--band']),
      )
    expect(wrapper.find('a').exists()).toBe(false)
    wrapper.unmount()
  })
})
