const ANSWERED = ["updatedAt", "_corrected", "_incomplete", "_unoffered", "_events", "restore"];

/**
 * A role that sees pages, posts, the team, files and accounts only in part, for a server started with
 * `KESTREL_PLAYGROUND_FIELD_GRANTS=1`. Visitors lose the same fields, since a role sees what they see. `workingCopy` says
 * whether pages have working copies: a grant may only name members a pipeline answers.
 */
export const fieldGrants = ({ workingCopy }: { workingCopy: boolean }) => ({
  roles: { contributor: ["pages.*", "blog.*", "team.*", "media.*", "images.read", "settings.read", "users.manage"] },
  anonymousFields: {
    pages: ["id", "slug", "title", "body", "status", "shareImage", "layout", "_locales", "_translations", "_locale", "_links", "_paths", "redirect", "route.type"],
    blog: ["id", "slug", "body", "status", "_locales", "_translations", "_locale", "_links", "_paths"],
    team: ["id", "name", "role", "bio", "photo", "department", "profile", "status", "_locales", "_translations"],
  },
  fields: {
    contributor: {
      pages: [...ANSWERED, "parent", ...(workingCopy ? ["_workingCopy", "_appliedCopy"] : [])],
      blog: ANSWERED,
      team: ANSWERED,
      media: ["updatedAt", "_corrected", "folder"],
      users: ["id", "username"],
    },
  },
});
