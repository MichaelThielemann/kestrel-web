import { defineCollectionData } from '#kestrel/collections-ui'
import { contentTypes } from './model'

export default defineCollectionData(contentTypes, {
  team: {
    fields: ['name', 'role', 'bio', 'photo', 'department.name', 'profile'],
    sort: ['name'],
    fallback: true,
    confirmPublic: true,
    search: {
      title: 'name',
      text: ['role', 'bio', 'department.name'],
      page: '/team',
      pageField: 'profile',
      anchor: 'team-{id}',
    },
  },
  departments: { fields: ['name', 'floor'], sort: ['name'], fallback: true, confirmPublic: true },
})
