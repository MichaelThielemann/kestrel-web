import { describe, expect, it } from 'vitest'
import { catalogTranslate } from '../i18n/__fixtures__/catalog-translate'
import { incompleteNotice } from './gap-notice'

const t = catalogTranslate('en')
const fix = (paths: string[]) => incompleteNotice(t, { lead: 'editor.notSaved', online: false }, 'x', { paths, blocksField: 'body' }).fix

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

describe('the notice for a place the editor does not show', () => {
  const hidden = { label: 'Reason (hidden, depends on Title)', hiddenBy: 'Title' }

  it('says how to reach the field', () => {
    const notice = incompleteNotice(t, { online: false }, hidden.label, { paths: ['/reason'], links: [hidden] })

    expect(notice.fix).toBe('Change Title to show the hidden field, then fill it in.')
  })

  it('says it beside the fix for the other places', () => {
    const notice = incompleteNotice(t, { online: false }, `${hidden.label}, Slug`, { paths: ['/reason', '/slug'], links: [hidden, { label: 'Slug', pointer: '/slug' }] })

    expect(notice.fix).toContain('Change Title to show the hidden field, then fill it in.')
    expect(notice.fix).not.toBe('Change Title to show the hidden field, then fill it in.')
  })
})

describe('the fix for places of another language', () => {
  it('names the language to open in a new tab and what to do afterwards', () => {
    const notice = incompleteNotice(t, { online: false }, 'Title (EN)', { paths: ['/title'], elsewhere: [{ locale: 'en' }] })

    expect(notice.fix).toBe('Open EN in a new tab, fill in the empty required field there and save. Then save or publish here again.')
  })

  it('says it beside the fix for the places shown', () => {
    const notice = incompleteNotice(t, { online: false }, 'Title, Title (EN)', { paths: ['/title', '/title'], elsewhere: [{ locale: 'en' }] })

    expect(notice.fix).toBe(`${t('reason.content.incomplete.fix')} Open EN in a new tab, fill in the empty required field there and save. Then save or publish here again.`)
  })
})
