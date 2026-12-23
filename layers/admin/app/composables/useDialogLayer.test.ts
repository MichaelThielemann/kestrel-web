import { afterEach, describe, expect, it, vi } from 'vitest'
import { effectScope, nextTick, ref } from 'vue'
import { useDialogLayer } from './useDialogLayer'

const stops: (() => void)[] = []
afterEach(() => stops.splice(0).forEach((stop) => stop()))

function dialog(session: boolean) {
  const open = ref(false)
  const focus = vi.fn()
  const scope = effectScope()
  const layered = scope.run(() => useDialogLayer(() => open.value, session, focus))!
  stops.push(() => scope.stop())
  return { open, focus, ...layered }
}

describe('useDialogLayer', () => {
  it('mounts a session dialog anew on opening and when another dialog opens over it', async () => {
    const session = dialog(true)
    const other = dialog(false)

    session.open.value = true
    expect(session.layer.value).toBe(1)
    other.open.value = true
    await nextTick()

    expect(session.layer.value).toBe(2)
    expect(other.layer.value).toBe(0)
  })

  it('leaves a session dialog alone when nothing opens over it', async () => {
    const other = dialog(false)
    const session = dialog(true)
    other.open.value = true
    session.open.value = true
    await nextTick()

    expect(session.layer.value).toBe(1)
    expect(session.focusOpenedOver()).toBe(false)
  })

  it('gives the focus to the dialog that opened while the session dialog was shown, once that one closes', async () => {
    const session = dialog(true)
    const other = dialog(false)
    session.open.value = true
    other.open.value = true
    await nextTick()

    session.open.value = false

    expect(session.focusOpenedOver()).toBe(true)
    expect(other.focus).toHaveBeenCalledOnce()
  })

  it('forgets a dialog that has closed again, and those of an earlier session dialog', async () => {
    const session = dialog(true)
    const other = dialog(false)
    session.open.value = true
    other.open.value = true
    await nextTick()
    other.open.value = false
    session.open.value = false
    expect(session.focusOpenedOver()).toBe(false)

    session.open.value = true
    other.open.value = true
    await nextTick()
    session.open.value = false
    session.open.value = true
    session.open.value = false

    expect(session.focusOpenedOver()).toBe(false)
  })
})
