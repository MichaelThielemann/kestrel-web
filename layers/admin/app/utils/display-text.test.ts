import { describe, expect, it } from 'vitest'
import {
  compactText,
  isSilent,
  isUnworded,
  joinTexts,
  linesOf,
  partsOf,
  plainText,
  shownErrorId,
  stackTexts,
  withFix,
  withMessage,
} from './display-text'

const timeout = {
  message: 'Rolled back.',
  technical: [{ text: 'pipeline updatePage' }, { text: 'error ID a1b2', errorId: 'a1b2' }],
}

describe('display-text', () => {
  it('keeps a failure without technical segments a plain string', () => {
    expect(compactText({ message: 'Failed.' })).toBe('Failed.')
    expect(compactText({ message: 'Failed.', technical: [] })).toBe('Failed.')
    expect(compactText(timeout)).toBe(timeout)
  })

  it('writes a failure in one line where only a string fits, and leaves a plain string as it is', () => {
    expect(plainText(timeout)).toBe('Rolled back. pipeline updatePage · error ID a1b2')
    expect(plainText('Line one.\nLine two.')).toBe('Line one.\nLine two.')
  })

  it('changes the sentence and keeps the technical segments', () => {
    expect(withMessage(timeout, (message) => `2 of 3 saved. ${message}`)).toEqual({
      ...timeout,
      message: '2 of 3 saved. Rolled back.',
    })
    expect(withMessage('Failed.', (message) => `${message} Check the list.`)).toBe('Failed. Check the list.')
  })

  it('joins texts into one, keeping each error id and a repeated segment without one once', () => {
    const other = {
      message: 'Also failed.',
      technical: [{ text: 'pipeline updatePage' }, { text: 'error ID c3d4', errorId: 'c3d4' }],
    }
    expect(joinTexts([timeout, other, 'Done.'])).toEqual({
      message: 'Rolled back. Also failed. Done.',
      technical: [
        { text: 'pipeline updatePage' },
        { text: 'error ID a1b2', errorId: 'a1b2' },
        { text: 'error ID c3d4', errorId: 'c3d4' },
      ],
    })
    expect(joinTexts(['One.', 'Two.'])).toBe('One. Two.')
  })

  it('keeps the places its texts name, also through a changed fix', () => {
    const places = [{ label: 'Hero (position 1)', pointer: '/body/0' }]
    const named = { message: '1 block has invalid fields: Hero (position 1).', places }
    expect(joinTexts(['Not published.', named])).toEqual({
      message: 'Not published. 1 block has invalid fields: Hero (position 1).',
      technical: [],
      places,
    })
    expect(withFix(named, 'Correct them.')).toEqual({
      message: named.message,
      technical: [],
      fix: 'Correct them.',
      places,
    })
  })

  it('finds the error id in the technical line, or in a plain string that names it', () => {
    expect(shownErrorId(timeout, undefined)).toBe('a1b2')
    expect(shownErrorId('Failed (error ID f0e1)', 'f0e1')).toBe('f0e1')
    expect(shownErrorId('Failed.', 'f0e1')).toBeUndefined()
    expect(shownErrorId({ message: 'Failed.' }, undefined)).toBeUndefined()
  })

  it('is no longer silent once it says something of its own', () => {
    const silent = { message: 'Refused.', silent: true }

    expect(isSilent(withMessage(silent, (message) => message))).toBe(true)
    expect(isSilent(withMessage(silent, (message) => `2 of 3 deleted. ${message}`))).toBe(false)
    expect(isSilent(joinTexts([silent, 'Done.']))).toBe(false)
  })
})

describe('a text for a failure without words', () => {
  it('stays marked when it gets a fix, another sentence or company', () => {
    const text = { message: 'Unknown cause.', unworded: 'all' as const }
    expect(compactText(text)).toEqual(text)
    expect(withFix(text, 'Ask.')).toMatchObject({ unworded: 'all' })
    expect(withMessage(text, (message) => `1 of 2. ${message}`)).toMatchObject({ unworded: 'all' })
    expect(joinTexts(['A.', text])).toMatchObject({ unworded: 'all' })
    expect(joinTexts(['A.', { message: 'B.', unworded: 'part' }])).toMatchObject({ unworded: 'part' })
    expect(isUnworded(text)).toBe(true)
    expect(isUnworded({ message: 'B.', unworded: 'part' })).toBe(false)
  })
})

describe('a failure that names things line by line', () => {
  const text = { message: 'Not restored.', lines: ['Title: required.'] }

  it('sets lines that only name places apart by commas', () => {
    const places = [{ label: 'Title' }, { label: 'Slug' }, { label: 'Level' }]
    expect(plainText({ message: 'Empty:', lines: ['Title', 'Slug', 'and 2 more'], places })).toBe(
      'Empty: Title, Slug and 2 more',
    )
    expect(plainText({ message: 'Refused:', lines: ['Title: Too long.', 'Slug'], places })).toBe(
      'Refused: Title: Too long. Slug',
    )
  })

  it('keeps its lines in one string, with a fix and beside other texts', () => {
    expect(compactText(text)).toEqual(text)
    expect(plainText(text)).toBe('Not restored. Title: required.')
    expect(plainText({ message: '', lines: text.lines })).toBe('Title: required.')
    expect(linesOf(withFix(text, 'Fill it in.'))).toEqual(text.lines)
    expect(linesOf(joinTexts(['Not published.', text]))).toEqual(text.lines)
  })
})

describe('stackTexts', () => {
  const first = { message: 'A is live.', fix: 'Unpublish A.' }
  const second = { message: 'B has pages below.', fix: 'Move the pages.' }

  it('keeps each cause with its own fix', () => {
    const stacked = stackTexts([first, second, 'C cannot be removed.'])
    expect(partsOf(stacked).blocks).toEqual([first, second, { message: 'C cannot be removed.' }])
    expect(plainText(stacked)).toBe('A is live. Unpublish A. B has pages below. Move the pages. C cannot be removed.')
  })

  it('leaves a single text, and texts without a fix, as joinTexts does', () => {
    expect(stackTexts([first])).toEqual({ ...first, technical: [] })
    expect(stackTexts(['A.', 'B.'])).toBe('A. B.')
  })

  it('drops the blocks once the sentence is changed, which they would not show', () => {
    expect(
      partsOf(withMessage(stackTexts([first, second]), (message) => `Not saved. ${message}`)).blocks,
    ).toBeUndefined()
  })
})
