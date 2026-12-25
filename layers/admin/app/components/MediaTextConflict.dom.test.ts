import { mountSuspended } from '@nuxt/test-utils/runtime'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import type { Document } from '#kestrel-admin/types/api'
import { boundaryCast } from '#kestrel/cast'
import { en } from '#kestrel-admin/i18n/en'
import type { MediaTextQuestion } from '../composables/useMediaTextSave'
import MediaTextConflict from './MediaTextConflict.vue'

const dialog = () => document.body.querySelector('[role="dialog"]')
const button = (label: string) => [...document.body.querySelectorAll<HTMLButtonElement>('[role="dialog"] button')].find((el) => el.textContent?.trim() === label)

async function ask(conflict: MediaTextQuestion['conflict']) {
  const answer = vi.fn()
  const wrapper = await mountSuspended(MediaTextConflict, { props: { question: { conflict, values: { alt: 'Harbour at night' }, answer } }, attachTo: document.body })
  return { answer, wrapper }
}

const overlap: MediaTextQuestion['conflict'] = {
  kind: 'overlap', keep: {}, fields: ['alt'], blocks: false,
  stored: { row: boundaryCast<Document>({ id: 'a' }, 'json'), values: { alt: 'Harbour in winter' }, updatedAt: 2 },
}

describe('MediaTextConflict', () => {
  beforeEach(() => { document.body.innerHTML = '' })

  it('shows both versions of the text under its label and speaks of the file', async () => {
    const { answer, wrapper } = await ask(overlap)
    const text = dialog()?.textContent ?? ''
    expect(text).toContain(en['mediaConflict.body'])
    expect(text).toContain(en['mediaViewer.alt'])
    expect(text).toContain('Harbour in winter')
    expect(text).toContain('Harbour at night')

    button(en['editor.conflictTakeMine'])?.click()
    await nextTick()
    button(en['editor.conflictApply'])?.click()
    expect(answer).toHaveBeenCalledWith(['alt'])
    wrapper.unmount()
  })

  it('goes on editing on Escape', async () => {
    const { answer, wrapper } = await ask(overlap)
    document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    await vi.waitFor(() => expect(answer).toHaveBeenCalledWith(null))
    wrapper.unmount()
  })

  it('says that the file is gone and offers only to go on editing', async () => {
    const { answer, wrapper } = await ask({ kind: 'gone' })
    expect(dialog()?.textContent).toContain(en['mediaConflict.goneTitle'])
    expect(dialog()?.textContent).toContain(en['mediaConflict.goneBody'])
    button(en['editor.conflictKeepEditing'])?.click()
    expect(answer).toHaveBeenCalledWith(null)
    wrapper.unmount()
  })
})
