import { describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'
import type { SingletonActionsEditor } from '../utils/editor-expose'
import type { CreatePanel } from '../utils/system-bar'
import { useSystemBarMenu } from './useSystemBarMenu'

function editor(over: Partial<SingletonActionsEditor> = {}): SingletonActionsEditor {
  return { dirty: false, canSave: false, canWrite: true, saving: false, canUndo: false, canRedo: false, undo: () => {}, redo: () => {}, workflow: undefined, savedStatus: '', gone: false, canRecreate: false, formId: 'form-a', ...over }
}

describe('useSystemBarMenu', () => {
  it('offers undo, redo and save for a singleton the account may write', () => {
    const menu = useSystemBarMenu(ref(editor({ canUndo: true, canSave: true })), ref(null))

    expect(menu.items.value).toEqual([
      { label: 'Undo', value: 'undo', disabled: false },
      { label: 'Redo', value: 'redo', disabled: true },
      { label: 'Save', value: 'save', disabled: false },
    ])
  })

  it('disables every entry while a save runs', () => {
    const menu = useSystemBarMenu(ref(editor({ saving: true, canUndo: true, canRedo: true, canSave: true })), ref(null))

    expect(menu.items.value.map((item) => item.disabled)).toEqual([true, true, true])
    expect(menu.mark.value).toBe('busy')
    expect(menu.markLabel.value).toBe('Saving…')
  })

  it('marks unsaved changes and leaves a saved singleton unmarked', () => {
    const dirty = useSystemBarMenu(ref(editor({ dirty: true })), ref(null))
    expect(dirty.mark.value).toBe('attention')
    expect(dirty.markLabel.value).toBe('Unsaved')

    const saved = useSystemBarMenu(ref(editor()), ref(null))
    expect(saved.mark.value).toBeUndefined()
    expect(saved.markLabel.value).toBe('')
  })

  it('offers creating an entry when the shown panel allows it', () => {
    const openCreate = vi.fn()
    const panel = ref<CreatePanel | null>({ canCreate: true, openCreate })
    const menu = useSystemBarMenu(ref(null), panel)

    expect(menu.items.value).toEqual([{ label: 'New user', value: 'create' }])
    menu.select('create')
    expect(openCreate).toHaveBeenCalledOnce()

    panel.value = { canCreate: false, openCreate }
    expect(menu.items.value).toEqual([])
  })

  it('routes undo and redo to the editor', () => {
    const undo = vi.fn()
    const redo = vi.fn()
    const menu = useSystemBarMenu(ref(editor({ undo, redo })), ref(null))

    menu.select('undo')
    menu.select('redo')
    expect(undo).toHaveBeenCalledOnce()
    expect(redo).toHaveBeenCalledOnce()
  })

  it('submits the form of the editor on save', () => {
    const form = document.createElement('form')
    form.id = 'form-a'
    const submitted = vi.fn()
    form.requestSubmit = submitted
    document.body.append(form)
    const menu = useSystemBarMenu(ref(editor({ canSave: true })), ref(null))

    menu.select('save')
    expect(submitted).toHaveBeenCalledOnce()
    form.remove()
  })
})
