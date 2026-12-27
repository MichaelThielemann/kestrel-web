import { describe, expectTypeOf, it } from 'vitest'
import type { DataMedia, DataValue } from '@michaelthielemann/kestrel-delivery-static/data-format'
import type { ContentModelType } from '../app/types/site-model'
import { defineCollectionData } from './index'
import type { DataItemOf } from './index'

type FieldTypes = { color: { storage: 'text' }; address: { storage: 'json' } }

const contentTypes = {
  settings: { kind: 'single', fields: { title: { type: 'text', required: true }, hours: { type: 'json' } } },
  pages: { kind: 'multi', fields: { title: { type: 'text', required: true }, slug: { type: 'slug' } } },
  blog: {
    kind: 'multi',
    mount: true,
    fields: { title: { type: 'text', required: true }, author: { type: 'ref', to: 'team' } },
  },
  departments: {
    kind: 'multi',
    fields: { name: { type: 'text', required: true }, floor: { type: 'number' }, lead: { type: 'ref', to: 'team' } },
  },
  team: {
    kind: 'multi',
    fields: {
      name: { type: 'text', required: true },
      role: { type: 'enum', options: ['design', 'sales'] },
      bio: { type: 'richtext' },
      active: { type: 'boolean', required: true },
      since: { type: 'date' },
      away: { type: 'dateRange' },
      shade: { type: 'color' },
      desk: { type: 'address' },
      phone: { type: 'text' },
      photo: { type: 'ref', to: 'media' },
      profile: { type: 'ref', to: 'pages' },
      department: { type: 'ref', to: 'departments' },
      hours: { type: 'json' },
    },
  },
} satisfies Record<string, ContentModelType<keyof FieldTypes>>

const _data = defineCollectionData(contentTypes, {
  team: {
    fields: [
      'name',
      'role',
      'bio',
      'active',
      'since',
      'away',
      'shade',
      'photo',
      'profile',
      'department.name',
      'department.floor',
      'hours[].day',
      'hours[].slots[].from',
      { whole: 'desk' },
    ],
    sort: ['name', '-since'],
    where: { active: true, role: 'design' },
    confirmPublic: ['shade', 'photo'],
    search: {
      title: 'name',
      text: ['bio', 'department.name'],
      page: '/team',
      pageField: 'profile',
      anchor: 'team-{id}',
      label: { de: 'Team', en: 'Team' },
    },
  },
  departments: { fields: ['name', 'floor'], confirmPublic: true },
  blog: { fields: ['title'], fallback: true },
  settings: { fields: ['title'] },
})

type Item<Name extends string> = DataItemOf<typeof _data, Name, FieldTypes>

describe('the type of an entry of a data file', () => {
  it('holds the named fields with the type the content model gives them', () => {
    expectTypeOf<Item<'team'>>().toEqualTypeOf<{
      id: string
      name: string
      role: 'design' | 'sales' | null
      bio: string | null
      active: boolean
      since: number | null
      away: { from: number | string | null; to: number | string | null } | null
      shade: string | null
      photo: DataMedia | null
      profile: ({ id: string; _lang?: Record<string, string> } & { _path: string } & Record<never, never>) | null
      department: Item<'team'>['department']
      hours: { day: DataValue; slots: { from: DataValue }[] | null }[] | null
      desk: DataValue
    }>()
    expectTypeOf<NonNullable<Item<'team'>['department']>['name']>().toEqualTypeOf<string>()
    expectTypeOf<NonNullable<Item<'team'>['department']>['floor']>().toEqualTypeOf<number | null>()
    expectTypeOf<NonNullable<Item<'team'>['department']>['id']>().toEqualTypeOf<string>()
  })

  it('has the address of an entry with a page, and the languages of filled fields with the fallback', () => {
    expectTypeOf<Item<'blog'>>().toEqualTypeOf<{
      id: string
      _path: string
      _lang?: Record<string, string>
      title: string
    }>()
    expectTypeOf<Item<'settings'>>().toEqualTypeOf<{ id: string; title: string }>()
  })

  it('has no field that is not named', () => {
    expectTypeOf<Item<'team'>>().not.toHaveProperty('phone')
    expectTypeOf<Item<'departments'>>().toEqualTypeOf<{ id: string; name: string; floor: number | null }>()
    expectTypeOf<Item<'pages'>>().toBeNever()
  })
})

describe('defineCollectionData', () => {
  it('refuses names the content types do not have', () => {
    // @ts-expect-error -- no such collection
    defineCollectionData(contentTypes, { teams: { fields: ['name'] } })
    // @ts-expect-error -- no such field
    defineCollectionData(contentTypes, { team: { fields: ['nmae'] } })
    // @ts-expect-error -- no such field of the referenced collection
    defineCollectionData(contentTypes, { team: { fields: ['department.nmae'] } })
    // @ts-expect-error -- fields is required
    defineCollectionData(contentTypes, { team: { sort: ['name'] } })
  })

  it('refuses a json field that is named without its members, and a whole field that is none', () => {
    // @ts-expect-error -- name its members, or { whole }
    defineCollectionData(contentTypes, { team: { fields: ['hours'] } })
    // @ts-expect-error -- name is no json field
    defineCollectionData(contentTypes, { team: { fields: [{ whole: 'name' }] } })
  })

  it('refuses an order, a condition or a page field that does not fit the field', () => {
    // @ts-expect-error -- a rich text has no order
    defineCollectionData(contentTypes, { team: { fields: ['name'], sort: ['bio'] } })
    // @ts-expect-error -- no such option
    defineCollectionData(contentTypes, { team: { fields: ['name'], where: { role: 'legal' } } })
    // @ts-expect-error -- name refers to nothing
    defineCollectionData(contentTypes, { team: { fields: ['name'], search: { title: 'name', pageField: 'name' } } })
    defineCollectionData(contentTypes, {
      // @ts-expect-error -- no place for the id
      team: { fields: ['name'], search: { title: 'name', page: '/team', anchor: 'team' } },
    })
  })
})
