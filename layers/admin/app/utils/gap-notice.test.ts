import { describe, expect, it } from 'vitest'
import { catalogTranslate } from '../i18n/__fixtures__/catalog-translate'
import { boundaryCast } from '#kestrel/cast'
import type { SerializedField } from '#kestrel-admin/types/kestrel'
import { answeredList, answeredPlaces, incompleteNotice } from './gap-notice'

const t = catalogTranslate('en')
const fix = (paths: string[]) =>
  incompleteNotice(t, { lead: 'editor.notSaved', online: false }, 'x', { paths, blocksField: 'body' }).fix

describe('the fix of a refused write', () => {
  it('asks to fill the fields', () => {
    expect(fix(['/title', '/period/from', '/body'])).toBe(t('reason.content.incomplete.fix'))
  })

  it('offers to remove a row with a gap', () => {
    expect(fix(['/title', '/rules/1/to'])).toBe(t('gaps.fix.row'))
  })

  it('offers to hide a block with a gap, at any depth of slots', () => {
    expect(fix(['/body/0/slots/main/1/props/heading', '/body/1/props/heading'])).toBe(t('gaps.fix.block'))
  })

  it('offers both', () => {
    expect(fix(['/rules/0/to', '/body/0/props/heading'])).toBe(t('gaps.fix.both'))
    expect(fix(['/body/0/props/items/1/title', '/body/0/props/items/2/title'])).toBe(t('gaps.fix.both'))
  })

  it('speaks of one field where one place is empty', () => {
    expect(fix(['/title'])).toBe(t('gaps.fix.fields_one'))
    expect(fix(['/rules/1/to'])).toBe(t('gaps.fix.row_one'))
  })
})

describe('the notice with its places in a list', () => {
  const places = {
    lines: ['Title', 'Slug', 'Level'],
    links: [
      { label: 'Title', pointer: '/title' },
      { label: 'Slug', pointer: '/slug' },
      { label: 'Level', pointer: '/level' },
    ],
    rest: 2,
  }

  it('says what the write left as it was before the places, and counts the rest after them', () => {
    expect(
      incompleteNotice(t, { lead: 'editor.notApplied', online: true }, places, {
        paths: ['/title', '/slug', '/level', '/a', '/b'],
      }),
    ).toEqual({
      message: `${t('editor.notApplied')} ${t('gaps.copyKept')} ${t('gaps.previousOnline')} ${t('gaps.emptyList')}`,
      lines: ['Title', 'Slug', 'Level', t('gaps.rest', { n: 2 })],
      fix: t('reason.content.incomplete.fix'),
      places: places.links,
    })
  })

  it('says only that content is incomplete where the answer names no place', () => {
    expect(incompleteNotice(t, { online: false }, { lines: [], links: [], rest: 0 })).toEqual({
      message: t('reason.content.incomplete'),
      fix: t('reason.content.incomplete.fix'),
    })
  })
})

describe('the notice for a place the editor does not show', () => {
  const hidden = { label: 'Reason (hidden, depends on Title)', hiddenBy: 'Title' }
  const listed = (...links: { label: string; pointer?: string }[]) => ({
    lines: links.map(({ label }) => label),
    links,
    rest: 0,
  })

  it('says how to reach the field', () => {
    const notice = incompleteNotice(t, { online: false }, listed(hidden), { paths: ['/reason'] })

    expect(notice.fix).toBe('Change Title to show the hidden field, then fill it in.')
  })

  it('says it beside the fix for the other places', () => {
    const notice = incompleteNotice(t, { online: false }, listed(hidden, { label: 'Slug', pointer: '/slug' }), {
      paths: ['/reason', '/slug'],
    })

    expect(notice.fix).toContain('Change Title to show the hidden field, then fill it in.')
    expect(notice.fix).not.toBe('Change Title to show the hidden field, then fill it in.')
  })
})

describe('the fix for places of another language', () => {
  it('names the language to open in a new tab and what to do afterwards', () => {
    const notice = incompleteNotice(t, { online: false }, 'Title (EN)', {
      paths: ['/title'],
      elsewhere: [{ locale: 'en' }],
    })

    expect(notice.fix).toBe(
      'Open EN in a new tab, fill in the empty required field there and save. Then save or publish here again.',
    )
  })

  it('says it beside the fix for the places shown', () => {
    const notice = incompleteNotice(t, { online: false }, 'Title, Title (EN)', {
      paths: ['/title', '/title'],
      elsewhere: [{ locale: 'en' }],
    })

    expect(notice.fix).toBe(
      `${t('reason.content.incomplete.fix')} Open EN in a new tab, fill in the empty required field there and save. Then save or publish here again.`,
    )
  })
})

describe('the places of an answer', () => {
  it('say what hides a field of the document shown, and nothing of the kind about another language', () => {
    const date = boundaryCast<SerializedField>(
      { type: 'date', label: 'Date', required: true, unique: false, condition: { field: 'kind', is: 'event' } },
      'json',
    )
    const kind = boundaryCast<SerializedField>({ type: 'text', label: 'Kind', required: false, unique: false }, 'json')
    const gaps = [
      { locale: 'de', paths: ['/date'], total: 1 },
      { locale: 'en', paths: ['/date'], total: 1 },
    ]

    const answer = [
      gaps,
      ['date', 'kind'],
      { kind: 'note' },
      { fields: { date, kind }, blocks: [] },
      'en',
      t,
      'de',
    ] as const

    expect(answeredPlaces(...answer)).toBe('Date (hidden, depends on Kind), Date (EN)')
    expect(answeredList(...answer)).toEqual({
      lines: ['Date (hidden, depends on Kind)', 'Date (EN)'],
      links: [
        { label: 'Date (hidden, depends on Kind)', hiddenBy: 'Kind' },
        { label: 'Date (EN)', locale: 'en' },
      ],
      rest: 0,
    })
  })
})
