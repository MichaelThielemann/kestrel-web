import { describe, expect, it } from 'vitest'
import { ref } from 'vue'
import { useSubmitGuard } from './useSubmitGuard'

describe('useSubmitGuard', () => {
  it('runs once while the first call is pending and again after it ends', async () => {
    let release: () => void = () => {}
    let runs = 0
    const guarded = useSubmitGuard(ref(false))
    const submit = guarded(() => {
      runs += 1
      return new Promise<void>((resolve) => {
        release = resolve
      })
    })

    const first = submit()
    await submit()
    expect(runs).toBe(1)
    release()
    await first
    const second = submit()
    release()
    await second
    expect(runs).toBe(2)
  })

  it('does nothing while the caller is busy', async () => {
    let runs = 0
    const submit = useSubmitGuard(ref(true))(() => {
      runs += 1
      return Promise.resolve()
    })

    await submit()
    expect(runs).toBe(0)
  })

  it('lets the next call through after a run that throws', async () => {
    let runs = 0
    const submit = useSubmitGuard(ref(false))(() => {
      runs += 1
      return Promise.reject(new Error('boom'))
    })

    await expect(submit()).rejects.toThrow('boom')
    await expect(submit()).rejects.toThrow('boom')
    expect(runs).toBe(2)
  })
})
