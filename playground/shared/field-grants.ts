const TOLD = ['_corrected', '_incomplete', '_unoffered', '_undeclared', '_replaced', '_events', 'restore']
const ANSWERED = ['updatedAt', ...TOLD]

/**
 * The roles of a server started with `KESTREL_PLAYGROUND_FIELD_GRANTS=1`: `contributor` sees pages, posts, the team,
 * files and accounts only in part, `proofreader` every field of pages, posts and settings but not when one was stored.
 * Visitors lose the fields the contributor does not see, since a role sees what they see. `workingCopy` says
 * whether pages have working copies: a grant may only name members a pipeline answers.
 */
export const fieldGrants = ({ workingCopy }: { workingCopy: boolean }) => ({
  roles: {
    contributor: ['pages.*', 'blog.*', 'team.*', 'media.*', 'images.read', 'settings.read', 'users.manage'],
    proofreader: ['pages.*', 'blog.*', 'media.read', 'images.read', 'settings.*'],
  },
  anonymousFields: {
    pages: [
      'id',
      'slug',
      'title',
      'body',
      'status',
      'shareImage',
      'layout',
      '_locales',
      '_translations',
      '_locale',
      '_links',
      '_paths',
      'redirect',
      'route.type',
    ],
    blog: ['id', 'slug', 'body', 'status', '_locales', '_translations', '_locale', '_links', '_paths'],
    team: ['id', 'name', 'role', 'bio', 'photo', 'department', 'profile', 'status', '_locales', '_translations'],
  },
  fields: {
    contributor: {
      pages: [...ANSWERED, 'parent', ...(workingCopy ? ['_workingCopy', '_appliedCopy'] : [])],
      blog: ANSWERED,
      team: ANSWERED,
      media: ['updatedAt', '_corrected', 'folder'],
      users: ['id', 'username', '_changeable'],
    },
    proofreader: {
      pages: [
        ...TOLD,
        'parent',
        'seo',
        'accent',
        'blockAliases',
        ...(workingCopy ? ['_workingCopy', '_appliedCopy'] : []),
      ],
      blog: [...TOLD, 'title', 'seo', 'starts', 'zone', 'doors', 'period', 'hours', 'days', 'blockAliases'],
      settings: ['mounts', '_corrected'],
    },
  },
})
