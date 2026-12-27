import { defineComponent, nextTick, ref } from 'vue'
import { mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { createError, getQuery, setResponseStatus } from 'h3'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { boundaryCast } from '#kestrel/cast'
import type { AdminCollection } from '#kestrel-admin/types/kestrel'
import { en } from '#kestrel-admin/i18n/en'
import type { EditorExpose } from '../utils/editor-expose'
import { useSchema } from './useSchema'
import { useToast } from './useToast'
import { useWorkflowControls } from './useWorkflowControls'

const collection = boundaryCast<AdminCollection>(
  {
    name: 'blog',
    translatable: false,
    workflow: { field: 'status', live: 'published', draft: 'draft' },
    workflowStatus: { method: 'GET', path: '/admin/blog/:id/workflow' },
    transitions: [
      {
        name: 'publish',
        from: ['draft'],
        to: 'published',
        comment: 'none',
        run: { method: 'POST', path: '/admin/blog/:id/transitions/publish' },
        schedule: { method: 'PUT', path: '/admin/blog/:id/transitions/publish/schedule' },
        unschedule: { method: 'DELETE', path: '/admin/blog/:id/transitions/publish/schedule' },
      },
    ],
  },
  'json',
)

afterEach(() => useToast().clear())

describe('useWorkflowControls', () => {
  it('keeps unsaved input when the step it repeats had arrived, and says that it is not saved', async () => {
    let runs = 0
    registerEndpoint('/api/admin/blog/b8/workflow', {
      method: 'GET',
      handler: () => ({
        collection: 'blog',
        documentId: 'b8',
        locale: 'de',
        state: runs === 0 ? 'draft' : 'published',
        options: [],
        schedules: [],
      }),
    })
    registerEndpoint('/api/admin/blog/b8/transitions/publish', {
      method: 'POST',
      handler: (event) => {
        runs += 1
        setResponseStatus(event, 502)
        return 'Bad gateway'
      },
    })
    const calls: string[] = []
    const editor = boundaryCast<EditorExpose>(
      {
        dirty: false,
        savedStatus: 'draft',
        pageUpdatedAt: 7,
        workingCopy: { pending: false },
        leavesLive: () => false,
        snapshotDelivery: () => Promise.resolve(),
        saveBeforeStep: () => {
          calls.push('save')
          return Promise.resolve('saved')
        },
        sync: () => {
          calls.push('sync')
          return Promise.resolve()
        },
        reload: () => {
          calls.push('reload')
          return Promise.resolve()
        },
        checkFreshness: () => {
          calls.push('freshness')
          return Promise.resolve()
        },
        holdSaves: (work: () => Promise<unknown>) => work(),
      },
      'json',
    )
    let controls: ReturnType<typeof useWorkflowControls> | undefined
    const Probe = defineComponent({
      setup() {
        controls = useWorkflowControls({
          collection: ref(collection),
          id: 'b8',
          locale: () => 'de',
          editor: () => editor,
        })
        return () => null
      },
    })
    const wrapper = await mountSuspended(Probe)
    const toasts = useToast()

    controls?.run('publish')
    await vi.waitFor(() => expect(toasts.items.map((toast) => toast.type)).toEqual(['error']))
    await vi.waitFor(() => expect(controls?.busy.value).toBe(false))
    editor.dirty = true
    controls?.run('publish')

    await vi.waitFor(() =>
      expect(toasts.items.map((toast) => [toast.type, toast.message])).toEqual([
        ['warning', en['workflow.alreadyDoneUnsaved']],
      ]),
    )
    expect(calls).toEqual(['freshness'])
    expect(runs).toBe(1)
    wrapper.unmount()
  })

  it('offers no step where the account does not see when the entry was stored, and says why', async () => {
    registerEndpoint('/api/admin/blog/b11/workflow', {
      method: 'GET',
      handler: () => ({
        collection: 'blog',
        documentId: 'b11',
        locale: 'de',
        state: 'draft',
        options: [],
        schedules: [],
      }),
    })
    const editor = boundaryCast<EditorExpose>(
      { dirty: false, savedStatus: 'draft', pageUpdatedAt: null, workingCopy: { pending: false } },
      'json',
    )
    let controls: ReturnType<typeof useWorkflowControls> | undefined
    const Probe = defineComponent({
      setup() {
        controls = useWorkflowControls({
          collection: ref({ ...collection, versionHidden: true as const }),
          id: 'b11',
          locale: () => 'de',
          editor: () => editor,
        })
        return () => null
      },
    })
    const wrapper = await mountSuspended(Probe)
    await vi.waitFor(() => expect(controls?.views.value).toHaveLength(1))
    expect(controls?.views.value[0]).toMatchObject({
      available: false,
      reason: `${en['error.versionHidden']}\nFix: ${en['error.versionHidden.fix']}`,
    })
    expect(controls?.views.value.map(({ transition }) => transition.schedule)).toEqual([undefined])
    wrapper.unmount()
  })

  it('ends the step without a message when the person says no to the save before it', async () => {
    registerEndpoint('/api/admin/blog/b10/workflow', {
      method: 'GET',
      handler: () => ({
        collection: 'blog',
        documentId: 'b10',
        locale: 'de',
        state: 'draft',
        options: [],
        schedules: [],
      }),
    })
    const asked: boolean[] = []
    const editor = boundaryCast<EditorExpose>(
      {
        dirty: true,
        savedStatus: 'draft',
        pageUpdatedAt: 7,
        workingCopy: { pending: false },
        leavesLive: () => false,
        saveBeforeStep: (publishing: boolean) => {
          asked.push(publishing)
          return Promise.resolve('declined')
        },
      },
      'json',
    )
    let controls: ReturnType<typeof useWorkflowControls> | undefined
    const Probe = defineComponent({
      setup() {
        controls = useWorkflowControls({
          collection: ref(collection),
          id: 'b10',
          locale: () => 'de',
          editor: () => editor,
        })
        return () => null
      },
    })
    const wrapper = await mountSuspended(Probe)
    controls?.run('publish')
    await vi.waitFor(() => expect(asked).toEqual([true]))
    await vi.waitFor(() => expect(controls?.busy.value).toBe(false))
    expect(useToast().items).toEqual([])
    wrapper.unmount()
  })

  it('sends a step into the state it starts from again, which never says it has run', async () => {
    let runs = 0
    registerEndpoint('/api/admin/blog/b9/workflow', {
      method: 'GET',
      handler: () => ({
        collection: 'blog',
        documentId: 'b9',
        locale: 'de',
        state: 'published',
        options: [],
        schedules: [],
      }),
    })
    registerEndpoint('/api/admin/blog/b9/transitions/republish', {
      method: 'POST',
      handler: (event) => {
        runs += 1
        if (runs > 1) return { id: 'b9', updatedAt: 60 }
        setResponseStatus(event, 502)
        return 'Bad gateway'
      },
    })
    const editor = boundaryCast<EditorExpose>(
      {
        dirty: false,
        savedStatus: 'published',
        pageUpdatedAt: 7,
        workingCopy: { pending: false },
        leavesLive: () => false,
        snapshotDelivery: () => Promise.resolve(),
        followDelivery: () => Promise.resolve(),
        sync: () => Promise.resolve(),
        holdSaves: (work: () => Promise<unknown>) => work(),
      },
      'json',
    )
    const republishing = boundaryCast<AdminCollection>(
      {
        ...collection,
        transitions: [
          {
            name: 'republish',
            from: ['published'],
            to: 'published',
            comment: 'none',
            run: { method: 'POST', path: '/admin/blog/:id/transitions/republish' },
          },
        ],
      },
      'json',
    )
    let controls: ReturnType<typeof useWorkflowControls> | undefined
    const Probe = defineComponent({
      setup() {
        controls = useWorkflowControls({
          collection: ref(republishing),
          id: 'b9',
          locale: () => 'de',
          editor: () => editor,
        })
        return () => null
      },
    })
    const wrapper = await mountSuspended(Probe)
    const toasts = useToast()

    await vi.waitFor(() => expect(controls?.savedState.value).toBe('published'))
    controls?.run('republish')
    await vi.waitFor(() => expect(toasts.items.map((toast) => toast.type)).toEqual(['error']))
    await vi.waitFor(() => expect(controls?.busy.value).toBe(false))
    controls?.run('republish')

    await vi.waitFor(() => expect(toasts.items.map((toast) => toast.type)).toEqual(['success']))
    expect(toasts.items[0]?.message).not.toBe(en['workflow.alreadyDone'])
    expect(runs).toBe(2)
    wrapper.unmount()
  })

  it.each([
    [
      'says the step has already run when the unanswered request arrived',
      'b5',
      true,
      'published',
      1,
      [['success', en['workflow.alreadyDone']]],
    ],
    ['sends the step again when the unanswered request did not arrive', 'b6', true, 'draft', 2, null],
    ['sends the step again after an answered failure', 'b7', false, 'published', 2, null],
  ])('%s', async (_title, id, lost, stateAfterwards, sent, said) => {
    let runs = 0
    registerEndpoint(`/api/admin/blog/${id}/workflow`, {
      method: 'GET',
      handler: () => ({
        collection: 'blog',
        documentId: id,
        locale: 'de',
        state: runs === 0 ? 'draft' : stateAfterwards,
        options: [],
        schedules: [],
      }),
    })
    registerEndpoint(`/api/admin/blog/${id}/transitions/publish`, {
      method: 'POST',
      handler: (event) => {
        runs += 1
        if (runs > 1) return { id, updatedAt: 60 }
        setResponseStatus(event, lost ? 502 : 500)
        return lost ? 'Bad gateway' : { error: 'down', code: 'INTERNAL', retryable: false }
      },
    })
    const editor = boundaryCast<EditorExpose>(
      {
        dirty: false,
        savedStatus: 'draft',
        pageUpdatedAt: 7,
        workingCopy: { pending: false },
        leavesLive: () => false,
        snapshotDelivery: () => Promise.resolve(),
        followDelivery: () => Promise.resolve(),
        sync: () => Promise.resolve(),
        holdSaves: (work: () => Promise<unknown>) => work(),
      },
      'json',
    )
    let controls: ReturnType<typeof useWorkflowControls> | undefined
    const Probe = defineComponent({
      setup() {
        controls = useWorkflowControls({ collection: ref(collection), id, locale: () => 'de', editor: () => editor })
        return () => null
      },
    })
    const wrapper = await mountSuspended(Probe)
    const toasts = useToast()

    controls?.run('publish')
    await vi.waitFor(() => expect(toasts.items.map((toast) => toast.type)).toEqual(['error']))
    await vi.waitFor(() => expect(controls?.busy.value).toBe(false))
    controls?.run('publish')
    await vi.waitFor(() => expect(toasts.items.map((toast) => toast.type)).toEqual(['success']))
    if (said !== null) expect(toasts.items.map((toast) => [toast.type, toast.message])).toEqual(said)
    expect(runs).toBe(sent)
    wrapper.unmount()
  })

  it('takes down the failure toast of a step once the same step succeeds on a retry', async () => {
    let answers = 0
    registerEndpoint('/api/admin/blog/b1/workflow', {
      method: 'GET',
      handler: () => ({
        collection: 'blog',
        documentId: 'b1',
        locale: 'de',
        state: 'draft',
        options: [],
        schedules: [],
      }),
    })
    registerEndpoint('/api/admin/blog/b1/transitions/publish/schedule', {
      method: 'DELETE',
      handler: () => {
        answers += 1
        if (answers === 1) throw createError({ statusCode: 500, statusMessage: 'down' })
        return { removed: true }
      },
    })
    let controls: ReturnType<typeof useWorkflowControls> | undefined
    const Probe = defineComponent({
      setup() {
        controls = useWorkflowControls({
          collection: ref(collection),
          id: 'b1',
          locale: () => 'de',
          editor: () => null,
        })
        return () => null
      },
    })
    const wrapper = await mountSuspended(Probe)
    const toasts = useToast()

    await controls?.cancelSchedule('publish')
    await vi.waitFor(() => expect(toasts.items.map((toast) => toast.type)).toEqual(['error']))

    await controls?.cancelSchedule('publish')
    await vi.waitFor(() =>
      expect(toasts.items.map((toast) => [toast.type, toast.message])).toEqual([
        ['success', en['workflow.unscheduled']],
      ]),
    )
    wrapper.unmount()
  })

  it.each([
    [
      'saves the form first, follows the delivery of the step and reads the entry again',
      true,
      false,
      ['save', 'hold', 'snapshot', 'run', 'sync', 'follow'],
      false,
    ],
    ['asks again with the reason when a step out of the live state cannot save the input', false, true, ['save'], true],
  ])('%s', async (_title, stored, leaves, expected, refused) => {
    registerEndpoint('/api/admin/blog/b2/workflow', {
      method: 'GET',
      handler: () => ({
        collection: 'blog',
        documentId: 'b2',
        locale: 'de',
        state: 'draft',
        options: [],
        schedules: [],
      }),
    })
    const versions: unknown[] = []
    registerEndpoint('/api/admin/blog/b2/transitions/publish', {
      method: 'POST',
      handler: (event) => {
        versions.push(getQuery(event).expectedUpdatedAt)
        calls.push('run')
        return { id: 'b2', updatedAt: 60 }
      },
    })
    const calls: string[] = []
    const followed: unknown[] = []
    const editor = boundaryCast<EditorExpose>(
      {
        dirty: true,
        savedStatus: 'draft',
        pageUpdatedAt: 7,
        expectedUpdatedAt: 9,
        workingCopy: { pending: true },
        leavesLive: () => leaves,
        takeRefusal: () => ({ text: 'Title is missing.', tone: 'warning' }),
        currentVersion: () => Promise.resolve(50),
        saveBeforeStep: () => {
          calls.push('save')
          return Promise.resolve(stored ? 'saved' : 'refused')
        },
        snapshotDelivery: () => {
          calls.push('snapshot')
          return Promise.resolve()
        },
        followDelivery: (record: unknown) => {
          followed.push(record)
          calls.push('follow')
          return Promise.resolve()
        },
        reload: () => {
          calls.push('reload')
          return Promise.resolve()
        },
        sync: () => {
          calls.push('sync')
          return Promise.resolve()
        },
        holdSaves: async (work: () => Promise<unknown>) => {
          calls.push('hold')
          return work()
        },
      },
      'json',
    )
    let controls: ReturnType<typeof useWorkflowControls> | undefined
    const Probe = defineComponent({
      setup() {
        controls = useWorkflowControls({
          collection: ref(collection),
          id: 'b2',
          locale: () => 'de',
          editor: () => editor,
        })
        return () => null
      },
    })
    const wrapper = await mountSuspended(Probe)

    controls?.run('publish')
    if (leaves) await controls?.confirmRun('')
    await vi.waitFor(() => expect(calls).toEqual(expected))

    if (refused) {
      expect(controls?.request.value?.refused).toEqual({ text: 'Title is missing.', tone: 'warning' })
      expect(versions).toEqual([])
      await controls?.confirmRun('', true)
      expect(calls).toEqual(['save', 'hold', 'snapshot', 'run', 'reload', 'sync', 'follow'])
    }
    expect(versions).toEqual([refused ? '50' : '7'])
    expect(followed).toEqual([{ id: 'b2', updatedAt: 60 }])
    expect(controls?.request.value).toBeNull()
    wrapper.unmount()
  })

  it('says in one message that it published without the files still uploading', async () => {
    registerEndpoint('/api/admin/blog/b4/workflow', {
      method: 'GET',
      handler: () => ({
        collection: 'blog',
        documentId: 'b4',
        locale: 'de',
        state: 'draft',
        options: [],
        schedules: [],
      }),
    })
    registerEndpoint('/api/admin/blog/b4/transitions/publish', {
      method: 'POST',
      handler: () => ({ id: 'b4', updatedAt: 60 }),
    })
    const said: unknown[] = []
    const editor = boundaryCast<EditorExpose>(
      {
        dirty: false,
        savedStatus: 'draft',
        pageUpdatedAt: 7,
        workingCopy: { pending: false },
        leavesLive: () => false,
        runningUploads: () => [{ id: '1', name: 'cover.png' }],
        sayUploadsLeft: (names: unknown, how: unknown) => {
          said.push([names, how])
        },
        snapshotDelivery: () => Promise.resolve(),
        followDelivery: () => Promise.resolve(),
        sync: () => Promise.resolve(),
        holdSaves: (work: () => Promise<unknown>) => work(),
      },
      'json',
    )
    let controls: ReturnType<typeof useWorkflowControls> | undefined
    const Probe = defineComponent({
      setup() {
        controls = useWorkflowControls({
          collection: ref(collection),
          id: 'b4',
          locale: () => 'de',
          editor: () => editor,
        })
        return () => null
      },
    })
    const wrapper = await mountSuspended(Probe)

    controls?.run('publish')

    await vi.waitFor(() => expect(said).toEqual([[[{ id: '1', name: 'cover.png' }], { published: true }]]))
    expect(useToast().items).toEqual([])
    wrapper.unmount()
  })

  it('says why at once, names the places from the entry read fresh and leaves the request alone', async () => {
    let reads = 0
    const title = 'title'
    registerEndpoint('/api/admin/schema', {
      method: 'GET',
      handler: () => ({
        locales: { all: ['de', 'en'], primary: 'de', prefixPrimary: false },
        collections: [{ name: 'blog', capabilities: { readAny: { method: 'GET', path: '/admin/blog/:id' } } }],
        features: [],
        capabilities: {},
      }),
    })
    registerEndpoint('/api/admin/blog/b3/workflow', {
      method: 'GET',
      handler: () => {
        reads += 1
        return {
          collection: 'blog',
          documentId: 'b3',
          locale: 'de',
          state: 'draft',
          schedules: [],
          options: [
            {
              transition: 'publish',
              to: 'published',
              blocked: {
                code: 'incomplete',
                details: {
                  gaps: [
                    { locale: 'de', paths: [`/${reads > 1 ? 'teaser' : title}`], total: 1 },
                    { locale: 'en', paths: ['/days/0/label'], total: 1 },
                  ],
                  total: 2,
                },
              },
            },
          ],
        }
      },
    })
    const asked: unknown[] = []
    registerEndpoint('/api/admin/blog/b3', {
      method: 'GET',
      handler: (event) => {
        asked.push(getQuery(event).locale)
        return { id: 'b3', updatedAt: 1, days: [{}] }
      },
    })
    await useSchema().load()
    const withFields = boundaryCast<AdminCollection>(
      {
        ...collection,
        translatable: true,
        fields: {
          title: { type: 'text', label: 'Title', required: true, unique: false },
          teaser: { type: 'text', label: 'Teaser', required: true, unique: false },
        },
      },
      'json',
    )
    let controls: ReturnType<typeof useWorkflowControls> | undefined
    const Probe = defineComponent({
      setup() {
        controls = useWorkflowControls({
          collection: ref(withFields),
          id: 'b3',
          locale: () => 'de',
          editor: () => null,
        })
        return () => null
      },
    })
    const wrapper = await mountSuspended(Probe)
    await controls?.reload()

    controls?.schedule('publish')
    const request = controls?.request.value
    expect(controls?.blocked.value?.cause).toContain('Title')

    await vi.waitFor(() =>
      expect(controls?.blocked.value).toEqual({
        lead: en['workflow.scheduleNotLive'],
        cause: en['workflow.scheduleGaps'].replace('{places}', 'Teaser, Days › Row 1 › Label (EN)'),
        fix: en['workflow.scheduleGaps.fix'],
      }),
    )
    expect(controls?.request.value).toBe(request)
    expect(asked).toEqual(['de', 'en'])
    wrapper.unmount()
    useSchema().clear()
  })

  it('names the block of a text the server does not read from the stored entry in the language of the text', async () => {
    registerEndpoint('/api/admin/schema', {
      method: 'GET',
      handler: () => ({
        locales: { all: ['de', 'en'], primary: 'de', prefixPrimary: false },
        collections: [{ name: 'blog', capabilities: { readAny: { method: 'GET', path: '/admin/blog/:id' } } }],
        features: [],
        capabilities: {},
      }),
    })
    registerEndpoint('/api/admin/blog/b7/workflow', {
      method: 'GET',
      handler: () => ({
        collection: 'blog',
        documentId: 'b7',
        locale: 'de',
        state: 'draft',
        schedules: [],
        options: [
          {
            transition: 'publish',
            to: 'published',
            blocked: { code: 'markup-too-deep', details: { field: 'body', path: '/body/0/props/body', locale: 'en' } },
          },
        ],
      }),
    })
    const asked: unknown[] = []
    registerEndpoint('/api/admin/blog/b7', {
      method: 'GET',
      handler: (event) => {
        asked.push(getQuery(event).locale)
        return { id: 'b7', updatedAt: 1, body: [{ id: 'x', type: 'proseText', props: { body: '' } }] }
      },
    })
    await useSchema().load()
    let controls: ReturnType<typeof useWorkflowControls> | undefined
    const Probe = defineComponent({
      setup() {
        controls = useWorkflowControls({
          collection: ref(boundaryCast<AdminCollection>({ ...collection, translatable: true, fields: {} }, 'json')),
          id: 'b7',
          locale: () => 'de',
          editor: () => null,
        })
        return () => null
      },
    })
    const wrapper = await mountSuspended(Probe)
    await controls?.reload()

    controls?.schedule('publish')

    await vi.waitFor(() =>
      expect(controls?.blocked.value?.cause).toBe(
        `Prose Text (position 1) › Body (EN): ${en['reason.markup.markup-too-deep']}`,
      ),
    )
    expect(controls?.blocked.value?.lead).toBe(en['workflow.scheduleBlocked'])
    expect(asked).toEqual(['en'])
    wrapper.unmount()
    useSchema().clear()
  })

  it('keeps the reason it knows when the status cannot be read again', async () => {
    let reads = 0
    registerEndpoint('/api/admin/blog/b5/workflow', {
      method: 'GET',
      handler: () => {
        reads += 1
        if (reads > 1) throw createError({ statusCode: 500 })
        return {
          collection: 'blog',
          documentId: 'b5',
          locale: 'de',
          state: 'draft',
          schedules: [],
          options: [
            {
              transition: 'publish',
              to: 'published',
              blocked: {
                code: 'incomplete',
                details: { gaps: [{ locale: 'de', paths: ['/title'], total: 1 }], total: 1 },
              },
            },
          ],
        }
      },
    })
    let controls: ReturnType<typeof useWorkflowControls> | undefined
    const Probe = defineComponent({
      setup() {
        controls = useWorkflowControls({
          collection: ref({ ...collection, fields: {} }),
          id: 'b5',
          locale: () => 'de',
          editor: () => null,
        })
        return () => null
      },
    })
    const wrapper = await mountSuspended(Probe)
    await controls?.reload()

    controls?.schedule('publish')
    const known = controls?.blocked.value
    await vi.waitFor(() => expect(reads).toBe(2))
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(known).toBeTruthy()
    expect(controls?.blocked.value).toEqual(known)
    wrapper.unmount()
  })

  it('reads the workflow again after a save', async () => {
    let reads = 0
    registerEndpoint('/api/admin/blog/b4/workflow', {
      method: 'GET',
      handler: () => {
        reads += 1
        return { collection: 'blog', documentId: 'b4', locale: 'de', state: 'draft', options: [], schedules: [] }
      },
    })
    const version = ref<number | null>(null)
    const editor = boundaryCast<EditorExpose>(
      {
        get pageUpdatedAt() {
          return version.value
        },
      },
      'json',
    )
    const Probe = defineComponent({
      setup() {
        useWorkflowControls({ collection: ref(collection), id: 'b4', locale: () => 'de', editor: () => editor })
        return () => null
      },
    })
    const wrapper = await mountSuspended(Probe)

    version.value = 1
    await nextTick()
    version.value = 2
    await vi.waitFor(() => expect(reads).toBe(1))
    wrapper.unmount()
  })

  it.each([
    ['marks a step out of the public state as one that takes the entry offline', 'published', true],
    ['leaves that mark off a step that starts elsewhere', 'draft', undefined],
  ])('%s', async (_title, state, expected) => {
    const withdraw = {
      name: 'withdraw',
      from: ['published', 'draft'],
      to: 'archived',
      comment: 'required',
      run: { method: 'POST', path: '/admin/blog/:id/transitions/withdraw' },
    }
    registerEndpoint('/api/admin/blog/b4/workflow', {
      method: 'GET',
      handler: () => ({ collection: 'blog', documentId: 'b4', locale: 'de', state, options: [], schedules: [] }),
    })
    let controls: ReturnType<typeof useWorkflowControls> | undefined
    const Probe = defineComponent({
      setup() {
        controls = useWorkflowControls({
          collection: ref(boundaryCast<AdminCollection>({ ...collection, transitions: [withdraw] }, 'json')),
          id: 'b4',
          locale: () => 'de',
          editor: () => null,
        })
        return () => null
      },
    })
    const wrapper = await mountSuspended(Probe)
    await controls?.reload()

    controls?.run('withdraw')

    expect(controls?.request.value?.takesOffline).toBe(expected)
    wrapper.unmount()
  })
})
