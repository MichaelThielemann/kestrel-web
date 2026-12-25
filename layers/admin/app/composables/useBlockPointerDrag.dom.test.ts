import { describe, expect, it, vi } from 'vitest'
import { effectScope, nextTick, ref } from 'vue'
import { useBlockPointerDrag } from './useBlockPointerDrag'

const pointer = (clientY: number) => new PointerEvent('pointermove', { pointerId: 1, clientY })

describe('useBlockPointerDrag', () => {
  it('drops a drag that is under way once the list is locked', async () => {
    const locked = ref(false)
    const commit = vi.fn()
    const scope = effectScope()
    const drag = scope.run(() => useBlockPointerDrag({ disabled: () => locked.value, count: () => 3, commit }))!
    const list = document.createElement('ul')
    for (const top of [0, 40, 80]) {
      const row = list.appendChild(document.createElement('li'))
      row.getBoundingClientRect = () => new DOMRect(0, top, 100, 40)
    }
    drag.listEl.value = list
    drag.onHandleDown(0, pointer(0))
    drag.onHandleMove(pointer(100))
    locked.value = true
    await nextTick()
    expect(drag.dragIndex.value).toBeNull()
    drag.onHandleUp(pointer(100))
    expect(commit).not.toHaveBeenCalled()
    scope.stop()
  })
})
