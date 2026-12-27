import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it, onTestFinished } from 'vitest'
import { nextTick } from 'vue'
import { en } from '#kestrel-admin/i18n/en'
import type { SaveConflict } from '../utils/save-conflict'
import EditorConflictDialog from './EditorConflictDialog.vue'

const conflict: SaveConflict = {
  kind: 'overlap',
  fields: ['title'],
  blocks: true,
  keep: {},
  stored: { row: { id: 'p1', createdAt: 0, updatedAt: 1 }, values: {}, updatedAt: 1 },
}

async function open(workingCopy: 'load' | undefined) {
  const wrapper = await mountSuspended(EditorConflictDialog, {
    props: {
      conflict,
      fields: {},
      values: {},
      blocksField: 'body',
      busy: false,
      canRecreate: false,
      hasRevisions: true,
      ...(workingCopy ? { workingCopy } : {}),
    },
    attachTo: document.body,
  })
  onTestFinished(() => wrapper.unmount())
  await nextTick()
  return wrapper
}

const text = () => document.querySelector('[role="dialog"]')?.textContent ?? ''
const footer = () =>
  [...document.querySelectorAll<HTMLButtonElement>('.conflict__footer button')].map((button) =>
    button.textContent?.trim(),
  )

describe('EditorConflictDialog loading a working copy whose blocks cannot be merged', () => {
  it('speaks of draft and working copy and offers only to cancel or to load', async () => {
    const wrapper = await open('load')

    expect(text()).toContain(
      en['workingCopy.loadReplaces'].replace('{fields}', `${en['editor.conflictBlocks']}, Title`),
    )
    expect(text()).not.toContain(en['editor.conflictBlocksBody'])
    expect(text()).not.toContain(en['editor.conflictBlocksChoice'])
    expect(footer()).toEqual([en['common.cancel'], en['workingCopy.load']])

    document.querySelectorAll<HTMLButtonElement>('.conflict__footer button')[1]?.click()
    await nextTick()
    expect(wrapper.emitted('saveMine')).toHaveLength(1)
  })

  it('keeps the texts of a save conflict as they are', async () => {
    await open(undefined)

    expect(text()).toContain(en['editor.conflictBlocksBody'])
    expect(footer()).toContain(en['editor.conflictSaveMine'])
  })
})
