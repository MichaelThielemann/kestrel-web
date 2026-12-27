import { confirmBeforeWrite } from './useUnsavedGuard'
import type { useEditForm } from './useEditForm'
import type { Question } from './useConfirmQuestion'
import type { SaveAnswer } from '../utils/editor-expose'

export interface UseEditorWritesOptions {
  form: ReturnType<typeof useEditForm>
  id: string
  ask: (question: Question) => Promise<boolean>
  saved: (record: unknown) => void
  /** Run in this order when a write was refused. */
  leaveForRefusal: () => Promise<unknown>
  focusFirstInvalid: () => Promise<unknown>
}

/** The writes the editor's buttons and dialogs start, with what follows each: the question before it, the saved record or the way to what refused it. */
export function useEditorWrites({
  form: f,
  id,
  ask,
  saved,
  leaveForRefusal,
  focusFirstInvalid,
}: UseEditorWritesOptions) {
  type Result = Awaited<ReturnType<typeof f.submit>>

  async function settle(r: Result) {
    if (r.ok) return saved(r.record)
    if (r.declined) return
    await leaveForRefusal()
    await focusFirstInvalid()
  }

  async function writeRecord(write: () => Promise<Result>): Promise<SaveAnswer> {
    const release = id === 'new' || f.gone.value ? await confirmBeforeWrite(ask) : () => {}
    if (!release) return 'declined'
    const r = await write()
    if (!r.ok || id === 'single') release()
    await settle(r)
    return r.ok ? 'saved' : r.declined ? 'declined' : 'refused'
  }

  async function save(publishing: boolean): Promise<SaveAnswer> {
    const held = f.heldSaves()
    if (held) await held
    if (!f.canSave.value || f.saving.value) return 'refused'
    return writeRecord(() => f.submit(publishing))
  }

  return {
    async onSave(): Promise<boolean> {
      return (await save(false)) === 'saved'
    },
    saveBeforeStep: save,
    async setStatus(next: string): Promise<void> {
      await writeRecord(() => f.setStatus(next))
    },
    async applyWorkingCopy(): Promise<void> {
      if (!(await f.applyWorkingCopy())) await focusFirstInvalid()
    },
    async onResolveConflict(mine: string[], mineBlocks: string[]): Promise<void> {
      await settle(await f.resolveOverlap(mine, mineBlocks))
    },
    async onSaveMine(): Promise<void> {
      await settle(await f.saveMine())
    },
    async onRecreate(): Promise<void> {
      await writeRecord(f.recreate)
    },
  }
}
