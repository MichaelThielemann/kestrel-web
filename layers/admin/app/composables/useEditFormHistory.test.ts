import { reactive } from 'vue'
import { describe, expect, it, onTestFinished, vi } from 'vitest'
import { useEditFormHistory } from './useEditFormHistory'
import { useValueVersions } from './useValueVersions'
import { boundaryCast } from '#kestrel/cast'

interface Row {
  id: string
  props: { text: string }
}
const rows = (values: Record<string, unknown>): Row[] => boundaryCast<Row[]>(values.body, 'json')

function setup() {
  const values = reactive<Record<string, unknown>>({ title: 'a' })
  let restored = 0
  const history = useEditFormHistory({
    values,
    versions: useValueVersions(),
    onRestore: () => {
      restored++
    },
  })
  return { values, history, restoredCount: () => restored }
}

describe('useEditFormHistory', () => {
  it('has no undo or redo available before any change is recorded', () => {
    const { history } = setup()
    expect(history.canUndo.value).toBe(false)
    expect(history.canRedo.value).toBe(false)
  })

  it('undo restores the previous snapshot and enables redo', () => {
    const { values, history, restoredCount } = setup()
    history.recordHistory('title')
    values.title = 'b'
    expect(history.canUndo.value).toBe(true)

    history.undo()

    expect(values.title).toBe('a')
    expect(history.canRedo.value).toBe(true)
    expect(restoredCount()).toBe(1)
  })

  it('counts every undo and redo, and nothing else', () => {
    const { values, history } = setup()
    expect(history.restores.value).toBe(0)
    history.recordHistory('title')
    values.title = 'b'
    expect(history.restores.value).toBe(0)

    history.undo()
    history.redo()
    history.redo()

    expect(history.restores.value).toBe(2)
  })

  it('redo re-applies the change that was undone', () => {
    const { values, history } = setup()
    history.recordHistory('title')
    values.title = 'b'
    history.undo()

    history.redo()

    expect(values.title).toBe('b')
    expect(history.canRedo.value).toBe(false)
  })

  it('coalesces rapid changes to the same field into a single history entry', () => {
    const { values, history } = setup()
    history.recordHistory('title')
    values.title = 'b'
    history.recordHistory('title')
    values.title = 'c'

    history.undo()

    expect(values.title).toBe('a')
    expect(history.canUndo.value).toBe(false)
  })

  it('starts a new history entry once 600 ms have passed since the last change to the field', () => {
    vi.useFakeTimers()
    onTestFinished(() => {
      vi.useRealTimers()
    })
    const { values, history } = setup()
    history.recordHistory('title')
    values.title = 'b'
    vi.advanceTimersByTime(601)
    history.recordHistory('title')
    values.title = 'c'

    history.undo()

    expect(values.title).toBe('b')
    expect(history.canUndo.value).toBe(true)
  })

  it('a new edit after undo clears the redo stack', () => {
    const { values, history } = setup()
    history.recordHistory('title')
    values.title = 'b'
    history.undo()

    history.recordHistory('title')
    values.title = 'c'

    expect(history.canRedo.value).toBe(false)
  })

  it('resetHistory clears both stacks', () => {
    const { values, history } = setup()
    history.recordHistory('title')
    values.title = 'b'
    history.undo()

    history.resetHistory()

    expect(history.canUndo.value).toBe(false)
    expect(history.canRedo.value).toBe(false)
  })

  it('keeps the full undo depth for small edits of a large page', () => {
    const rich = '<p>Lorem ipsum dolor sit amet.</p>'.repeat(60)
    const values = reactive<Record<string, unknown>>({
      body: Array.from({ length: 200 }, (_, i) => ({ id: `b${i}`, props: { text: rich } })),
    })
    const versions = useValueVersions()
    const history = useEditFormHistory({ values, versions, onRestore: () => {} })

    for (let i = 0; i < 150; i++) {
      history.recordHistory(`edit ${i}`)
      values.body = rows(values).map((b, j) => (j === i % 200 ? { ...b, props: { text: `${rich}${i}` } } : b))
      versions.bump('body')
    }

    let undos = 0
    while (history.canUndo.value) {
      history.undo()
      undos++
    }
    expect(undos).toBe(100)
    expect(rows(values)[49]?.props.text).toBe(`${rich}49`)
    expect(rows(values)[50]?.props.text).toBe(rich)
  })

  it('drops the oldest steps once the kept history grows past its size bound, and keeps the latest step', () => {
    const values = reactive<Record<string, unknown>>({ text: '' })
    const versions = useValueVersions()
    const history = useEditFormHistory({ values, versions, onRestore: () => {} })

    for (let i = 0; i < 20; i++) {
      history.recordHistory(`edit ${i}`)
      values.text = String(i % 10).repeat(1_500_000)
      versions.bump('text')
    }

    let undos = 0
    while (history.canUndo.value) {
      history.undo()
      undos++
    }
    expect(undos).toBeGreaterThan(0)
    expect(undos).toBeLessThan(10)
    expect(values.text).toBe(String((19 - undos) % 10).repeat(1_500_000))
  })

  it('restores the value versions of the step it goes back to', () => {
    const values = reactive<Record<string, unknown>>({ title: 'a' })
    const versions = useValueVersions()
    const tracked = useEditFormHistory({ values, versions, onRestore: () => {} })
    versions.bump('title')
    const saved = versions.of('title')
    tracked.recordHistory('title')
    values.title = 'b'
    versions.bump('title')
    expect(versions.of('title')).not.toBe(saved)

    tracked.undo()
    expect(versions.of('title')).toBe(saved)
    tracked.redo()
    expect(versions.of('title')).not.toBe(saved)
    expect(values.title).toBe('b')
  })
})
