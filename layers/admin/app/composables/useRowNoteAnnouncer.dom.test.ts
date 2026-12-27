import { mountSuspended } from '@nuxt/test-utils/runtime'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, ref } from 'vue'
import type { RowNote } from '../utils/row-notes'
import { useRowNoteAnnouncer } from './useRowNoteAnnouncer'

describe('useRowNoteAnnouncer', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('says a note that several rows carry once', async () => {
    vi.useFakeTimers()
    const said: string[] = []
    const notes = ref<Record<number, RowNote[]>>({})
    await mountSuspended(
      defineComponent({
        setup() {
          useRowNoteAnnouncer(
            () => notes.value,
            (message) => said.push(message),
          )
          return () => h('div')
        },
      }),
    )
    notes.value = {
      0: [{ field: 'from', text: 'not checked' }],
      1: [
        { field: 'from', text: 'not checked' },
        { field: 'to', text: 'White space removed.', tone: 'info' },
      ],
    }
    await vi.advanceTimersByTimeAsync(900)
    expect(said).toEqual(['not checked'])
  })
})
