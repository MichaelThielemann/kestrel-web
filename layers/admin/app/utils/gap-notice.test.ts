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
    expect(fix(['/body/0/slots/main/1/props/heading'])).toBe(t('gaps.fix.block'))
  })

  it('offers both', () => {
    expect(fix(['/rules/0/to', '/body/0/props/heading'])).toBe(t('gaps.fix.both'))
    expect(fix(['/body/0/props/items/1/title'])).toBe(t('gaps.fix.both'))
  })
})
