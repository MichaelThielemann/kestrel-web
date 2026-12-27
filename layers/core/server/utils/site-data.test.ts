import { describe, expect, it } from 'vitest'
import { siteDataOf, siteDataProblem } from './site-data'

const modules = (...names: string[]) => [
  {
    use: '@michaelthielemann/kestrel-delivery-static',
    config: {
      types: {},
      ...(names.length === 0
        ? {}
        : { data: { collections: Object.fromEntries(names.map((name) => [name, { fields: ['name'] }])) } }),
    },
  },
]
const data = (...names: string[]) => ({ collections: Object.fromEntries(names.map((name) => [name, {}])) })

describe('siteDataOf', () => {
  it('reads what shared/data.ts exports', () => {
    expect(siteDataOf({ contentTypes: {}, collections: { team: { fields: ['name'] } } })).toEqual({
      collections: { team: { fields: ['name'] } },
    })
  })

  it('names the file and the export it needs instead of failing on a missing or another default export', () => {
    for (const exported of [undefined, null, 42, {}, { collections: null }]) {
      expect(() => siteDataOf(exported)).toThrow(
        'shared/data.ts has no default export of defineCollectionData() (fix: export default defineCollectionData(contentTypes, { … }))',
      )
    }
  })
})

describe('siteDataProblem', () => {
  it('accepts the same collections on both sides, and none on either', () => {
    expect(siteDataProblem(modules('team', 'hours'), data('hours', 'team'))).toEqual({})
    expect(siteDataProblem(modules(), data())).toEqual({})
    expect(siteDataProblem([], data())).toEqual({})
  })

  it('fails for a collection of shared/data.ts that no data file is written of', () => {
    const failure =
      'shared/data.ts names team, hours, but delivery-static writes no data files of them, so useCollectionData() finds no entries and the export refuses a page that lists them (fix: pass shared/data.ts as data to presetModuleConfig() and definePreset(), or take team, hours out of it)'
    expect(siteDataProblem(modules('blog'), data('team', 'hours', 'blog'))).toEqual({ failure })
  })

  it('names the feature that writes the data files when the site does not have it', () => {
    expect(siteDataProblem([], data('team', 'hours'))).toEqual({
      failure:
        'shared/data.ts names team, hours, but the site has no delivery-static, which writes the data files, so useCollectionData() finds no entries (fix: add "delivery" to features and pass shared/data.ts as data to presetModuleConfig() and definePreset(), or take team, hours out of it)',
    })
  })

  it('warns about data files of a collection shared/data.ts does not name', () => {
    expect(siteDataProblem(modules('team', 'hours'), data('team'))).toEqual({
      warning: {
        message:
          'delivery-static writes data files of hours, which shared/data.ts does not name, so useCollectionData() does not know their fields',
        hint: 'name hours in shared/data.ts and pass that file as data to presetModuleConfig() and definePreset()',
      },
    })
  })
})
