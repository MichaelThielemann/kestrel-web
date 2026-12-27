import { describe, expect, it } from 'vitest'
import type { DisplayText } from '../../utils/display-text'
import { en } from '../../i18n/en'
import { translate } from '../../i18n/translate'
import { accountFields, mediaFields, placeIn, sayCorrections, sayFieldCorrected, startFields } from './corrected'
import { FAILURE_TOAST_MS } from './notify'

const t = (key: string, params?: Record<string, unknown>) => translate(en, en, key, params)
const answer = (path: string, over: Record<string, unknown> = {}, total = 1) => ({
  id: 'x',
  _corrected: { corrections: [{ path, written: 'x', changes: ['edge-white-space'], ...over }], total },
})

function said(run: (deps: Parameters<typeof sayCorrections>[0]) => void): [DisplayText, number | undefined][] {
  const toasts: [DisplayText, number | undefined][] = []
  const add = (message: DisplayText, timeout?: number) => toasts.push([message, timeout])
  run({ t, lang: () => 'en', toast: { success: add, error: add, info: add, warning: add } })
  return toasts
}

describe('sayCorrections', () => {
  it('says nothing when no answer names a correction', () => {
    expect(
      said((deps) => {
        sayCorrections(deps, [{ answer: { id: 'x' } }, { answer: undefined }])
      }),
    ).toEqual([])
  })

  it('names the value, stays until it is dismissed, and says how many more there are', () => {
    expect(
      said((deps) => {
        sayCorrections(deps, [{ answer: answer('/username', {}, 4) }], accountFields(t))
      }),
    ).toEqual([
      [{ message: 'Adjusted while saving:', lines: ['Username: Spaces removed.', 'and 3 more'] }, FAILURE_TOAST_MS],
    ])
  })

  it('says a value sent several times once, and names each answer that has a name', () => {
    const same = [{ answer: answer('/body/folder') }, { answer: answer('/body/folder') }]
    expect(
      said((deps) => {
        sayCorrections(deps, same, startFields(t))
      })[0]?.[0],
    ).toMatchObject({ lines: ['Folder name: Spaces removed.'] })
    const named = [
      { name: 'Harbour (EN)', answer: answer('/title') },
      { name: 'Hafen (DE)', answer: answer('/title') },
    ]
    expect(
      said((deps) => {
        sayCorrections(deps, named, mediaFields(t))
      })[0]?.[0],
    ).toMatchObject({ lines: ['Harbour (EN) › Title: Spaces removed.', 'Hafen (DE) › Title: Spaces removed.'] })
  })
})

describe('placeIn', () => {
  it.each([
    ['/roles/2', 'Roles'],
    ['/files/3/filename', 'File name'],
    ['/files/3', 'File'],
    ['/filename', 'File name'],
    ['/provenance/tool', 'Tool'],
    ['/later/2', 'Later'],
  ])('names %s', (path, label) => {
    expect(placeIn({ ...accountFields(t), ...mediaFields(t) }, path).label).toBe(label)
  })
})

it('says what the field of a closed form changed, and nothing without a change', () => {
  expect(
    said((deps) => {
      sayFieldCorrected(deps, 'Name', 'x.png', undefined)
    }),
  ).toEqual([])
  expect(
    said((deps) => {
      sayFieldCorrected(deps, 'Name', 'x.png', 'Spaces removed.')
    }),
  ).toEqual([[{ message: 'Adjusted while saving:', lines: ['Name “x.png”: Spaces removed.'] }, FAILURE_TOAST_MS]])
})
