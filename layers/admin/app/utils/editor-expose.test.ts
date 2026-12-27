import { describe, expect, it } from 'vitest'
import { isSingletonActionsEditor } from './editor-expose'

const editor = {
  formId: 'singleton-editor',
  canSave: true,
  dirty: false,
  saving: false,
  canWrite: true,
  undo: () => {},
}

describe('isSingletonActionsEditor', () => {
  it('accepts an editor that carries every member the singleton actions read', () => {
    expect(isSingletonActionsEditor(editor)).toBe(true)
    expect(isSingletonActionsEditor({ ...editor, formId: undefined })).toBe(true)
  })

  it.each(['canSave', 'dirty', 'saving', 'canWrite', 'undo'] as const)('rejects an editor without %s', (key) => {
    const { [key]: _dropped, ...rest } = editor
    expect(isSingletonActionsEditor(rest)).toBe(false)
  })

  it('rejects a form id that is not a string, and values that are no editor', () => {
    expect(isSingletonActionsEditor({ ...editor, formId: 7 })).toBe(false)
    expect(isSingletonActionsEditor({ ...editor, saving: 'yes' })).toBe(false)
    expect(isSingletonActionsEditor(null)).toBe(false)
    expect(isSingletonActionsEditor('editor')).toBe(false)
  })
})
