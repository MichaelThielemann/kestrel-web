import { flushPromises } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import { defineComponent, h } from 'vue'
import { useRouter } from '#imports'
import { replyToQuestion } from '../utils/__fixtures__/answer-question'
import { leaveAndStay } from '../utils/__fixtures__/leave-page'
import { mountOnPage } from '../utils/__fixtures__/mount-on-page'
import { leavesContent } from '../utils/route-update'
import { currentQuestion } from './useConfirmQuestion'
import { confirmBeforeWrite, useUnsavedGuard, type UnsavedGuardOptions } from './useUnsavedGuard'

const upload = () => ({ title: 'upload', text: '', confirm: 'leave', keep: 'stay' })
const changes = () => ({ title: 'changes', text: '', confirm: 'discard', keep: 'stay' })

function guarded(
  ...guards: [() => { title: string; text: string; confirm: string; keep: string }, UnsavedGuardOptions?][]
) {
  return defineComponent({
    setup() {
      for (const [question, options] of guards) useUnsavedGuard(() => true, question, options)
      return () => h('div')
    },
  })
}

async function answerNoIfAsked(moved: Promise<unknown>): Promise<boolean> {
  await flushPromises()
  const asked = currentQuestion() !== null
  if (asked) await replyToQuestion(false)
  await moved
  return asked
}

describe('a change of the query of a guarded page', () => {
  it.each(['?locale=de', '?tab=users', '?trash=1'])(
    'asks outside the media library before %s takes the input',
    async (query) => {
      await mountOnPage(guarded([upload, { updateDrops: leavesContent }]), {}, '/admin/pages/1')
      const router = useRouter()

      expect(await answerNoIfAsked(router.push(`/admin/pages/1${query}`))).toBe(true)
      expect(router.currentRoute.value.fullPath).toBe('/admin/pages/1')
    },
  )

  it('lets a change of the folder of the media library pass', async () => {
    await mountOnPage(guarded([upload, { updateDrops: leavesContent }]), {}, '/admin/media')
    const router = useRouter()

    expect(await answerNoIfAsked(router.push('/admin/media?folder=a'))).toBe(false)
    expect(router.currentRoute.value.fullPath).toBe('/admin/media?folder=a')
  })

  it('asks before the trash takes the place of the media library', async () => {
    await mountOnPage(guarded([upload, { updateDrops: leavesContent }]), {}, '/admin/media')

    expect(await answerNoIfAsked(useRouter().push('/admin/media?trash=1'))).toBe(true)
  })
})

describe('a confirmed navigation that fails', () => {
  it.each(['is aborted', 'throws'])('asks again when the replay %s', async (how) => {
    const wrapper = await mountOnPage(guarded([changes]))
    const router = wrapper.vm.$router
    const moved = router.push('/elsewhere')
    await flushPromises()
    let replayed = 0
    const stop = router.beforeResolve(() => {
      replayed += 1
      if (how === 'throws') throw new Error('no chunk')
      return false
    })
    await replyToQuestion(true)
    await moved
    await vi.waitFor(() => expect(replayed).toBe(1))
    await flushPromises()
    stop()
    expect(router.currentRoute.value.path).toBe('/under-test')

    expect(await leaveAndStay(router)).toMatchObject({ title: 'changes' })
  })
})

describe('asking before a write that ends in a navigation', () => {
  const page = () => mountOnPage(guarded([changes, { written: true }], [upload]))

  it('asks about what the write does not store and returns nothing when the user stays', async () => {
    await page()
    const asked = confirmBeforeWrite((own) => {
      expect(own.title).toBe('upload')
      return Promise.resolve(false)
    })

    expect(await asked).toBeNull()
  })

  it('lets the navigation pass what the user gave up, but not the written input', async () => {
    const wrapper = await page()
    await confirmBeforeWrite(() => Promise.resolve(true))

    expect(await leaveAndStay(wrapper.vm.$router)).toMatchObject({ title: 'changes' })
  })

  it('asks again when the write led to no navigation', async () => {
    const wrapper = await mountOnPage(guarded([upload]))
    const release = await confirmBeforeWrite(() => Promise.resolve(true))
    release?.()

    expect(await leaveAndStay(wrapper.vm.$router)).toMatchObject({ title: 'upload' })
  })

  it('asks nothing when only the written input is unsaved', async () => {
    await mountOnPage(guarded([changes, { written: true }]))

    expect(await confirmBeforeWrite(() => Promise.resolve(false))).not.toBeNull()
  })
})
