import { describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'
import type { SingletonActionsEditor } from '../utils/editor-expose'
import { useSystemBarMenu } from './useSystemBarMenu'

function editor(over: Partial<SingletonActionsEditor> = {}): SingletonActionsEditor {
  return {
    dirty: false,
    canSave: false,
    canWrite: true,
    saving: false,
    canUndo: false,
    canRedo: false,
    undo: () => {},
    redo: () => {},
    workflow: undefined,
    savedStatus: '',
    gone: false,
    canRecreate: false,
    formId: 'form-a',
    ...over,
  }
}

describe('useSystemBarMenu', () => {
  it('offers undo and redo, never save, for a singleton the account may write', () => {
    const menu = useSystemBarMenu(ref(editor({ canUndo: true, canSave: true })))

    expect(menu.items.value).toEqual([
      { label: 'Undo', value: 'undo', icon: 'undo', disabled: false },
      { label: 'Redo', value: 'redo', icon: 'redo', disabled: true },
    ])
  })

  it('disables every entry while a save runs', () => {
    const menu = useSystemBarMenu(ref(editor({ saving: true, canUndo: true, canRedo: true })))

    expect(menu.items.value.map((item) => item.disabled)).toEqual([true, true])
  })

  it('offers nothing without a writable singleton', () => {
    expect(useSystemBarMenu(ref(null)).items.value).toEqual([])
    expect(useSystemBarMenu(ref(editor({ canWrite: false }))).items.value).toEqual([])
  })

  it('routes undo and redo to the editor', () => {
    const undo = vi.fn()
    const redo = vi.fn()
    const menu = useSystemBarMenu(ref(editor({ undo, redo })))

    menu.select('undo')
    menu.select('redo')
    expect(undo).toHaveBeenCalledOnce()
    expect(redo).toHaveBeenCalledOnce()
  })
})
