import { mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { flushPromises, type VueWrapper } from '@vue/test-utils'
import { readBody, setResponseStatus } from 'h3'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { AdminSchema } from '#kestrel-admin/types/api'
import { en } from '#kestrel-admin/i18n/en'
import { useSchema } from '../composables/useSchema'
import TransferExport from './TransferExport.vue'

const collection = (name: string): AdminSchema['collections'][number] => ({
  name,
  mode: 'multi',
  translatable: true,
  routed: false,
  published: false,
  hasSlug: false,
  seo: false,
  status: false,
  layoutField: false,
  blocks: { enabled: false },
  editor: 'fields',
  nav: true,
  placement: 'rail',
  fields: {},
  capabilities: { listAll: { method: 'GET', path: `/admin/${name}` } },
})

const schema: AdminSchema = {
  locales: { all: ['en'], primary: 'en', prefixPrimary: false },
  collections: [collection('pages'), collection('news')],
  features: [],
  capabilities: {
    listMedia: { method: 'GET', path: '/media' },
    startTransferExport: { method: 'POST', path: '/admin/transfer/exports' },
    readTransferExport: { method: 'GET', path: '/admin/transfer/exports/:id' },
    cancelTransferExport: { method: 'POST', path: '/admin/transfer/exports/:id/cancel' },
    describeTransferExport: { method: 'POST', path: '/admin/transfer/describe' },
  },
}

const some = { pages: ['body'] }
const none = {}
type Answer = Record<string, string[]> | 'fails' | 'gateway' | Promise<Record<string, string[]>>

const unregister: (() => void)[] = []
let wrapper: VueWrapper | undefined

afterEach(() => {
  wrapper?.unmount()
  wrapper = undefined
  unregister.splice(0).forEach((stop) => stop())
  useSchema().clear()
  document.body.innerHTML = ''
})

async function mountExport(answers: Answer[], { refused = false, refusals = Infinity, gone = false } = {}) {
  const started: unknown[] = []
  const asked: unknown[] = []
  unregister.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => schema }))
  unregister.push(
    registerEndpoint('/api/admin/transfer/describe', {
      method: 'POST',
      handler: async (event) => {
        asked.push(await readBody(event))
        const answer = await answers[Math.min(asked.length, answers.length) - 1]
        if (answer === 'gateway') {
          setResponseStatus(event, 502)
          return { statusCode: 502, message: 'Bad Gateway' }
        }
        if (answer !== 'fails') return { omittableBlockFields: answer }
        setResponseStatus(event, 500)
        return { error: 'x', code: 'INTERNAL' }
      },
    }),
  )
  unregister.push(
    registerEndpoint('/api/admin/transfer/exports', {
      method: 'POST',
      handler: async (event) => {
        started.push(await readBody(event))
        if (!refused || started.length > refusals) return { id: 'e1', phase: 'exporting' }
        setResponseStatus(event, 400)
        return { error: 'x', code: 'VALIDATION_FAILED', details: { reason: 'omit-hidden-blocks' } }
      },
    }),
  )
  if (gone)
    unregister.push(
      registerEndpoint('/api/admin/transfer/exports/e1', {
        method: 'GET',
        handler: (event) => {
          setResponseStatus(event, 404)
          return { error: 'x', code: 'NOT_FOUND' }
        },
      }),
    )
  await useSchema().load()
  wrapper = await mountSuspended(TransferExport, { attachTo: document.body })
  return { wrapper, started, asked }
}

const switchOf = (view: VueWrapper) => view.find('[role="switch"]')
const failure = (view: VueWrapper) => view.find('[data-test="export-describe-failed"]')
const startButton = (view: VueWrapper) =>
  view.findAll('button').find((button) => button.text() === en['transfer.export.start'])!
const checkbox = (view: VueWrapper, label: string) =>
  view
    .findAll('label')
    .find((found) => found.text() === label)!
    .get('input')
const chooseMedia = (view: VueWrapper, on: boolean) => checkbox(view, en['transfer.area.media']).setValue(on)
const offered = (view: VueWrapper) => vi.waitFor(() => expect(switchOf(view).exists()).toBe(true), { timeout: 3000 })
const held = () => {
  let answer: (fields: Record<string, string[]>) => void = () => {}
  const pending = new Promise<Record<string, string[]>>((resolve) => {
    answer = resolve
  })
  return { pending, answer }
}

describe('export with hidden blocks left out while the question about them fails', () => {
  it('keeps the switch and sends the choice', async () => {
    const { wrapper, started, asked } = await mountExport([some, 'fails'])
    await offered(wrapper)
    await switchOf(wrapper).trigger('click')
    await chooseMedia(wrapper, false)
    await vi.waitFor(() => expect(failure(wrapper).exists()).toBe(true), { timeout: 3000 })
    expect(asked).toHaveLength(2)
    expect(switchOf(wrapper).attributes('aria-checked')).toBe('true')

    await startButton(wrapper).trigger('click')
    await vi.waitFor(() => expect(started).toHaveLength(1))
    expect(started[0]).toMatchObject({ omitHiddenBlocks: true })
  })

  it('says what failed and what to do, and offers the switch although it was never answered', async () => {
    const { wrapper, started } = await mountExport(['fails'])
    await vi.waitFor(() => expect(failure(wrapper).exists()).toBe(true), { timeout: 3000 })
    expect(failure(wrapper).text()).toContain(en['transfer.error.describe'])
    expect(failure(wrapper).text()).toContain(en['fix.label'])
    expect(switchOf(wrapper).attributes('aria-checked')).toBe('false')

    await switchOf(wrapper).trigger('click')
    await startButton(wrapper).trigger('click')
    await vi.waitFor(() => expect(started).toHaveLength(1))
    expect(started[0]).toMatchObject({ omitHiddenBlocks: true })
  })

  it('asks again on retry, takes the note away once answered and keeps the focus in the form', async () => {
    const { wrapper, asked } = await mountExport(['fails', some])
    await vi.waitFor(() => expect(failure(wrapper).exists()).toBe(true), { timeout: 3000 })

    await wrapper.get('[data-test="export-describe-retry"]').trigger('click')

    await vi.waitFor(() => expect(failure(wrapper).exists()).toBe(false), { timeout: 3000 })
    expect(asked).toHaveLength(2)
    await vi.waitFor(() => expect(document.activeElement).toBe(switchOf(wrapper).element))
  })

  it('says that the server refused to leave out blocks it does not have, with the switch there to turn off', async () => {
    const { wrapper, started } = await mountExport(['fails'], { refused: true })
    await vi.waitFor(() => expect(failure(wrapper).exists()).toBe(true), { timeout: 3000 })
    await switchOf(wrapper).trigger('click')
    await startButton(wrapper).trigger('click')

    await vi.waitFor(() => expect(wrapper.text()).toContain(en['reason.transfer.omit-hidden-blocks']))
    expect(started[0]).toMatchObject({ omitHiddenBlocks: true })
    expect(wrapper.text()).toContain(en['reason.transfer.omit-hidden-blocks.fix'])
    expect(switchOf(wrapper).exists()).toBe(true)
  })

  it('shows that refusal as a warning that takes the place of the failed question', async () => {
    const { wrapper } = await mountExport(['fails'], { refused: true })
    await vi.waitFor(() => expect(failure(wrapper).exists()).toBe(true), { timeout: 3000 })
    await switchOf(wrapper).trigger('click')
    await startButton(wrapper).trigger('click')
    await vi.waitFor(() => expect(wrapper.text()).toContain(en['reason.transfer.omit-hidden-blocks']))

    expect(failure(wrapper).exists()).toBe(false)
    const alerts = wrapper.findAll('[role="alert"]')
    expect(alerts).toHaveLength(1)
    expect(alerts[0]!.classes()).toContain('ui-alert--warning')
  })

  it('takes the refusal back once the switch is turned off', async () => {
    const { wrapper } = await mountExport(['fails'], { refused: true })
    await vi.waitFor(() => expect(failure(wrapper).exists()).toBe(true), { timeout: 3000 })
    await switchOf(wrapper).trigger('click')
    await startButton(wrapper).trigger('click')
    await vi.waitFor(() => expect(wrapper.text()).toContain(en['reason.transfer.omit-hidden-blocks']))

    await switchOf(wrapper).trigger('click')

    expect(wrapper.text()).not.toContain(en['reason.transfer.omit-hidden-blocks'])
    expect(switchOf(wrapper).exists()).toBe(true)
  })

  it('takes the refusal back with the switch when the answer arrives late', async () => {
    const later = held()
    const { wrapper } = await mountExport([some, later.pending], { refused: true })
    await offered(wrapper)
    await switchOf(wrapper).trigger('click')
    await chooseMedia(wrapper, false)
    await startButton(wrapper).trigger('click')
    await vi.waitFor(() => expect(wrapper.text()).toContain(en['reason.transfer.omit-hidden-blocks']), {
      timeout: 6000,
    })

    later.answer(none)

    await vi.waitFor(() => expect(switchOf(wrapper).exists()).toBe(false))
    expect(wrapper.text()).not.toContain(en['reason.transfer.omit-hidden-blocks'])
  }, 12_000)

  it('keeps saying that an export is gone although an earlier start was refused', async () => {
    const { wrapper, started } = await mountExport([some], { refused: true, refusals: 1, gone: true })
    await offered(wrapper)
    await switchOf(wrapper).trigger('click')
    await startButton(wrapper).trigger('click')
    await vi.waitFor(() => expect(wrapper.text()).toContain(en['reason.transfer.omit-hidden-blocks']))
    await vi.waitFor(() => expect(startButton(wrapper).attributes('aria-disabled')).toBeUndefined())

    await startButton(wrapper).trigger('click')
    await vi.waitFor(() => expect(started).toHaveLength(2))
    await vi.waitFor(() => expect(wrapper.text()).toContain(en['transfer.export.gone']), { timeout: 4000 })
    await new Promise((resolve) => setTimeout(resolve, 400))
    await flushPromises()

    expect(wrapper.text()).toContain(en['transfer.export.gone'])
  }, 12_000)

  it('drops that refusal once the choice changes', async () => {
    const { wrapper } = await mountExport(['fails', none], { refused: true })
    await vi.waitFor(() => expect(failure(wrapper).exists()).toBe(true), { timeout: 3000 })
    await switchOf(wrapper).trigger('click')
    await startButton(wrapper).trigger('click')
    await vi.waitFor(() => expect(wrapper.text()).toContain(en['reason.transfer.omit-hidden-blocks']))

    await chooseMedia(wrapper, false)

    expect(wrapper.text()).not.toContain(en['reason.transfer.omit-hidden-blocks'])
    await vi.waitFor(() => expect(switchOf(wrapper).exists()).toBe(false), { timeout: 3000 })
    expect(failure(wrapper).exists()).toBe(false)
  })
})

describe('export with hidden blocks left out while the question about them is under way', () => {
  it('waits for the answer with the form locked, then sends the choice', async () => {
    const later = held()
    const { wrapper, started, asked } = await mountExport([some, later.pending])
    await offered(wrapper)
    await switchOf(wrapper).trigger('click')
    await chooseMedia(wrapper, false)
    expect(switchOf(wrapper).exists()).toBe(true)

    await startButton(wrapper).trigger('click')
    await vi.waitFor(() => expect(asked).toHaveLength(2))
    expect(started).toHaveLength(0)
    expect(switchOf(wrapper).attributes('disabled')).toBeDefined()
    expect(checkbox(wrapper, en['transfer.area.media']).attributes('disabled')).toBeDefined()

    later.answer(some)
    await vi.waitFor(() => expect(started).toHaveLength(1))
    expect(started[0]).toMatchObject({ omitHiddenBlocks: true })
  })

  it('does not hold an export back for a choice that is off', async () => {
    const { wrapper, started } = await mountExport([held().pending])
    await startButton(wrapper).trigger('click')

    await vi.waitFor(() => expect(started).toHaveLength(1), { timeout: 1500 })
    expect(started[0]).not.toHaveProperty('omitHiddenBlocks')
  })

  it('sends the choice after a few seconds when no answer comes', async () => {
    const { wrapper, started } = await mountExport([some, held().pending])
    await offered(wrapper)
    await switchOf(wrapper).trigger('click')
    await chooseMedia(wrapper, false)

    await startButton(wrapper).trigger('click')

    await vi.waitFor(() => expect(started).toHaveLength(1), { timeout: 6000 })
    expect(started[0]).toMatchObject({ omitHiddenBlocks: true })
  }, 10_000)

  it('takes the answer for the latest choice when an earlier one arrives after it', async () => {
    const first = held()
    const { wrapper, asked } = await mountExport([first.pending, some])
    await vi.waitFor(() => expect(asked).toHaveLength(1), { timeout: 3000 })
    await chooseMedia(wrapper, false)
    await offered(wrapper)

    first.answer(none)
    await new Promise((resolve) => setTimeout(resolve, 100))
    await flushPromises()

    expect(switchOf(wrapper).exists()).toBe(true)
  })
})

describe('export form when asking about hidden blocks fails', () => {
  it('says what starting an export does with them', async () => {
    const { wrapper } = await mountExport(['fails'])
    await vi.waitFor(() => expect(failure(wrapper).exists()).toBe(true), { timeout: 3000 })
    expect(failure(wrapper).text()).toContain(en['transfer.error.describe.start'])
  })

  it('treats an answer of a proxy as a failed question, not as an unsaved change', async () => {
    const { wrapper } = await mountExport(['gateway'])
    await vi.waitFor(() => expect(failure(wrapper).exists()).toBe(true), { timeout: 3000 })
    expect(failure(wrapper).text()).toContain(en['transfer.error.describe'])
    expect(failure(wrapper).text()).toContain(en['transfer.error.describe.start'])
  })

  it('takes the note back once nothing is chosen', async () => {
    const { wrapper } = await mountExport(['fails'])
    await vi.waitFor(() => expect(failure(wrapper).exists()).toBe(true), { timeout: 3000 })

    for (const label of ['Pages', 'News', en['transfer.area.media']]) await checkbox(wrapper, label).setValue(false)

    expect(failure(wrapper).exists()).toBe(false)
  })

  it('neither asks nor offers the switch while no content is chosen', async () => {
    const { wrapper, asked } = await mountExport(['fails'])
    await checkbox(wrapper, 'Pages').setValue(false)
    await checkbox(wrapper, 'News').setValue(false)
    await new Promise((resolve) => setTimeout(resolve, 600))
    await flushPromises()

    expect(asked).toHaveLength(0)
    expect(switchOf(wrapper).exists()).toBe(false)
    expect(failure(wrapper).exists()).toBe(false)
  })
})

describe('export form left while the start waits for the answer', () => {
  it('starts no export', async () => {
    const later = held()
    const { wrapper: view, started, asked } = await mountExport([some, later.pending])
    await offered(view)
    await switchOf(view).trigger('click')
    await chooseMedia(view, false)
    await startButton(view).trigger('click')
    await vi.waitFor(() => expect(asked).toHaveLength(2))

    view.unmount()
    wrapper = undefined
    later.answer(some)
    await new Promise((resolve) => setTimeout(resolve, 300))
    await flushPromises()

    expect(started).toHaveLength(0)
  })
})
