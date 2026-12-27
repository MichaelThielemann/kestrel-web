import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it, vi } from 'vitest'
import { defineComponent, h, nextTick, ref } from 'vue'

vi.mock('#kestrel-core/app/utils/actions', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  runAction: vi.fn((_action: unknown, input: { ops: { setError: (message?: string) => void } }) => {
    input.ops.setError('refused')
    return Promise.resolve({ ok: false })
  }),
}))
vi.mock('../actions/steps/notify', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  toastUnexpected: vi.fn(),
}))

const { useTranslationCurrent } = await import('./useTranslationCurrent')

async function setup() {
  const stale = ref(true)
  const locale = ref('en')
  let state: ReturnType<typeof useTranslationCurrent> | undefined
  await mountSuspended(
    defineComponent({
      setup() {
        state = useTranslationCurrent({
          collection: 'pages',
          id: '1',
          locale,
          stale,
          expectedUpdatedAt: ref(1),
          checkFreshness: () => undefined,
          applyState: () => undefined,
        })
        return () => h('div')
      },
    }),
  )
  if (!state) throw new Error('composable did not run')
  return { state, stale, locale }
}

describe('useTranslationCurrent', () => {
  it('keeps the refusal while the translation is still outdated and drops it once it is not', async () => {
    const { state, stale } = await setup()
    await state.confirmCurrent()
    expect(state.refusal.value).toBe('refused')
    stale.value = false
    expect(state.refusal.value).toBe('')
    await nextTick()
    stale.value = true
    expect(state.refusal.value).toBe('')
  })

  it('drops the refusal when the editor switches to another language', async () => {
    const { state, locale } = await setup()
    await state.confirmCurrent()
    locale.value = 'fr'
    await Promise.resolve()
    expect(state.refusal.value).toBe('')
  })
})
