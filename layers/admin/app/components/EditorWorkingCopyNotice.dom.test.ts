import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it } from 'vitest'
import { en } from '#kestrel-admin/i18n/en'
import type { WorkingCopyState } from '../utils/working-copy'
import EditorWorkingCopyNotice from './EditorWorkingCopyNotice.vue'

const idle: WorkingCopyState = {
  pending: false,
  mine: false,
  live: false,
  canApply: false,
  canDiscard: false,
  blocked: null,
  applying: false,
  discarding: false,
}

async function shown(state: Partial<WorkingCopyState>, canWrite = true) {
  const wrapper = await mountSuspended(EditorWorkingCopyNotice, { props: { state: { ...idle, ...state }, canWrite } })
  const notice = wrapper.find('.working-copy-notice')
  const result = { kind: notice.exists() ? notice.attributes('data-kind') : undefined, text: wrapper.text() }
  wrapper.unmount()
  return result
}

describe('EditorWorkingCopyNotice', () => {
  it('keeps no band for a live entry, whether it has no copy or one of the caller', async () => {
    expect((await shown({ live: true })).kind).toBeUndefined()
    expect((await shown({ live: true, pending: true, mine: true })).kind).toBeUndefined()
    expect((await shown({})).kind).toBeUndefined()
  })

  it('says that the copy holds changes of somebody else, without naming anybody', async () => {
    expect(await shown({ live: true, pending: true, mine: false })).toEqual({
      kind: 'pending',
      text: en['workingCopy.notice.other'],
    })
  })

  it('warns that a four-eyes apply needs another person once it was refused', async () => {
    expect(await shown({ live: true, pending: true, mine: true, blocked: 'sameActor' })).toEqual({
      kind: 'blocked',
      text: en['workingCopy.notice.blocked'],
    })
  })

  it('offers to load or discard a copy left beside an entry that went offline', async () => {
    const savedAt = Date.UTC(2026, 4, 4, 10)
    const notice = await shown({ pending: true, live: false, canDiscard: true, savedAt })
    expect(notice.kind).toBe('leftover')
    expect(notice.text).toContain('2026')
    expect(notice.text).not.toContain('{when}')
    expect(notice.text).toContain(en['workingCopy.loadShort'])
    expect(notice.text).toContain(en['workingCopy.drop'])
  })

  it('says a loaded copy is not saved yet, and offers nothing more', async () => {
    expect(await shown({ pending: true, live: false, loaded: true, canDiscard: true })).toEqual({
      kind: 'leftover',
      text: en['workingCopy.notice.leftoverLoaded'],
    })
  })

  it('names the working copy for a screen reader on the button that loads it', async () => {
    const wrapper = await mountSuspended(EditorWorkingCopyNotice, {
      props: { state: { ...idle, pending: true, savedAt: 1 }, canWrite: true },
    })
    expect(wrapper.get('[data-test="working-copy-load"]').attributes('aria-label')).toBe('Load: working copy')
    wrapper.unmount()
  })
})
